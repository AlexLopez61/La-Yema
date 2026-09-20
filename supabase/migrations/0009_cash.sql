-- ============================================================================
-- 0009 · Caja, anulaciones y devoluciones (Fase 6 + devolución híbrida)
--
--   cash_closings        — corte de caja global, uno por fecha (folio CTE-).
--                          Al cerrar MARCA lo que incluye (`cash_closing_id` en
--                          incomes, expenses y payments): lo que no tiene marca
--                          está abierto y cae en el siguiente corte. Equivale a
--                          «posterior al corte anterior» sin carreras entre
--                          una venta y un cierre simultáneos.
--   voided_*             — anulación lógica de pagos, ingresos y egresos: lo
--                          anulado deja de sumar en todo (corte, saldo,
--                          reportes). Solo se anula lo que NO está en un corte.
--   devolución           — lo que ya está en un corte cerrado no se anula: se
--                          regresa con un egreso automático «Devolución a
--                          cliente» (`code = 'devolucion'`) y un renglón
--                          `payments.kind = 'devolucion'` que resta del pagado.
--
-- Una sola regla, invisible para el usuario (`return_sale_money`): si ningún
-- pago vigente de la venta está en un corte cerrado → se anula; si alguno ya
-- lo está → devolución con la forma en que regresa el dinero.
--
-- RPCs SECURITY DEFINER: cancel_sale (ahora también con pagos, y merma opcional
-- si el producto regresa dañado), update_sale (total libre: regresa o cobra la
-- diferencia), register_income, register_expense, void_cash_entry,
-- cash_closing_preview, cash_movements y close_cash_day.
-- ============================================================================

-- El valor nuevo no puede usarse en esta misma transacción fuera de cuerpos
-- plpgsql: vistas e índices comparan `kind::text`.
alter type public.payment_kind add value if not exists 'devolucion';

-- ----------------------------------------------------------------------------
-- 1. Tablas y columnas
-- ----------------------------------------------------------------------------

create table public.cash_closings (
  id              uuid primary key default gen_random_uuid(),
  folio           text not null unique,
  date            date not null unique,
  opening_cash    public.money_amount not null,
  -- Ventas y abonos cobrados, por forma de pago.
  cash_sales      public.money_amount not null default 0,
  transfer_sales  public.money_amount not null default 0,
  card_sales      public.money_amount not null default 0,
  -- Ingresos manuales en efectivo.
  other_income    public.money_amount not null default 0,
  -- Egresos en efectivo: compras, gastos y devoluciones a clientes.
  cash_expenses   public.money_amount not null default 0,
  expected_cash   numeric(14, 2) not null,
  counted_cash    public.money_amount not null,
  difference      numeric(14, 2) generated always as (counted_cash - expected_cash) stored,
  notes           text,
  user_id         uuid references public.profiles (id) on delete set null,
  closed_at       timestamptz not null default now(),
  constraint cash_closings_amounts_nonneg check (opening_cash >= 0 and counted_cash >= 0)
);

create index cash_closings_date_idx on public.cash_closings (date desc);

create trigger cash_closings_assign_folio
  before insert on public.cash_closings
  for each row execute function public.assign_folio('CTE-');

alter table public.incomes
  add column cash_closing_id uuid references public.cash_closings (id) on delete restrict,
  add column voided_at       timestamptz,
  add column voided_by       uuid references public.profiles (id) on delete set null,
  add column void_reason     text;

alter table public.expenses
  add column cash_closing_id uuid references public.cash_closings (id) on delete restrict,
  add column voided_at       timestamptz,
  add column voided_by       uuid references public.profiles (id) on delete set null,
  add column void_reason     text;

alter table public.payments
  -- Solo en `kind = 'devolucion'`: el egreso con el que salió el dinero.
  add column expense_id      uuid references public.expenses (id) on delete set null,
  add column cash_closing_id uuid references public.cash_closings (id) on delete restrict,
  add column voided_at       timestamptz,
  add column voided_by       uuid references public.profiles (id) on delete set null,
  add column void_reason     text;

-- Lo abierto (sin corte y vigente) es lo que suma el corte en curso.
create index incomes_open_idx on public.incomes (created_at)
  where cash_closing_id is null and voided_at is null;
create index expenses_open_idx on public.expenses (created_at)
  where cash_closing_id is null and voided_at is null;
create index incomes_closing_idx on public.incomes (cash_closing_id);
create index expenses_closing_idx on public.expenses (cash_closing_id);

insert into public.expense_categories (code, name, is_system) values
  ('devolucion', 'Devolución a cliente', true);

-- ----------------------------------------------------------------------------
-- 2. Helpers internos
-- ----------------------------------------------------------------------------

-- Serializa cierres, anulaciones y devoluciones: decidir «¿ya está en un
-- corte?» y cerrar el corte nunca corren a la vez.
create or replace function public.cash_lock()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('cash_closing', 0));
end;
$$;

revoke execute on function public.cash_lock() from public, anon, authenticated;

-- Pagado neto de una venta: pagos vigentes menos devoluciones.
create or replace function public.sale_net_paid(p_sale_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    sum(case when p.kind::text = 'devolucion' then -p.amount else p.amount end), 0
  )::numeric(14, 2)
  from public.payments p
  where p.sale_id = p_sale_id and p.voided_at is null;
$$;

revoke execute on function public.sale_net_paid(uuid) from public, anon, authenticated;

-- Movimiento `merma` + egreso automático por costo (precio de compra de la
-- presentación predeterminada / su factor). Quien llama ya validó permiso,
-- almacén y cantidad. Devuelve {movement_id, expense_id, amount}.
create or replace function public.shrinkage_internal(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_qty numeric,
  p_reason text,
  p_notes text,
  p_ref_type text default null,
  p_ref_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product    public.products%rowtype;
  v_available  numeric;
  v_unit_cost  numeric;
  v_amount     numeric(14, 2);
  v_category   uuid;
  v_movement   uuid;
  v_expense    uuid;
begin
  select * into v_product from public.products where id = p_product_id;

  v_available := public.lock_stock(p_warehouse_id, p_product_id);
  if v_available < p_qty then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = trim_scale(v_available)::text;
  end if;

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id, notes
  ) values (
    p_warehouse_id, p_product_id, -p_qty, 'merma', p_reason, p_ref_type, p_ref_id, auth.uid(), p_notes
  )
  returning id into v_movement;

  select pp.purchase_price / pp.factor into v_unit_cost
  from public.product_presentations pp
  where pp.product_id = p_product_id and pp.is_default;
  v_amount := round(p_qty * coalesce(v_unit_cost, 0), 2);

  if v_amount > 0 then
    select id into v_category from public.expense_categories where code = 'merma';
    if v_category is null then
      raise exception 'shrinkage_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      concept, category_id, amount, method, ref_type, ref_id, notes, user_id
    ) values (
      'Merma · ' || v_product.name || ' · ' || trim_scale(p_qty)::text || ' '
        || public.unit_label(v_product.base_unit, p_qty),
      v_category, v_amount, null, 'inventory_movement', v_movement,
      coalesce(p_reason || coalesce(' · ' || p_notes, ''), p_notes),
      auth.uid()
    )
    returning id into v_expense;
  end if;

  return jsonb_build_object('movement_id', v_movement, 'expense_id', v_expense, 'amount', v_amount);
end;
$$;

revoke execute on function public.shrinkage_internal(uuid, uuid, numeric, text, text, text, uuid)
  from public, anon, authenticated;

-- Regresa p_amount de lo cobrado en una venta. Quien llama ya validó el
-- permiso y tiene la venta con candado.
--   · Ningún pago vigente en un corte cerrado → ANULACIÓN: anula pagos (y sus
--     ingresos) del más reciente al más antiguo; si el último cubría de más,
--     repone el remanente con sus mismos datos. p_method se ignora.
--   · Algún pago ya en un corte cerrado → DEVOLUCIÓN: egreso automático con
--     p_method (obligatorio) y renglón `devolucion` en payments.
-- Devuelve { mode: 'anulacion' | 'devolucion', amount, method }.
create or replace function public.return_sale_money(
  p_sale_id uuid,
  p_amount numeric,
  p_method public.money_method,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_customer  text;
  v_left      numeric(14, 2) := round(p_amount, 2);
  v_pay       public.payments%rowtype;
  v_last      public.payments%rowtype;
  v_category  uuid;
  v_income    uuid;
  v_expense   uuid;
begin
  perform public.cash_lock();

  select * into v_sale from public.sales where id = p_sale_id;
  select name into v_customer from public.customers where id = v_sale.customer_id;

  if exists (
    select 1 from public.payments p
    where p.sale_id = p_sale_id and p.voided_at is null and p.cash_closing_id is not null
  ) then
    if p_method is null then
      raise exception 'refund_method_required' using errcode = 'P0001', detail = v_left::text;
    end if;
    select id into v_category from public.expense_categories where code = 'devolucion';
    if v_category is null then
      raise exception 'refund_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      concept, category_id, amount, method, ref_type, ref_id, notes, user_id
    ) values (
      'Devolución ' || v_sale.folio || ' · ' || v_customer, v_category, v_left, p_method,
      'sale', v_sale.id, p_reason, auth.uid()
    )
    returning id into v_expense;
    insert into public.payments (sale_id, kind, amount, method, expense_id, user_id, notes)
    values (v_sale.id, 'devolucion', v_left, p_method, v_expense, auth.uid(), p_reason);

    return jsonb_build_object('mode', 'devolucion', 'amount', round(p_amount, 2), 'method', p_method);
  end if;

  for v_pay in
    select * from public.payments p
    where p.sale_id = p_sale_id and p.voided_at is null and p.kind::text <> 'devolucion'
    order by p.created_at desc, p.id
  loop
    exit when v_left <= 0;
    update public.payments
    set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
    where id = v_pay.id;
    update public.incomes
    set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
    where id = v_pay.income_id;
    v_left := v_left - v_pay.amount;
    v_last := v_pay;
  end loop;
  if v_left > 0 then
    raise exception 'refund_exceeds_paid' using errcode = 'P0001';
  end if;

  if v_left < 0 then
    select id into v_category
    from public.income_categories
    where code = case when v_last.kind = 'venta' then 'venta' else 'abono' end;
    if v_category is null then
      raise exception 'income_category_missing' using errcode = 'P0001';
    end if;
    insert into public.incomes (
      date, concept, category_id, amount, method, reference, ref_type, ref_id, notes, user_id
    ) values (
      v_last.date,
      case when v_last.kind = 'venta' then 'Venta ' else 'Abono ' end || v_sale.folio || ' · ' || v_customer,
      v_category, -v_left, v_last.method, v_sale.folio, 'sale', v_sale.id,
      'Repone el pago anulado al modificar la venta', v_last.user_id
    )
    returning id into v_income;
    insert into public.payments (sale_id, kind, date, amount, method, income_id, user_id, notes)
    values (
      v_sale.id, v_last.kind, v_last.date, -v_left, v_last.method, v_income, v_last.user_id,
      coalesce(v_last.notes, 'Repone el pago anulado al modificar la venta')
    );
  end if;

  return jsonb_build_object('mode', 'anulacion', 'amount', round(p_amount, 2), 'method', null);
end;
$$;

revoke execute on function public.return_sale_money(uuid, numeric, public.money_method, text)
  from public, anon, authenticated;

-- Totales de lo abierto (sin corte, vigente). Una sola implementación para la
-- vista previa y para el cierre.
create or replace function public.cash_open_totals()
returns table (
  cash_sales numeric,
  transfer_sales numeric,
  card_sales numeric,
  other_income numeric,
  cash_expenses numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(sum(i.amount) filter (where i.method = 'efectivo' and c.code in ('venta', 'abono')), 0),
    coalesce(sum(i.amount) filter (where i.method = 'transferencia' and c.code in ('venta', 'abono')), 0),
    coalesce(sum(i.amount) filter (where i.method = 'tarjeta' and c.code in ('venta', 'abono')), 0),
    coalesce(sum(i.amount) filter (
      where i.method = 'efectivo' and (c.code is null or c.code not in ('venta', 'abono'))
    ), 0),
    (
      select coalesce(sum(e.amount), 0)
      from public.expenses e
      where e.cash_closing_id is null and e.voided_at is null and e.method = 'efectivo'
    )
  from public.incomes i
  join public.income_categories c on c.id = i.category_id
  where i.cash_closing_id is null and i.voided_at is null;
$$;

revoke execute on function public.cash_open_totals() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Inventario: register_shrinkage sobre el helper compartido
-- ----------------------------------------------------------------------------

create or replace function public.register_shrinkage(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_qty_base numeric,
  p_notes text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse  public.warehouses%rowtype;
  v_product    public.products%rowtype;
  v_qty        numeric;
  v_reason     text;
  v_result     jsonb;
begin
  perform public.assert_permission('inventario.merma');

  select * into v_warehouse from public.warehouses where id = p_warehouse_id;
  if not found or not v_warehouse.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  select * into v_product from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  v_qty := round(p_qty_base, 3);
  if v_qty is null or v_qty <= 0 then
    raise exception 'invalid_qty' using errcode = 'P0001';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  v_result := public.shrinkage_internal(
    p_warehouse_id, p_product_id, v_qty, v_reason, nullif(trim(coalesce(p_notes, '')), '')
  );

  perform public.log_activity(
    'inventario.merma', 'inventory_movement', v_result ->> 'movement_id',
    jsonb_build_object(
      'name', v_product.name,
      'warehouse', v_warehouse.name,
      'qty_base', v_qty,
      'unit', v_product.base_unit,
      'reason', v_reason,
      'amount', v_result -> 'amount',
      'expense_id', v_result -> 'expense_id'
    )
  );
  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Ventas: cancelar y modificar con dinero de por medio
-- ----------------------------------------------------------------------------

-- Cancela una venta activa, con o sin pagos. Lo cobrado se anula o se devuelve
-- (return_sale_money); el inventario regresa al almacén y, si p_damaged, sale
-- enseguida como merma con su egreso por costo. Devuelve
-- { mode: 'none' | 'anulacion' | 'devolucion', refunded, method, shrinkage }.
drop function public.cancel_sale(uuid, text);
create function public.cancel_sale(
  p_sale_id uuid,
  p_reason text,
  p_refund_method public.money_method default null,
  p_damaged boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale       public.sales%rowtype;
  v_customer   text;
  v_reason     text := trim(coalesce(p_reason, ''));
  v_refund     jsonb := jsonb_build_object('mode', 'none', 'amount', 0, 'method', null);
  v_line       record;
  v_shrinkage  numeric(14, 2) := 0;
begin
  perform public.assert_permission('ventas.cancelar');

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'cancel_reason_required' using errcode = 'P0001';
  end if;

  if v_sale.paid_amount > 0 then
    v_refund := public.return_sale_money(v_sale.id, v_sale.paid_amount, p_refund_method, v_reason);
  end if;

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id, notes
  )
  select
    v_sale.warehouse_id, sl.product_id, sum(round(sl.qty * sl.factor, 3)), 'cancelacion',
    v_sale.folio, 'sale', v_sale.id, auth.uid(), v_reason
  from public.sale_lines sl
  where sl.sale_id = v_sale.id
  group by sl.product_id;

  if coalesce(p_damaged, false) then
    for v_line in
      select sl.product_id, sum(round(sl.qty * sl.factor, 3)) as qty_base
      from public.sale_lines sl
      where sl.sale_id = v_sale.id
      group by sl.product_id
      order by sl.product_id
    loop
      v_shrinkage := v_shrinkage + coalesce((public.shrinkage_internal(
        v_sale.warehouse_id, v_line.product_id, v_line.qty_base, 'Devolución en mal estado',
        'Venta ' || v_sale.folio || ' cancelada', 'sale', v_sale.id
      ) ->> 'amount')::numeric, 0);
    end loop;
  end if;

  update public.sales
  set status = 'cancelada', cancelled_at = now(), cancelled_by = auth.uid(),
      cancel_reason = v_reason, paid_amount = 0, payment_status = 'pendiente'
  where id = v_sale.id;

  update public.quotes set status = 'enviada', sale_id = null where sale_id = v_sale.id;

  select name into v_customer from public.customers where id = v_sale.customer_id;
  perform public.log_activity(
    'venta.cancelada', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'name', v_customer, 'total', v_sale.total, 'reason', v_reason,
      'refund_mode', v_refund ->> 'mode', 'refunded', v_refund -> 'amount',
      'refund_method', v_refund -> 'method', 'damaged', coalesce(p_damaged, false),
      'shrinkage', v_shrinkage
    )
  );
  return jsonb_build_object(
    'mode', v_refund ->> 'mode', 'refunded', v_refund -> 'amount', 'method', v_refund -> 'method',
    'shrinkage', v_shrinkage
  );
end;
$$;

-- Modifica líneas, descuento global y notas de una venta activa y ajusta el
-- inventario por la diferencia. El total es libre:
--   · baja de lo cobrado → regresa la diferencia (return_sale_money); exige
--     además `ventas.cancelar` y motivo (`reason`), y `refund_method` cuando
--     toca devolución;
--   · sube en una venta de contado → cobra la diferencia con la forma de pago
--     de la venta (pago + ingreso nuevos);
--   · a crédito, subir solo aumenta el saldo.
-- payload: { id, global_discount?, notes?, lines: [...], reason?, refund_method? }.
create or replace function public.update_sale(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale       public.sales%rowtype;
  v_customer   text;
  v_old_lines  jsonb;
  v_old_needs  jsonb;
  v_lines      jsonb;
  v_line       jsonb;
  v_index      integer := 0;
  v_needs      jsonb := '{}'::jsonb;
  v_delta      jsonb := '{}'::jsonb;
  v_key        text;
  v_diff       numeric;
  v_discount   numeric(14, 2);
  v_subtotal   numeric(14, 2);
  v_total      numeric(14, 2);
  v_paid       numeric(14, 2);
  v_status     public.sale_payment_status;
  v_reason     text;
  v_method     public.money_method;
  v_refund     jsonb;
  v_charged    numeric(14, 2) := 0;
  v_category   uuid;
  v_income     uuid;
begin
  perform public.assert_permission('ventas.modificar');
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    select * into v_sale from public.sales where id = (payload ->> 'id')::uuid for update;
  exception when others then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end;
  if v_sale.id is null then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;

  select
    coalesce(jsonb_object_agg(
      sl.presentation_id::text,
      jsonb_build_object('unit_price', sl.unit_price, 'price_source', sl.price_source)
    ), '{}'::jsonb)
  into v_old_lines
  from public.sale_lines sl where sl.sale_id = v_sale.id;

  select coalesce(jsonb_object_agg(t.product_id::text, t.qty_base), '{}'::jsonb)
  into v_old_needs
  from (
    select sl.product_id, sum(round(sl.qty * sl.factor, 3)) as qty_base
    from public.sale_lines sl where sl.sale_id = v_sale.id
    group by sl.product_id
  ) t;

  v_lines := public.price_document_lines(v_sale.customer_id, payload -> 'lines', v_old_lines);

  begin
    v_discount := round(coalesce(nullif(payload ->> 'global_discount', '')::numeric, 0), 2);
  exception when others then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end;
  if v_discount < 0 then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end if;

  delete from public.sale_lines where sale_id = v_sale.id;
  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into public.sale_lines (
      sale_id, product_id, presentation_id, qty, factor, unit_price, price_source,
      line_discount_pct, sort_order
    ) values (
      v_sale.id,
      (v_line ->> 'product_id')::uuid,
      (v_line ->> 'presentation_id')::uuid,
      (v_line ->> 'qty')::numeric,
      (v_line ->> 'factor')::numeric,
      (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'price_source')::public.price_source,
      (v_line ->> 'line_discount_pct')::numeric,
      v_index
    );
    v_needs := v_needs || jsonb_build_object(
      v_line ->> 'product_id',
      coalesce((v_needs ->> (v_line ->> 'product_id'))::numeric, 0)
        + round((v_line ->> 'qty')::numeric * (v_line ->> 'factor')::numeric, 3)
    );
    v_index := v_index + 1;
  end loop;

  select coalesce(sum(subtotal), 0) into v_subtotal from public.sale_lines where sale_id = v_sale.id;
  if v_discount > v_subtotal then
    raise exception 'discount_exceeds_subtotal' using errcode = 'P0001';
  end if;
  v_total := v_subtotal - v_discount;
  if v_total <= 0 then
    raise exception 'invalid_total' using errcode = 'P0001';
  end if;

  -- Diferencia de inventario por producto: nuevo − anterior.
  for v_key in
    select k from (
      select jsonb_object_keys(v_needs) as k
      union
      select jsonb_object_keys(v_old_needs)
    ) keys order by k
  loop
    v_diff := coalesce((v_needs ->> v_key)::numeric, 0) - coalesce((v_old_needs ->> v_key)::numeric, 0);
    if v_diff <> 0 then
      v_delta := v_delta || jsonb_build_object(v_key, v_diff);
    end if;
  end loop;
  perform public.assert_stock_for(v_sale.warehouse_id, v_delta);

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id, notes
  )
  select
    v_sale.warehouse_id, d.key::uuid, -(d.value::text)::numeric, 'venta', v_sale.folio, 'sale',
    v_sale.id, auth.uid(), 'Modificación de la venta'
  from jsonb_each(v_delta) d;

  -- Dinero: regresar lo cobrado de más o cobrar la diferencia de contado.
  v_paid := v_sale.paid_amount;
  select name into v_customer from public.customers where id = v_sale.customer_id;

  if v_total < v_paid then
    perform public.assert_permission('ventas.cancelar');
    v_reason := trim(coalesce(payload ->> 'reason', ''));
    if char_length(v_reason) < 3 then
      raise exception 'refund_reason_required' using errcode = 'P0001', detail = (v_paid - v_total)::text;
    end if;
    begin
      v_method := nullif(payload ->> 'refund_method', '')::public.money_method;
    exception when others then
      raise exception 'invalid_payment_method' using errcode = 'P0001';
    end;
    v_refund := public.return_sale_money(v_sale.id, v_paid - v_total, v_method, v_reason);
    v_paid := v_total;
  elsif v_sale.payment_method <> 'credito' and v_total > v_paid then
    v_charged := v_total - v_paid;
    select id into v_category from public.income_categories where code = 'venta';
    if v_category is null then
      raise exception 'income_category_missing' using errcode = 'P0001';
    end if;
    insert into public.incomes (
      concept, category_id, amount, method, reference, ref_type, ref_id, notes, user_id
    ) values (
      'Venta ' || v_sale.folio || ' · ' || v_customer, v_category, v_charged,
      v_sale.payment_method::text::public.money_method, v_sale.folio, 'sale', v_sale.id,
      'Diferencia por modificación de la venta', auth.uid()
    )
    returning id into v_income;
    insert into public.payments (sale_id, kind, amount, method, income_id, user_id, notes)
    values (
      v_sale.id, 'venta', v_charged, v_sale.payment_method::text::public.money_method, v_income,
      auth.uid(), 'Diferencia por modificación de la venta'
    );
    v_paid := v_total;
  end if;

  v_status := case
    when v_paid >= v_total then 'pagado'
    when v_paid > 0 then 'parcial'
    else 'pendiente'
  end;
  update public.sales
  set global_discount = v_discount,
      subtotal = v_subtotal,
      total = v_total,
      paid_amount = v_paid,
      payment_status = v_status,
      notes = nullif(trim(coalesce(payload ->> 'notes', '')), '')
  where id = v_sale.id;

  perform public.log_activity(
    'venta.modificada', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'name', v_customer, 'total', v_total, 'previous_total', v_sale.total,
      'lines', v_index, 'refund_mode', v_refund ->> 'mode', 'refunded', v_refund -> 'amount',
      'refund_method', v_refund -> 'method', 'charged', v_charged, 'reason', v_reason
    )
  );
  return jsonb_build_object(
    'sale_id', v_sale.id, 'folio', v_sale.folio, 'total', v_total,
    'balance', v_total - v_paid, 'payment_status', v_status,
    'refund_mode', v_refund ->> 'mode', 'refunded', coalesce(v_refund -> 'amount', '0'::jsonb),
    'charged', v_charged
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Ingresos y egresos manuales
-- ----------------------------------------------------------------------------

-- Valida lo común de un alta manual. Devuelve { date, concept, amount, method,
-- notes }. Las categorías de sistema son de los movimientos automáticos.
create or replace function public.cash_entry_fields(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date     date;
  v_concept  text;
  v_amount   numeric(14, 2);
  v_method   public.money_method;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  begin
    v_date := coalesce(nullif(payload ->> 'date', '')::date, public.business_today());
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_date > public.business_today() then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;
  v_concept := trim(coalesce(payload ->> 'concept', ''));
  if char_length(v_concept) < 2 then
    raise exception 'invalid_concept' using errcode = 'P0001';
  end if;
  begin
    v_amount := round((payload ->> 'amount')::numeric, 2);
  exception when others then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  begin
    v_method := (payload ->> 'method')::public.money_method;
  exception when others then
    v_method := null;
  end;
  if v_method is null then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'date', v_date, 'concept', v_concept, 'amount', v_amount, 'method', v_method,
    'notes', nullif(trim(coalesce(payload ->> 'notes', '')), '')
  );
end;
$$;

revoke execute on function public.cash_entry_fields(jsonb) from public, anon, authenticated;

-- payload: { date?, concept, category_id, amount, method, reference?, notes? }.
create or replace function public.register_income(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fields    jsonb;
  v_category  public.income_categories%rowtype;
  v_id        uuid;
begin
  perform public.assert_permission('ingresos.registrar');
  v_fields := public.cash_entry_fields(payload);

  begin
    select * into v_category
    from public.income_categories where id = (payload ->> 'category_id')::uuid;
  exception when others then
    raise exception 'category_not_found' using errcode = 'P0001';
  end;
  if v_category.id is null or not v_category.is_active then
    raise exception 'category_not_found' using errcode = 'P0001';
  end if;
  if v_category.is_system then
    raise exception 'system_category_manual' using errcode = 'P0001';
  end if;

  insert into public.incomes (date, concept, category_id, amount, method, reference, notes, user_id)
  values (
    (v_fields ->> 'date')::date, v_fields ->> 'concept', v_category.id,
    (v_fields ->> 'amount')::numeric, (v_fields ->> 'method')::public.money_method,
    nullif(trim(coalesce(payload ->> 'reference', '')), ''), v_fields ->> 'notes', auth.uid()
  )
  returning id into v_id;

  perform public.log_activity(
    'ingreso.registrado', 'income', v_id::text,
    jsonb_build_object(
      'name', v_fields ->> 'concept', 'category', v_category.name,
      'amount', v_fields -> 'amount', 'method', v_fields ->> 'method'
    )
  );
  return jsonb_build_object('id', v_id);
end;
$$;

-- payload: { date?, concept, category_id, amount, method, supplier_id?, notes? }.
create or replace function public.register_expense(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fields    jsonb;
  v_category  public.expense_categories%rowtype;
  v_supplier  uuid;
  v_id        uuid;
begin
  perform public.assert_permission('egresos.registrar');
  v_fields := public.cash_entry_fields(payload);

  begin
    select * into v_category
    from public.expense_categories where id = (payload ->> 'category_id')::uuid;
  exception when others then
    raise exception 'category_not_found' using errcode = 'P0001';
  end;
  if v_category.id is null or not v_category.is_active then
    raise exception 'category_not_found' using errcode = 'P0001';
  end if;
  if v_category.is_system then
    raise exception 'system_category_manual' using errcode = 'P0001';
  end if;

  if nullif(payload ->> 'supplier_id', '') is not null then
    begin
      select id into v_supplier from public.suppliers where id = (payload ->> 'supplier_id')::uuid;
    exception when others then
      v_supplier := null;
    end;
    if v_supplier is null then
      raise exception 'supplier_not_found' using errcode = 'P0001';
    end if;
  end if;

  insert into public.expenses (date, concept, category_id, amount, method, supplier_id, notes, user_id)
  values (
    (v_fields ->> 'date')::date, v_fields ->> 'concept', v_category.id,
    (v_fields ->> 'amount')::numeric, (v_fields ->> 'method')::public.money_method,
    v_supplier, v_fields ->> 'notes', auth.uid()
  )
  returning id into v_id;

  perform public.log_activity(
    'egreso.registrado', 'expense', v_id::text,
    jsonb_build_object(
      'name', v_fields ->> 'concept', 'category', v_category.name,
      'amount', v_fields -> 'amount', 'method', v_fields ->> 'method'
    )
  );
  return jsonb_build_object('id', v_id);
end;
$$;

-- Anula un ingreso o egreso MANUAL capturado por error, mientras no esté en un
-- corte cerrado (después se corrige con el movimiento contrario). Los
-- automáticos se corrigen desde su origen (venta, compra, merma).
create or replace function public.void_cash_entry(p_kind text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason    text := trim(coalesce(p_reason, ''));
  v_concept   text;
  v_amount    numeric;
  v_ref       text;
  v_closing   uuid;
  v_voided    timestamptz;
begin
  if p_kind = 'income' then
    perform public.assert_permission('ingresos.registrar');
  elsif p_kind = 'expense' then
    perform public.assert_permission('egresos.registrar');
  else
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  perform public.cash_lock();

  if p_kind = 'income' then
    select concept, amount, ref_type, cash_closing_id, voided_at
    into v_concept, v_amount, v_ref, v_closing, v_voided
    from public.incomes where id = p_id for update;
  else
    select concept, amount, ref_type, cash_closing_id, voided_at
    into v_concept, v_amount, v_ref, v_closing, v_voided
    from public.expenses where id = p_id for update;
  end if;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0001';
  end if;
  if v_ref is not null then
    raise exception 'entry_not_manual' using errcode = 'P0001';
  end if;
  if v_voided is not null then
    raise exception 'entry_voided' using errcode = 'P0001';
  end if;
  if v_closing is not null then
    raise exception 'entry_in_closed_cut' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'void_reason_required' using errcode = 'P0001';
  end if;

  if p_kind = 'income' then
    update public.incomes
    set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason where id = p_id;
  else
    update public.expenses
    set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason where id = p_id;
  end if;

  perform public.log_activity(
    case when p_kind = 'income' then 'ingreso.anulado' else 'egreso.anulado' end,
    p_kind, p_id::text,
    jsonb_build_object('name', v_concept, 'amount', v_amount, 'reason', v_reason)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Corte de caja
-- ----------------------------------------------------------------------------

-- Movimientos de EFECTIVO de un corte (o de lo abierto, con null), más
-- recientes primero: [{ kind: 'income' | 'expense', id, concept, category,
-- amount, created_at, user }]. Con `caja.ver`, aunque no se lean ingresos ni
-- egresos.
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
    select 'income' as kind, i.id, i.concept, c.name as category, i.amount, i.created_at,
           p.full_name as "user"
    from public.incomes i
    join public.income_categories c on c.id = i.category_id
    left join public.profiles p on p.id = i.user_id
    where i.method = 'efectivo' and i.voided_at is null
      and i.cash_closing_id is not distinct from p_closing_id
    union all
    select 'expense', e.id, e.concept, c.name, e.amount, e.created_at, p.full_name
    from public.expenses e
    join public.expense_categories c on c.id = e.category_id
    left join public.profiles p on p.id = e.user_id
    where e.method = 'efectivo' and e.voided_at is null
      and e.cash_closing_id is not distinct from p_closing_id
    order by created_at desc
    limit 300
  ) m;
  return v_result;
end;
$$;

-- Lo que cerraría el corte ahora: totales en vivo, caja inicial propuesta (lo
-- contado en el corte anterior) y las fechas que puede llevar (hoy, o ayer si
-- quedó sin corte y hay movimientos de antes de hoy; vacío = hoy ya se cerró).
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
      ) or exists (
        select 1 from public.expenses e
        where e.cash_closing_id is null and e.voided_at is null and e.method is not null
          and (e.created_at at time zone 'America/Mexico_City')::date < v_today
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
    'movements', public.cash_movements(null)
  );
end;
$$;

-- Cierra el corte: calcula los totales de lo abierto en SQL, guarda el corte y
-- marca lo que incluye. Un corte por fecha, en orden; p_date = hoy o ayer.
-- Devuelve { id, folio, date, expected_cash, counted_cash, difference }.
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
  v_today     date := public.business_today();
  v_date      date := coalesce(p_date, public.business_today());
  v_last      public.cash_closings%rowtype;
  v_totals    record;
  v_opening   numeric(14, 2);
  v_counted   numeric(14, 2) := round(p_counted_cash, 2);
  v_expected  numeric(14, 2);
  v_closing   public.cash_closings%rowtype;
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
  v_expected := v_opening + v_totals.cash_sales + v_totals.other_income - v_totals.cash_expenses;

  insert into public.cash_closings (
    date, opening_cash, cash_sales, transfer_sales, card_sales, other_income, cash_expenses,
    expected_cash, counted_cash, notes, user_id
  ) values (
    v_date, v_opening, v_totals.cash_sales, v_totals.transfer_sales, v_totals.card_sales,
    v_totals.other_income, v_totals.cash_expenses, v_expected, v_counted,
    nullif(trim(coalesce(p_notes, '')), ''), auth.uid()
  )
  returning * into v_closing;

  update public.incomes set cash_closing_id = v_closing.id
  where cash_closing_id is null and voided_at is null;
  update public.expenses set cash_closing_id = v_closing.id
  where cash_closing_id is null and voided_at is null;
  update public.payments set cash_closing_id = v_closing.id
  where cash_closing_id is null and voided_at is null;

  perform public.log_activity(
    'caja.corte', 'cash_closing', v_closing.id::text,
    jsonb_build_object(
      'folio', v_closing.folio, 'date', v_closing.date, 'expected_cash', v_expected,
      'counted_cash', v_counted, 'difference', v_closing.difference
    )
  );
  return jsonb_build_object(
    'id', v_closing.id, 'folio', v_closing.folio, 'date', v_closing.date,
    'expected_cash', v_expected, 'counted_cash', v_counted, 'difference', v_closing.difference
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. RLS
-- ----------------------------------------------------------------------------

alter table public.cash_closings enable row level security;

create policy cash_closings_select on public.cash_closings
  for select to authenticated using (public.has_permission('caja.ver'));
-- Escrituras solo por RPC.

-- Quien registra egresos elige proveedor (opcional).
drop policy suppliers_select on public.suppliers;
create policy suppliers_select on public.suppliers
  for select to authenticated
  using (public.has_any_permission(array['proveedores.ver', 'compras.ver', 'egresos.registrar']));
