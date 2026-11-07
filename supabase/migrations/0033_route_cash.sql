-- ============================================================================
-- LA YEMA · 0033 · El dinero del repartidor: fondo, gastos y cuentas (04/11/2026)
-- ============================================================================
-- Decisiones de Alex (04/11/2026), sobre las rutas de la 0014 y la caja de la
-- 0009:
--
--   · FONDO DE CAMBIO opcional: la oficina escribe el monto cada día
--     (`set_route_float`). Sale de la caja cuando se da y regresa al liquidar.
--   · GASTOS EN RUTA: el repartidor paga gasolina, casetas, comida o una
--     reparación con lo cobrado, con foto del ticket (`register_route_expense`:
--     egreso de sistema «Gastos de ruta» en efectivo, foto en el bucket
--     `entregas`, carpeta `gastos/<camioneta>/<fecha>/`).
--   · HACER CUENTAS (`settle_delivery_route`): esperado = fondo + cobrado en
--     efectivo − gastos. La oficina cuenta lo que entrega el repartidor; si no
--     cuadra, el motivo es obligatorio. Un FALTANTE queda como ADEUDO del
--     repartidor (`driver_debt_entries`), que se paga en efectivo (entra a la
--     caja), con descuento de nómina o se perdona. Mientras el corte no la
--     tome, la liquidación se puede corregir.
--   · El efectivo de una ruta entra a la caja AL LIQUIDARLA, no al cobrarse:
--     el corte deja fuera los abonos en efectivo y los gastos de una ruta sin
--     liquidar (siguen abiertos y caen en el corte en el que se liquide) y
--     muestra aparte lo que traen los repartidores (`cash_on_route`). Las
--     transferencias y tarjetas cobradas en ruta siguen como hasta hoy.
--   · Una ruta sin liquidar de otro día es un AVISO en el tablero
--     (`delivery_board.unsettled`), no un bloqueo.
--
-- La caja suma una línea «Rutas» (`cash_closings.route_cash`): − fondos que
-- salen + fondos que regresan ± diferencias de las liquidaciones + pagos de
-- faltantes en efectivo. Cada cosa se marca con su corte (`float_closing_id`,
-- `settle_closing_id`, `driver_debt_entries.cash_closing_id`), igual que los
-- ingresos y egresos de la 0009.
--
-- Rutas que ya existían: las liquidadas y las de días anteriores quedan con
-- `cash_via_settlement = false` (su efectivo entró a la caja al cobrarse,
-- como antes); las de hoy en adelante siguen la regla nueva.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

alter table public.delivery_routes
  add column float_amount         numeric(14, 2) not null default 0,
  add column float_given_at       timestamptz,
  add column float_given_by       uuid references public.profiles (id) on delete set null,
  add column float_closing_id     uuid references public.cash_closings (id) on delete restrict,
  add column cash_collected       numeric(14, 2),
  add column cash_spent           numeric(14, 2),
  add column settle_closing_id    uuid references public.cash_closings (id) on delete restrict,
  add column cash_via_settlement  boolean not null default true,
  add constraint delivery_routes_float_range check (float_amount >= 0 and float_amount <= 1000000);

comment on column public.delivery_routes.cash_via_settlement is
  'El efectivo de la ruta entra a la caja al liquidarla (0033). false = ruta de antes: entró al cobrarse.';

update public.delivery_routes
set cash_via_settlement = false
where settled_at is not null or date < public.business_today();

alter table public.expenses
  add column receipt_path text;

create index expenses_route_idx on public.expenses (ref_id) where ref_type = 'delivery_route';

alter table public.cash_closings
  add column route_cash numeric(14, 2) not null default 0;

comment on column public.cash_closings.route_cash is
  'Rutas: − fondos que salieron + fondos que regresaron ± diferencias de liquidación + pagos de faltantes en efectivo.';

-- Categoría de sistema para lo que paga el repartidor con lo cobrado. Si ya
-- hay una manual con ese nombre, la de sistema se llama distinto.
insert into public.expense_categories (code, name, is_system)
select 'gasto_ruta',
       case when exists (
         select 1 from public.expense_categories where lower(name) = 'gastos de ruta'
       ) then 'Gastos de ruta del repartidor' else 'Gastos de ruta' end,
       true
where not exists (select 1 from public.expense_categories where code = 'gasto_ruta');

-- Adeudos de los repartidores: los faltantes de sus liquidaciones y lo que
-- abonan (en efectivo, por nómina o perdonado).
create table public.driver_debt_entries (
  id               uuid primary key default gen_random_uuid(),
  driver_id        uuid not null references public.profiles (id) on delete restrict,
  kind             text not null,
  amount           numeric(14, 2) not null,
  method           text,
  route_id         uuid references public.delivery_routes (id) on delete restrict,
  notes            text,
  cash_closing_id  uuid references public.cash_closings (id) on delete restrict,
  created_at       timestamptz not null default now(),
  created_by       uuid references public.profiles (id) on delete set null,
  voided_at        timestamptz,
  voided_by        uuid references public.profiles (id) on delete set null,
  void_reason      text,
  constraint driver_debt_entries_amount_positive check (amount > 0),
  constraint driver_debt_entries_kind check (kind in ('faltante', 'pago')),
  constraint driver_debt_entries_fields check (
    (kind = 'faltante' and method is null and route_id is not null)
    or (kind = 'pago' and method in ('efectivo', 'nomina', 'perdon'))
  )
);

create unique index driver_debt_entries_route_unique on public.driver_debt_entries (route_id)
  where kind = 'faltante' and voided_at is null;
create index driver_debt_entries_driver_idx on public.driver_debt_entries (driver_id, created_at);

alter table public.driver_debt_entries enable row level security;
create policy driver_debt_entries_select on public.driver_debt_entries
  for select to authenticated
  using (
    public.has_any_permission(array['entregas.despachar', 'caja.ver'])
    or driver_id = auth.uid()
  );
-- Escrituras solo por RPC.

-- Storage: los tickets de gastos van en `gastos/`; los lee quien cobra en
-- ruta y la caja.
drop policy entregas_objects_select on storage.objects;
create policy entregas_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'entregas'
    and public.has_any_permission(array[
      'entregas.ver', 'entregas.marcar', 'entregas.cobrar', 'entregas.despachar',
      'entregas.vehiculos', 'ventas.ver', 'caja.ver'
    ])
  );

drop policy entregas_objects_insert on storage.objects;
create policy entregas_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'entregas'
    and (
      ((storage.foldername(name))[1] = 'pruebas'
        and public.has_any_permission(array['entregas.marcar', 'entregas.despachar']))
      or ((storage.foldername(name))[1] = 'vehiculos'
        and public.has_permission('entregas.vehiculos'))
      or ((storage.foldername(name))[1] = 'gastos'
        and public.has_any_permission(array['entregas.cobrar', 'entregas.despachar']))
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Helpers
-- ----------------------------------------------------------------------------

-- ¿El repartidor todavía trae el efectivo de esta ruta? (regla nueva y sin liquidar)
create or replace function public.route_holds_cash(p_route uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select r.cash_via_settlement and r.settled_at is null
    from public.delivery_routes r
    where r.id = p_route
  ), false);
$$;

-- Ingreso que todavía no ve la caja: el abono en efectivo de una ruta sin liquidar.
create or replace function public.income_on_route(p_income uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.payments p
    where p.income_id = p_income and p.method = 'efectivo'
      and p.delivery_route_id is not null and public.route_holds_cash(p.delivery_route_id)
  );
$$;

-- Egreso pagado con el efectivo de una ruta sin liquidar.
create or replace function public.expense_on_route(p_ref_type text, p_ref_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_ref_type is not distinct from 'delivery_route' and public.route_holds_cash(p_ref_id);
$$;

-- El dinero de una ruta: fondo dado, cobrado en efectivo (vigente) y gastos.
create or replace function public.route_cash_parts(p_route uuid)
returns table (float_amount numeric, collected numeric, spent numeric)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((
      select case when r.float_given_at is not null then r.float_amount else 0 end
      from public.delivery_routes r
      where r.id = p_route
    ), 0)::numeric(14, 2),
    coalesce((
      select sum(p.amount)
      from public.payments p
      where p.delivery_route_id = p_route and p.method = 'efectivo'
        and p.voided_at is null and p.kind::text <> 'devolucion'
    ), 0)::numeric(14, 2),
    coalesce((
      select sum(e.amount)
      from public.expenses e
      where e.ref_type = 'delivery_route' and e.ref_id = p_route
        and e.voided_at is null and e.method = 'efectivo'
    ), 0)::numeric(14, 2);
$$;

-- Lo que debe un repartidor: faltantes menos lo que ha pagado (vigente).
create or replace function public.driver_debt_balance(p_driver uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(case when d.kind = 'faltante' then d.amount else -d.amount end), 0)::numeric(14, 2)
  from public.driver_debt_entries d
  where d.driver_id = p_driver and d.voided_at is null;
$$;

-- Rutas cuyo efectivo trae todavía el repartidor (con algo de dinero), con su
-- monto: fondo + cobrado en efectivo − gastos.
create or replace function public.cash_on_route()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'route_id', t.id, 'date', t.date, 'status', t.status,
    'vehicle', jsonb_build_object('id', t.vehicle_id, 'name', t.vehicle),
    'driver', t.driver,
    'float', t.float_amount, 'collected', t.collected, 'spent', t.spent,
    'amount', t.float_amount + t.collected - t.spent
  ) order by t.date, t.vehicle), '[]'::jsonb)
  from (
    select r.id, r.date, r.status, r.vehicle_id, w.name as vehicle, dp.full_name as driver,
           cp.float_amount, cp.collected, cp.spent
    from public.delivery_routes r
    join public.warehouses w on w.id = r.vehicle_id
    left join public.profiles dp on dp.id = r.driver_id
    cross join lateral public.route_cash_parts(r.id) cp
    where r.cash_via_settlement and r.settled_at is null
      and (cp.float_amount > 0 or cp.collected > 0 or cp.spent > 0)
  ) t;
$$;

revoke execute on function public.route_holds_cash(uuid) from public, anon, authenticated;
revoke execute on function public.income_on_route(uuid) from public, anon, authenticated;
revoke execute on function public.expense_on_route(text, uuid) from public, anon, authenticated;
revoke execute on function public.route_cash_parts(uuid) from public, anon, authenticated;
revoke execute on function public.driver_debt_balance(uuid) from public, anon, authenticated;
revoke execute on function public.cash_on_route() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Caja: lo de las rutas entra al liquidarlas
-- ----------------------------------------------------------------------------

-- Cambia lo que devuelve (las columnas de rutas): se vuelve a crear.
drop function public.cash_open_totals();

create function public.cash_open_totals()
returns table (
  cash_sales numeric,
  transfer_sales numeric,
  card_sales numeric,
  other_income numeric,
  cash_expenses numeric,
  route_floats numeric,
  route_differences numeric,
  debt_payments numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with inc as (
    select i.amount, i.method, c.code
    from public.incomes i
    join public.income_categories c on c.id = i.category_id
    where i.cash_closing_id is null and i.voided_at is null
      and not public.income_on_route(i.id)
  )
  select
    coalesce((select sum(amount) from inc where method = 'efectivo' and code in ('venta', 'abono')), 0),
    coalesce((select sum(amount) from inc where method = 'transferencia' and code in ('venta', 'abono')), 0),
    coalesce((select sum(amount) from inc where method = 'tarjeta' and code in ('venta', 'abono')), 0),
    coalesce((
      select sum(amount) from inc
      where method = 'efectivo' and (code is null or code not in ('venta', 'abono'))
    ), 0),
    (
      select coalesce(sum(e.amount), 0)
      from public.expenses e
      where e.cash_closing_id is null and e.voided_at is null and e.method = 'efectivo'
        and not public.expense_on_route(e.ref_type, e.ref_id)
    ),
    (
      select coalesce(sum(-r.float_amount), 0)
      from public.delivery_routes r
      where r.float_given_at is not null and r.float_closing_id is null
    ) + (
      select coalesce(sum(r.float_amount), 0)
      from public.delivery_routes r
      where r.settled_at is not null and r.cash_via_settlement and r.settle_closing_id is null
        and r.float_given_at is not null
    ),
    (
      select coalesce(sum(r.cash_difference), 0)
      from public.delivery_routes r
      where r.settled_at is not null and r.cash_via_settlement and r.settle_closing_id is null
    ),
    (
      select coalesce(sum(d.amount), 0)
      from public.driver_debt_entries d
      where d.kind = 'pago' and d.method = 'efectivo' and d.voided_at is null
        and d.cash_closing_id is null
    );
$$;

revoke execute on function public.cash_open_totals() from public, anon, authenticated;

-- Movimientos de EFECTIVO de un corte (o de lo abierto, con null), más
-- recientes primero. Lo de una ruta sin liquidar no aparece en lo abierto
-- (lo trae el repartidor); los fondos, lo que regresa al liquidar y los pagos
-- de faltantes aparecen con la categoría «Rutas». `id` es texto: los de rutas
-- llevan un sufijo.
create or replace function public.cash_movements(p_closing_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public.assert_permission('caja.ver');

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select 'income' as kind, i.id::text as id, i.concept, c.name as category, i.amount,
           i.created_at, p.full_name as "user"
    from public.incomes i
    join public.income_categories c on c.id = i.category_id
    left join public.profiles p on p.id = i.user_id
    where i.method = 'efectivo' and i.voided_at is null
      and i.cash_closing_id is not distinct from p_closing_id
      and (p_closing_id is not null or not public.income_on_route(i.id))
    union all
    select 'expense', e.id::text, e.concept, c.name, e.amount, e.created_at, p.full_name
    from public.expenses e
    join public.expense_categories c on c.id = e.category_id
    left join public.profiles p on p.id = e.user_id
    where e.method = 'efectivo' and e.voided_at is null
      and e.cash_closing_id is not distinct from p_closing_id
      and (p_closing_id is not null or not public.expense_on_route(e.ref_type, e.ref_id))
    union all
    select 'expense', r.id::text || ':fondo',
           'Fondo de cambio · ' || w.name || coalesce(' · ' || dp.full_name, ''),
           'Rutas', r.float_amount, r.float_given_at, gp.full_name
    from public.delivery_routes r
    join public.warehouses w on w.id = r.vehicle_id
    left join public.profiles dp on dp.id = r.driver_id
    left join public.profiles gp on gp.id = r.float_given_by
    where r.float_given_at is not null and r.float_amount > 0
      and r.float_closing_id is not distinct from p_closing_id
    union all
    select 'income', r.id::text || ':regreso', 'Regresa el fondo · ' || w.name, 'Rutas',
           r.float_amount, r.settled_at, sp.full_name
    from public.delivery_routes r
    join public.warehouses w on w.id = r.vehicle_id
    left join public.profiles sp on sp.id = r.settled_by
    where r.settled_at is not null and r.cash_via_settlement
      and r.float_given_at is not null and r.float_amount > 0
      and r.settle_closing_id is not distinct from p_closing_id
    union all
    select case when r.cash_difference < 0 then 'expense' else 'income' end,
           r.id::text || ':diferencia',
           case when r.cash_difference < 0
             then 'Faltante de ruta · ' || w.name || coalesce(' · a cargo de ' || dp.full_name, '')
             else 'Sobrante de ruta · ' || w.name
           end,
           'Rutas', abs(r.cash_difference), r.settled_at, sp.full_name
    from public.delivery_routes r
    join public.warehouses w on w.id = r.vehicle_id
    left join public.profiles dp on dp.id = r.driver_id
    left join public.profiles sp on sp.id = r.settled_by
    where r.settled_at is not null and r.cash_via_settlement and r.cash_difference <> 0
      and r.settle_closing_id is not distinct from p_closing_id
    union all
    select 'income', d.id::text, 'Pago de faltante · ' || dp.full_name, 'Rutas', d.amount,
           d.created_at, cp.full_name
    from public.driver_debt_entries d
    join public.profiles dp on dp.id = d.driver_id
    left join public.profiles cp on cp.id = d.created_by
    where d.kind = 'pago' and d.method = 'efectivo' and d.voided_at is null
      and d.cash_closing_id is not distinct from p_closing_id
    order by created_at desc
    limit 300
  ) m;
  return v_result;
end;
$$;

-- Lo que cerraría el corte ahora; suma las líneas de rutas y lo que traen los
-- repartidores (`on_route`, informativo: todavía no es de la caja).
create or replace function public.cash_closing_preview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today   date := public.business_today();
  v_last    public.cash_closings%rowtype;
  v_totals  record;
  v_dates   jsonb := '[]'::jsonb;
  v_old     boolean;
begin
  perform public.assert_permission('caja.ver');

  select * into v_last from public.cash_closings order by date desc limit 1;
  select * into v_totals from public.cash_open_totals();

  if v_last.id is null or v_last.date < v_today then
    v_dates := jsonb_build_array(v_today);
    if v_last.id is null or v_last.date < v_today - 1 then
      v_old := exists (
        select 1 from public.incomes i
        where i.cash_closing_id is null and i.voided_at is null and i.method is not null
          and (i.created_at at time zone 'America/Mexico_City')::date < v_today
          and not public.income_on_route(i.id)
      ) or exists (
        select 1 from public.expenses e
        where e.cash_closing_id is null and e.voided_at is null and e.method is not null
          and (e.created_at at time zone 'America/Mexico_City')::date < v_today
          and not public.expense_on_route(e.ref_type, e.ref_id)
      ) or exists (
        select 1 from public.delivery_routes r
        where (r.float_given_at is not null and r.float_closing_id is null
               and (r.float_given_at at time zone 'America/Mexico_City')::date < v_today)
           or (r.settled_at is not null and r.cash_via_settlement and r.settle_closing_id is null
               and (r.settled_at at time zone 'America/Mexico_City')::date < v_today)
      ) or exists (
        select 1 from public.driver_debt_entries d
        where d.kind = 'pago' and d.method = 'efectivo' and d.voided_at is null
          and d.cash_closing_id is null
          and (d.created_at at time zone 'America/Mexico_City')::date < v_today
      );
      if v_old then
        v_dates := v_dates || jsonb_build_array(v_today - 1);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'today', v_today,
    'dates', v_dates,
    'last', case when v_last.id is null then null else jsonb_build_object(
      'id', v_last.id, 'folio', v_last.folio, 'date', v_last.date,
      'counted_cash', v_last.counted_cash, 'expected_cash', v_last.expected_cash,
      'difference', v_last.difference, 'closed_at', v_last.closed_at
    ) end,
    'opening_cash', coalesce(v_last.counted_cash, 0),
    'cash_sales', v_totals.cash_sales,
    'transfer_sales', v_totals.transfer_sales,
    'card_sales', v_totals.card_sales,
    'other_income', v_totals.other_income,
    'cash_expenses', v_totals.cash_expenses,
    'route_floats', v_totals.route_floats,
    'route_differences', v_totals.route_differences,
    'debt_payments', v_totals.debt_payments,
    'on_route', public.cash_on_route(),
    'movements', public.cash_movements(null)
  );
end;
$$;

-- Cierra el corte: lo de siempre más la línea de rutas, y marca solo lo que
-- incluye (lo que trae un repartidor se queda abierto).
create or replace function public.close_cash_day(
  p_date date,
  p_opening_cash numeric,
  p_counted_cash numeric,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today       date := public.business_today();
  v_date        date := coalesce(p_date, public.business_today());
  v_last        public.cash_closings%rowtype;
  v_totals      record;
  v_opening     numeric(14, 2);
  v_counted     numeric(14, 2) := round(p_counted_cash, 2);
  v_route_cash  numeric(14, 2);
  v_expected    numeric(14, 2);
  v_closing     public.cash_closings%rowtype;
begin
  perform public.assert_permission('caja.corte');
  perform public.cash_lock();

  if v_date > v_today or v_date < v_today - 1 then
    raise exception 'invalid_closing_date' using errcode = 'P0001';
  end if;
  select * into v_last from public.cash_closings order by date desc limit 1;
  if v_last.id is not null and v_last.date >= v_date then
    raise exception 'closing_date_taken' using errcode = 'P0001', detail = v_last.date::text;
  end if;

  v_opening := round(coalesce(p_opening_cash, v_last.counted_cash, 0), 2);
  if v_opening < 0 then
    raise exception 'invalid_opening_cash' using errcode = 'P0001';
  end if;
  if v_counted is null or v_counted < 0 then
    raise exception 'invalid_counted_cash' using errcode = 'P0001';
  end if;

  select * into v_totals from public.cash_open_totals();
  v_route_cash := v_totals.route_floats + v_totals.route_differences + v_totals.debt_payments;
  v_expected := v_opening + v_totals.cash_sales + v_totals.other_income - v_totals.cash_expenses
    + v_route_cash;

  insert into public.cash_closings (
    date, opening_cash, cash_sales, transfer_sales, card_sales, other_income, cash_expenses,
    route_cash, expected_cash, counted_cash, notes, user_id
  ) values (
    v_date, v_opening, v_totals.cash_sales, v_totals.transfer_sales, v_totals.card_sales,
    v_totals.other_income, v_totals.cash_expenses, v_route_cash, v_expected, v_counted,
    nullif(trim(coalesce(p_notes, '')), ''), auth.uid()
  )
  returning * into v_closing;

  update public.incomes set cash_closing_id = v_closing.id
  where cash_closing_id is null and voided_at is null and not public.income_on_route(id);
  update public.expenses set cash_closing_id = v_closing.id
  where cash_closing_id is null and voided_at is null
    and not public.expense_on_route(ref_type, ref_id);
  update public.payments set cash_closing_id = v_closing.id
  where cash_closing_id is null and voided_at is null
    and not (method = 'efectivo' and public.route_holds_cash(delivery_route_id));
  update public.delivery_routes set float_closing_id = v_closing.id
  where float_given_at is not null and float_closing_id is null;
  update public.delivery_routes set settle_closing_id = v_closing.id
  where settled_at is not null and cash_via_settlement and settle_closing_id is null;
  update public.driver_debt_entries set cash_closing_id = v_closing.id
  where kind = 'pago' and method = 'efectivo' and voided_at is null and cash_closing_id is null;

  perform public.log_activity(
    'caja.corte', 'cash_closing', v_closing.id::text,
    jsonb_build_object(
      'folio', v_closing.folio, 'date', v_closing.date, 'expected_cash', v_expected,
      'counted_cash', v_counted, 'difference', v_closing.difference, 'route_cash', v_route_cash
    )
  );
  return jsonb_build_object(
    'id', v_closing.id, 'folio', v_closing.folio, 'date', v_closing.date,
    'expected_cash', v_expected, 'counted_cash', v_counted, 'difference', v_closing.difference
  );
end;
$$;

-- Reportes › Cortes: suma la línea de rutas (cambia lo que devuelve).
drop function public.report_cash_closings(date, date);

create function public.report_cash_closings(p_from date, p_to date)
returns table (
  id uuid,
  folio text,
  date date,
  opening_cash numeric,
  cash_sales numeric,
  transfer_sales numeric,
  card_sales numeric,
  other_income numeric,
  cash_expenses numeric,
  route_cash numeric,
  expected_cash numeric,
  counted_cash numeric,
  difference numeric,
  closed_by text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver_finanzas');

  return query
  select
    c.id, c.folio, c.date, c.opening_cash::numeric, c.cash_sales::numeric,
    c.transfer_sales::numeric, c.card_sales::numeric, c.other_income::numeric,
    c.cash_expenses::numeric, c.route_cash, c.expected_cash, c.counted_cash::numeric,
    c.difference, p.full_name
  from public.cash_closings c
  left join public.profiles p on p.id = c.user_id
  where c.date between p_from and p_to
  order by c.date desc;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Fondo de cambio y gastos en ruta
-- ----------------------------------------------------------------------------

-- Fondo de cambio de una ruta de hoy en adelante (0 = sin fondo). Se cambia
-- mientras la ruta no se liquide y ningún corte lo haya tomado.
create or replace function public.set_route_float(p_date date, p_vehicle uuid, p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route   public.delivery_routes%rowtype;
  v_amount  numeric(14, 2) := round(p_amount, 2);
  v_name    text;
begin
  perform public.assert_permission('entregas.despachar');
  if v_amount is null or v_amount < 0 or v_amount > 1000000 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if p_date is null or p_date < public.business_today() then
    raise exception 'route_float_past' using errcode = 'P0001';
  end if;

  perform public.cash_lock();
  v_route := public.ensure_delivery_route(p_vehicle, p_date);
  select * into v_route from public.delivery_routes where id = v_route.id for update;
  if v_route.settled_at is not null then
    raise exception 'route_already_settled' using errcode = 'P0001';
  end if;
  if v_route.float_closing_id is not null and v_amount <> v_route.float_amount then
    raise exception 'route_float_in_closed_cut' using errcode = 'P0001';
  end if;

  update public.delivery_routes
  set float_amount = v_amount,
      float_given_at = case when v_amount > 0 then coalesce(float_given_at, now()) end,
      float_given_by = case when v_amount > 0 then auth.uid() end
  where id = v_route.id;

  select name into v_name from public.warehouses where id = p_vehicle;
  perform public.log_activity(
    'ruta.fondo', 'delivery_route', v_route.id::text,
    jsonb_build_object('name', v_name, 'date', p_date, 'amount', v_amount,
                       'previous', v_route.float_amount)
  );
  return jsonb_build_object('route_id', v_route.id, 'amount', v_amount);
end;
$$;

-- Gasto pagado con lo cobrado en la ruta. payload: { amount, kind: gasolina |
-- casetas | comida | reparacion | otro, notes?, receipt_path }. La foto del
-- ticket es obligatoria y va en `gastos/<camioneta>/<fecha>/`.
create or replace function public.register_route_expense(p_date date, p_vehicle uuid, payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payload   jsonb := coalesce(payload, '{}'::jsonb);
  v_kind      text := nullif(trim(coalesce(v_payload ->> 'kind', '')), '');
  v_notes     text := nullif(trim(coalesce(v_payload ->> 'notes', '')), '');
  v_receipt   text := nullif(trim(coalesce(v_payload ->> 'receipt_path', '')), '');
  v_prefix    text := 'gastos/' || p_vehicle::text || '/' || p_date::text || '/';
  v_amount    numeric(14, 2);
  v_label     text;
  v_vehicle   text;
  v_category  uuid;
  v_route     public.delivery_routes%rowtype;
  v_id        uuid;
begin
  perform public.assert_permission('entregas.cobrar');
  perform public.assert_route_actor(p_vehicle, p_date);

  begin
    v_amount := round((v_payload ->> 'amount')::numeric, 2);
  exception when others then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end;
  if v_amount is null or v_amount <= 0 or v_amount > 100000 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  v_label := case v_kind
    when 'gasolina' then 'Gasolina'
    when 'casetas' then 'Casetas'
    when 'comida' then 'Comida'
    when 'reparacion' then 'Reparación'
    when 'otro' then 'Otro gasto'
  end;
  if v_label is null then
    raise exception 'invalid_expense_kind' using errcode = 'P0001';
  end if;
  if v_kind = 'otro' and v_notes is null then
    raise exception 'expense_notes_required' using errcode = 'P0001';
  end if;
  if v_notes is not null and char_length(v_notes) > 300 then
    raise exception 'invalid_notes' using errcode = 'P0001';
  end if;
  if v_receipt is null then
    raise exception 'receipt_required' using errcode = 'P0001';
  end if;
  if left(v_receipt, length(v_prefix)) <> v_prefix then
    raise exception 'invalid_proof_path' using errcode = 'P0001';
  end if;
  if p_date is null or p_date > public.business_today() then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;

  perform public.cash_lock();
  v_route := public.ensure_delivery_route(p_vehicle, p_date);
  select * into v_route from public.delivery_routes where id = v_route.id for update;
  if v_route.settled_at is not null then
    raise exception 'route_settled' using errcode = 'P0001';
  end if;
  if not v_route.cash_via_settlement then
    raise exception 'route_cash_legacy' using errcode = 'P0001';
  end if;

  select id into v_category from public.expense_categories where code = 'gasto_ruta';
  if v_category is null then
    raise exception 'expense_category_missing' using errcode = 'P0001';
  end if;
  select name into v_vehicle from public.warehouses where id = p_vehicle;

  insert into public.expenses (
    date, concept, category_id, amount, method, ref_type, ref_id, notes, receipt_path, user_id
  ) values (
    p_date, v_label || ' · ' || v_vehicle, v_category, v_amount, 'efectivo', 'delivery_route',
    v_route.id, v_notes, v_receipt, auth.uid()
  )
  returning id into v_id;

  perform public.log_activity(
    'ruta.gasto', 'expense', v_id::text,
    jsonb_build_object('name', v_label || ' · ' || v_vehicle, 'date', p_date,
                       'amount', v_amount, 'notes', v_notes)
  );
  return jsonb_build_object('id', v_id, 'route_id', v_route.id, 'amount', v_amount);
end;
$$;

-- Quita un gasto capturado por error mientras la ruta no se liquide: el
-- despacho, o quien opera esa ruta.
create or replace function public.void_route_expense(p_expense uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense  public.expenses%rowtype;
  v_route    public.delivery_routes%rowtype;
  v_reason   text := trim(coalesce(p_reason, ''));
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  perform public.cash_lock();

  select * into v_expense from public.expenses where id = p_expense for update;
  if v_expense.id is null or v_expense.ref_type is distinct from 'delivery_route' then
    raise exception 'entry_not_found' using errcode = 'P0001';
  end if;
  select * into v_route from public.delivery_routes where id = v_expense.ref_id for update;
  if not public.has_permission('entregas.despachar') then
    perform public.assert_permission('entregas.cobrar');
    perform public.assert_route_actor(v_route.vehicle_id, v_route.date);
  end if;
  if v_expense.voided_at is not null then
    raise exception 'entry_voided' using errcode = 'P0001';
  end if;
  if v_route.settled_at is not null then
    raise exception 'route_settled' using errcode = 'P0001';
  end if;
  if v_expense.cash_closing_id is not null then
    raise exception 'entry_in_closed_cut' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'void_reason_required' using errcode = 'P0001';
  end if;

  update public.expenses
  set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason
  where id = p_expense;

  perform public.log_activity(
    'ruta.gasto_anulado', 'expense', p_expense::text,
    jsonb_build_object('name', v_expense.concept, 'amount', v_expense.amount, 'reason', v_reason)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Hacer cuentas y adeudos del repartidor
-- ----------------------------------------------------------------------------

-- Liquidación: esperado = fondo + cobrado en efectivo − gastos; contado = lo
-- que entrega el repartidor. Si no cuadra, el motivo es obligatorio; un
-- faltante queda como adeudo del conductor de la ruta. Se puede corregir
-- mientras ningún corte la haya tomado.
create or replace function public.settle_delivery_route(
  p_date date,
  p_vehicle uuid,
  p_counted numeric,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route       public.delivery_routes%rowtype;
  v_parts       record;
  v_expected    numeric(14, 2);
  v_counted     numeric(14, 2) := round(p_counted, 2);
  v_diff        numeric(14, 2);
  v_notes       text := nullif(trim(coalesce(p_notes, '')), '');
  v_correcting  boolean;
  v_name        text;
  v_driver      text;
begin
  perform public.assert_permission('entregas.despachar');
  perform public.cash_lock();

  select * into v_route
  from public.delivery_routes
  where vehicle_id = p_vehicle and date = p_date
  for update;
  if v_route.id is null or v_route.status <> 'terminada' then
    raise exception 'route_not_finished' using errcode = 'P0001';
  end if;
  v_correcting := v_route.settled_at is not null;
  if v_correcting and (not v_route.cash_via_settlement or v_route.settle_closing_id is not null) then
    raise exception 'route_already_settled' using errcode = 'P0001';
  end if;
  if v_counted is null or v_counted < 0 then
    raise exception 'invalid_counted_cash' using errcode = 'P0001';
  end if;
  if v_notes is not null and char_length(v_notes) > 300 then
    raise exception 'invalid_notes' using errcode = 'P0001';
  end if;

  select * into v_parts from public.route_cash_parts(v_route.id);
  v_expected := v_parts.float_amount + v_parts.collected - v_parts.spent;
  v_diff := v_counted - v_expected;
  if v_diff <> 0 and (v_notes is null or char_length(v_notes) < 3) then
    raise exception 'settle_reason_required' using errcode = 'P0001', detail = v_diff::text;
  end if;
  if v_diff < 0 and v_route.driver_id is null then
    raise exception 'route_driver_required' using errcode = 'P0001';
  end if;

  update public.delivery_routes
  set cash_collected = v_parts.collected, cash_spent = v_parts.spent,
      cash_expected = v_expected, cash_counted = v_counted,
      settled_at = now(), settled_by = auth.uid(), settlement_notes = v_notes
  where id = v_route.id;

  -- El faltante es un adeudo del conductor; una corrección reemplaza el anterior.
  update public.driver_debt_entries
  set voided_at = now(), voided_by = auth.uid(), void_reason = 'Liquidación corregida'
  where route_id = v_route.id and kind = 'faltante' and voided_at is null;
  if v_diff < 0 then
    insert into public.driver_debt_entries (driver_id, kind, amount, route_id, notes, created_by)
    values (v_route.driver_id, 'faltante', -v_diff, v_route.id, v_notes, auth.uid());
  end if;

  select name into v_name from public.warehouses where id = p_vehicle;
  select full_name into v_driver from public.profiles where id = v_route.driver_id;
  perform public.log_activity(
    case when v_correcting then 'ruta.liquidacion_corregida' else 'ruta.liquidada' end,
    'delivery_route', v_route.id::text,
    jsonb_build_object('name', v_name, 'date', p_date, 'driver', v_driver,
                       'float', v_parts.float_amount, 'collected', v_parts.collected,
                       'spent', v_parts.spent, 'expected', v_expected,
                       'counted', v_counted, 'difference', v_diff)
  );
  return jsonb_build_object(
    'expected', v_expected, 'counted', v_counted, 'difference', v_diff,
    'float', v_parts.float_amount, 'collected', v_parts.collected, 'spent', v_parts.spent,
    'debt', greatest(-v_diff, 0), 'driver', v_driver, 'corrected', v_correcting
  );
end;
$$;

-- Pago de un adeudo: efectivo (entra a la caja), nómina o perdonado (con
-- motivo). No pasa de lo que debe.
create or replace function public.register_driver_debt_payment(
  p_driver uuid,
  p_amount numeric,
  p_method text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount   numeric(14, 2) := round(p_amount, 2);
  v_notes    text := nullif(trim(coalesce(p_notes, '')), '');
  v_name     text;
  v_balance  numeric(14, 2);
  v_id       uuid;
begin
  perform public.assert_permission('entregas.despachar');
  if p_method is null or p_method not in ('efectivo', 'nomina', 'perdon') then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if v_notes is not null and char_length(v_notes) > 300 then
    raise exception 'invalid_notes' using errcode = 'P0001';
  end if;
  if p_method = 'perdon' and (v_notes is null or char_length(v_notes) < 3) then
    raise exception 'debt_reason_required' using errcode = 'P0001';
  end if;

  perform public.cash_lock();
  select full_name into v_name from public.profiles where id = p_driver;
  if v_name is null then
    raise exception 'driver_not_found' using errcode = 'P0001';
  end if;
  v_balance := public.driver_debt_balance(p_driver);
  if v_balance <= 0 then
    raise exception 'driver_no_debt' using errcode = 'P0001';
  end if;
  if v_amount > v_balance then
    raise exception 'payment_exceeds_balance' using errcode = 'P0001', detail = v_balance::text;
  end if;

  insert into public.driver_debt_entries (driver_id, kind, amount, method, notes, created_by)
  values (p_driver, 'pago', v_amount, p_method, v_notes, auth.uid())
  returning id into v_id;

  perform public.log_activity(
    'repartidor.adeudo_pagado', 'profile', p_driver::text,
    jsonb_build_object('name', v_name, 'amount', v_amount, 'method', p_method,
                       'balance', v_balance - v_amount, 'notes', v_notes)
  );
  return jsonb_build_object('id', v_id, 'balance', v_balance - v_amount);
end;
$$;

-- Quita un pago de adeudo capturado por error, mientras no esté en un corte.
create or replace function public.void_driver_debt_payment(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry   public.driver_debt_entries%rowtype;
  v_reason  text := trim(coalesce(p_reason, ''));
  v_name    text;
begin
  perform public.assert_permission('entregas.despachar');
  perform public.cash_lock();
  select * into v_entry from public.driver_debt_entries where id = p_id for update;
  if v_entry.id is null or v_entry.kind <> 'pago' then
    raise exception 'entry_not_found' using errcode = 'P0001';
  end if;
  if v_entry.voided_at is not null then
    raise exception 'entry_voided' using errcode = 'P0001';
  end if;
  if v_entry.cash_closing_id is not null then
    raise exception 'entry_in_closed_cut' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'void_reason_required' using errcode = 'P0001';
  end if;

  update public.driver_debt_entries
  set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason
  where id = p_id;

  select full_name into v_name from public.profiles where id = v_entry.driver_id;
  perform public.log_activity(
    'repartidor.pago_anulado', 'profile', v_entry.driver_id::text,
    jsonb_build_object('name', v_name, 'amount', v_entry.amount, 'reason', v_reason)
  );
end;
$$;

-- Liquidaciones del periodo, lo que traen los repartidores y sus adeudos.
create or replace function public.route_settlements(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.has_any_permission(array['entregas.despachar', 'caja.ver']) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'entregas.despachar';
  end if;

  select jsonb_build_object(
    'routes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'date', r.date, 'status', r.status,
        'vehicle', jsonb_build_object('id', w.id, 'name', w.name),
        'driver', case when dp.id is null then null
                       else jsonb_build_object('id', dp.id, 'name', dp.full_name) end,
        'float', cp.float_amount,
        'collected', coalesce(r.cash_collected, cp.collected),
        'spent', coalesce(r.cash_spent, cp.spent),
        'expected', coalesce(r.cash_expected, cp.float_amount + cp.collected - cp.spent),
        'counted', r.cash_counted, 'difference', r.cash_difference,
        'other_methods', (
          select coalesce(sum(p.amount), 0)
          from public.payments p
          where p.delivery_route_id = r.id and p.method <> 'efectivo'
            and p.voided_at is null and p.kind::text <> 'devolucion'
        ),
        'settled_at', r.settled_at, 'settled_by', sp.full_name, 'notes', r.settlement_notes,
        'via_settlement', r.cash_via_settlement, 'settle_locked', r.settle_closing_id is not null
      ) order by r.date desc, w.name)
      from public.delivery_routes r
      join public.warehouses w on w.id = r.vehicle_id
      left join public.profiles dp on dp.id = r.driver_id
      left join public.profiles sp on sp.id = r.settled_by
      cross join lateral public.route_cash_parts(r.id) cp
      where r.date between p_from and p_to
        and (r.settled_at is not null or r.status <> 'planeada'
             or cp.float_amount > 0 or cp.collected > 0 or cp.spent > 0)
    ), '[]'::jsonb),
    'on_route', public.cash_on_route(),
    'debts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'driver', jsonb_build_object('id', t.id, 'name', t.full_name),
        'balance', t.balance,
        'entries', coalesce((
          select jsonb_agg(x.e order by x.at desc)
          from (
            select d.created_at as at, jsonb_build_object(
              'id', d.id, 'kind', d.kind, 'amount', d.amount, 'method', d.method,
              'notes', d.notes, 'created_at', d.created_at, 'by', ep.full_name,
              'route', case when r.id is null then null
                            else jsonb_build_object('date', r.date, 'vehicle', w.name) end,
              'locked', d.cash_closing_id is not null
            ) as e
            from public.driver_debt_entries d
            left join public.profiles ep on ep.id = d.created_by
            left join public.delivery_routes r on r.id = d.route_id
            left join public.warehouses w on w.id = r.vehicle_id
            where d.driver_id = t.id and d.voided_at is null
            order by d.created_at desc
            limit 30
          ) x
        ), '[]'::jsonb)
      ) order by t.balance desc, t.full_name)
      from (
        select p.id, p.full_name, public.driver_debt_balance(p.id) as balance
        from public.profiles p
        where exists (
          select 1 from public.driver_debt_entries d where d.driver_id = p.id and d.voided_at is null
        )
      ) t
    ), '[]'::jsonb)
  )
  into v_result;
  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Tablero: fondo, gastos, adeudo del conductor y rutas sin liquidar
-- ----------------------------------------------------------------------------

-- Igual que en la 0014, más: en `route` el fondo, lo cobrado y gastado al
-- liquidar y si un corte ya la tomó; `expenses` de la ruta; el adeudo del
-- conductor; y `unsettled`: las rutas de días anteriores con dinero o que
-- salieron y no se han liquidado (las de quien maneja, para el repartidor).
create or replace function public.delivery_board(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_today      date := public.business_today();
  v_all        boolean;
  v_routes     jsonb;
  v_unsettled  jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  v_all := public.has_any_permission(array['entregas.ver', 'entregas.despachar']);
  if not v_all and not public.has_permission('entregas.marcar') then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'entregas.ver';
  end if;

  with stops as (
    select s.*
    from public.sales s
    where s.delivery_kind = 'domicilio' and s.status = 'activa' and s.vehicle_id is not null
      and (
        (s.delivery_status = 'entregada'
          and (s.delivered_at at time zone 'America/Mexico_City')::date = p_date)
        or (s.delivery_status = 'no_entregada'
          and ((coalesce(s.delivery_status_at, s.created_at) at time zone 'America/Mexico_City')::date = p_date
            or (p_date = v_today and s.delivery_date <= v_today)))
        or (s.delivery_status in ('por_entregar', 'en_camino')
          and (s.delivery_date = p_date or (p_date = v_today and s.delivery_date < v_today)))
      )
  ),
  vehicles as (
    select w.*, r.id as route_id,
           case when r.id is not null then r.driver_id else w.driver_id end as eff_driver
    from public.warehouses w
    left join public.delivery_routes r on r.vehicle_id = w.id and r.date = p_date
    where w.kind = 'vehiculo'
      and (w.is_active or exists (select 1 from stops st where st.vehicle_id = w.id))
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'vehicle', jsonb_build_object(
        'id', v.id, 'name', v.name, 'brand', v.brand, 'model', v.model, 'year', v.year,
        'plates', v.plates, 'color', v.color, 'photo_path', v.photo_path, 'is_active', v.is_active
      ),
      'driver', case when dp.id is null then null
                     else jsonb_build_object('id', dp.id, 'name', dp.full_name,
                                             'debt', public.driver_debt_balance(dp.id)) end,
      'route', case when r.id is null then null else jsonb_build_object(
        'id', r.id, 'status', r.status, 'loaded_at', r.loaded_at, 'started_at', r.started_at,
        'finished_at', r.finished_at, 'cash_expected', r.cash_expected,
        'cash_counted', r.cash_counted, 'cash_difference', r.cash_difference,
        'settled_at', r.settled_at, 'settled_by', sp.full_name, 'settlement_notes', r.settlement_notes,
        'float_amount', case when r.float_given_at is not null then r.float_amount else 0 end,
        'float_given_at', r.float_given_at, 'float_given_by', fp.full_name,
        'float_locked', r.float_closing_id is not null,
        'cash_collected', r.cash_collected, 'cash_spent', r.cash_spent,
        'settle_locked', r.settle_closing_id is not null,
        'cash_via_settlement', r.cash_via_settlement
      ) end,
      'collected', (
        select jsonb_build_object(
          'efectivo', coalesce(sum(p.amount) filter (where p.method = 'efectivo'), 0),
          'transferencia', coalesce(sum(p.amount) filter (where p.method = 'transferencia'), 0),
          'tarjeta', coalesce(sum(p.amount) filter (where p.method = 'tarjeta'), 0)
        )
        from public.payments p
        where r.id is not null and p.delivery_route_id = r.id
          and p.voided_at is null and p.kind <> 'devolucion'
      ),
      'expenses', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'label', split_part(e.concept, ' · ', 1), 'amount', e.amount,
          'notes', e.notes, 'receipt_path', e.receipt_path, 'created_at', e.created_at,
          'by', ep.full_name
        ) order by e.created_at)
        from public.expenses e
        left join public.profiles ep on ep.id = e.user_id
        where r.id is not null and e.ref_type = 'delivery_route' and e.ref_id = r.id
          and e.voided_at is null
      ), '[]'::jsonb),
      'stops', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'sale_id', st.id, 'folio', st.folio, 'sale_date', st.date,
            'delivery_date', st.delivery_date, 'status', st.delivery_status,
            'status_at', st.delivery_status_at, 'stop_order', st.delivery_stop_order,
            'customer', jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone),
            'zone', case when z.id is null then null
                         else jsonb_build_object('id', z.id, 'name', z.name) end,
            'address', st.delivery_address, 'references', st.delivery_references,
            'location', st.delivery_location, 'address_location', ca.location,
            'customer_location', c.maps_url,
            'payment_method', st.payment_method, 'pending_payment', st.pending_payment,
            'total', st.total, 'paid', st.paid_amount,
            'delivered_at', st.delivered_at, 'delivered_by', db.full_name,
            'received_by', st.delivery_received_by,
            'signature_path', st.delivery_signature_path, 'photo_path', st.delivery_photo_path,
            'failed_reason', st.delivery_failed_reason, 'notes', st.delivery_notes,
            'lines', coalesce((
              select jsonb_agg(jsonb_build_object(
                'product_id', pr.id, 'product_name', pr.name, 'base_unit', pr.base_unit,
                'presentation_id', pp.id, 'presentation_name', pp.name,
                'qty', sl.qty, 'factor', sl.factor
              ) order by sl.sort_order)
              from public.sale_lines sl
              join public.products pr on pr.id = sl.product_id
              join public.product_presentations pp on pp.id = sl.presentation_id
              where sl.sale_id = st.id
            ), '[]'::jsonb),
            'events', coalesce((
              select jsonb_agg(jsonb_build_object(
                'kind', e.kind, 'at', e.created_at, 'by', ep.full_name, 'route_id', e.route_id,
                'reason', e.reason,
                'notes', e.notes, 'amount', e.amount, 'method', e.method,
                'lat', e.lat, 'lng', e.lng, 'details', e.details
              ) order by e.created_at)
              from public.delivery_events e
              left join public.profiles ep on ep.id = e.user_id
              where e.sale_id = st.id
            ), '[]'::jsonb)
          )
          order by st.delivery_stop_order nulls last, z.name nulls last, st.created_at
        )
        from stops st
        join public.customers c on c.id = st.customer_id
        left join public.zones z on z.id = st.zone_id
        left join public.customer_addresses ca on ca.id = st.delivery_address_id
        left join public.profiles db on db.id = st.delivered_by
        where st.vehicle_id = v.id
      ), '[]'::jsonb)
    )
    order by v.is_active desc, v.name
  ), '[]'::jsonb)
  into v_routes
  from vehicles v
  left join public.delivery_routes r on r.id = v.route_id
  left join public.profiles dp on dp.id = v.eff_driver
  left join public.profiles sp on sp.id = r.settled_by
  left join public.profiles fp on fp.id = r.float_given_by
  where v_all or v.eff_driver = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'route_id', t.id, 'date', t.date, 'status', t.status,
    'vehicle', jsonb_build_object('id', t.vehicle_id, 'name', t.vehicle),
    'driver', t.driver, 'driver_id', t.driver_id,
    'amount', t.float_amount + t.collected - t.spent
  ) order by t.date, t.vehicle), '[]'::jsonb)
  into v_unsettled
  from (
    select r.id, r.date, r.status, r.vehicle_id, w.name as vehicle, dp.full_name as driver,
           r.driver_id,
           cp.float_amount, cp.collected, cp.spent
    from public.delivery_routes r
    join public.warehouses w on w.id = r.vehicle_id
    left join public.profiles dp on dp.id = r.driver_id
    cross join lateral public.route_cash_parts(r.id) cp
    where r.cash_via_settlement and r.settled_at is null and r.date < v_today
      and (v_all or r.driver_id = v_uid)
      and (r.status <> 'planeada' or cp.float_amount > 0 or cp.collected > 0 or cp.spent > 0)
  ) t;

  return jsonb_build_object(
    'date', p_date, 'today', v_today, 'settings', public.delivery_settings(),
    'routes', v_routes, 'unsettled', v_unsettled
  );
end;
$$;
