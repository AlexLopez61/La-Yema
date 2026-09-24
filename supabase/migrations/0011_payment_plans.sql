-- ============================================================================
-- LA YEMA · 0011 · Plan de pagos, pago pendiente y atrasos (22/09/2026)
-- ============================================================================
-- Una venta a crédito lleva un calendario de pagos (`sale_installments`): cada
-- renglón es una fecha y un monto, y juntos suman el total. Lo cobrado cubre
-- los renglones en orden; uno está «completo» cuando lo pagado acumulado lo
-- alcanza, y la venta está VENCIDA en cuanto una fecha pasa sin cubrirse (ya
-- no hasta el final). `sales.due_date` queda como la última fecha del plan.
--
--   · Pago pendiente (`sales.pending_payment`): un solo pago por el total con
--     fecha de hoy que todavía no se registra. No revisa límite ni días de
--     crédito (es un contado que se cobra después), pero sí los atrasos.
--   · Plan en fechas: `schedule` en el payload de register_sale /
--     convert_quote_to_sale. Sin `schedule`, un solo pago a fecha + días de
--     crédito del cliente (lo de siempre).
--   · Reglas al dejar saldo (con `ventas.exceder_credito` se confirman con
--     `allow_over_credit`; sin el permiso se bloquean):
--       customer_overdue       el cliente tiene pagos atrasados;
--       credit_limit_exceeded  el saldo rebasa su límite (no aplica a pago pendiente);
--       credit_terms_exceeded  el plan pasa de sus días de crédito (ídem).
--     La confirmación sigue llegando como `credit_limit_confirm`, con
--     `reasons` en el detalle.
--   · Si el total de la venta cambia, el trigger ajusta el plan desde el
--     último renglón. `reschedule_sale` reprograma fechas y montos.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

alter table public.sales
  add column pending_payment boolean not null default false;

comment on column public.sales.pending_payment is
  'Un solo pago por el total, con fecha de la venta, que todavía no se registra.';

create table public.sale_installments (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales (id) on delete cascade,
  seq         integer not null,
  due_date    date not null,
  amount      public.money_amount not null,
  created_at  timestamptz not null default now(),
  constraint sale_installments_amount_positive check (amount > 0),
  constraint sale_installments_seq_unique unique (sale_id, seq)
);

create index sale_installments_due_idx on public.sale_installments (due_date);

alter table public.sale_installments enable row level security;
create policy sale_installments_select on public.sale_installments
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver']));
-- Escrituras solo por RPC.

-- Ventas a crédito que ya existen: un solo pago en su vencimiento por el total.
insert into public.sale_installments (sale_id, seq, due_date, amount)
select s.id, 1, coalesce(s.due_date, s.date), s.total
from public.sales s
where s.payment_method = 'credito' and s.total > 0;

-- ----------------------------------------------------------------------------
-- 2. Helpers del plan
-- ----------------------------------------------------------------------------

-- Valida un plan [{ due_date, amount }] contra la fecha y el total de la venta
-- y lo devuelve ordenado por fecha. Errores: invalid_schedule,
-- schedule_date_invalid (antes de la venta), schedule_total_mismatch (detail =
-- total esperado).
create or replace function public.normalize_schedule(
  p_schedule jsonb,
  p_sale_date date,
  p_total numeric
)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_row     jsonb;
  v_date    date;
  v_amount  numeric(14, 2);
  v_sum     numeric(14, 2) := 0;
  v_rows    jsonb := '[]'::jsonb;
begin
  if p_schedule is null or jsonb_typeof(p_schedule) <> 'array'
     or jsonb_array_length(p_schedule) = 0 or jsonb_array_length(p_schedule) > 36 then
    raise exception 'invalid_schedule' using errcode = 'P0001';
  end if;

  for v_row in select * from jsonb_array_elements(p_schedule) loop
    begin
      v_date := (v_row ->> 'due_date')::date;
      v_amount := round((v_row ->> 'amount')::numeric, 2);
    exception when others then
      raise exception 'invalid_schedule' using errcode = 'P0001';
    end;
    if v_date is null or v_amount is null or v_amount <= 0 then
      raise exception 'invalid_schedule' using errcode = 'P0001';
    end if;
    if v_date < p_sale_date then
      raise exception 'schedule_date_invalid' using errcode = 'P0001';
    end if;
    v_sum := v_sum + v_amount;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('due_date', v_date, 'amount', v_amount));
  end loop;

  if v_sum <> round(p_total, 2) then
    raise exception 'schedule_total_mismatch' using errcode = 'P0001', detail = round(p_total, 2)::text;
  end if;

  return (
    select jsonb_agg(r order by (r ->> 'due_date')::date, ord)
    from jsonb_array_elements(v_rows) with ordinality as t (r, ord)
  );
end;
$$;

-- Reemplaza el plan de una venta por uno ya normalizado.
create or replace function public.write_installments(p_sale_id uuid, p_schedule jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.sale_installments where sale_id = p_sale_id;
  insert into public.sale_installments (sale_id, seq, due_date, amount)
  select p_sale_id, t.ord, (t.r ->> 'due_date')::date, (t.r ->> 'amount')::numeric
  from jsonb_array_elements(p_schedule) with ordinality as t (r, ord);
end;
$$;

revoke execute on function public.write_installments(uuid, jsonb) from public, anon, authenticated;


-- ----------------------------------------------------------------------------
-- 3. Vistas de cuentas por cobrar
-- ----------------------------------------------------------------------------

-- Mismas columnas que antes (days_late y status ahora por fecha del plan) y al
-- final: pagos del plan, completos, siguiente fecha con lo que falta de ella,
-- monto vencido y si es un pago pendiente.
create or replace view public.receivables
with (security_invoker = true) as
select
  s.id as sale_id,
  s.customer_id,
  s.folio,
  s.date,
  s.total,
  s.paid_amount,
  (s.total - s.paid_amount)::numeric(14, 2) as balance,
  s.due_date,
  case
    when s.total - s.paid_amount > 0 and p.first_late is not null
      then public.business_today() - p.first_late
    else 0
  end as days_late,
  case
    when s.total - s.paid_amount <= 0 then 'pagado'
    when coalesce(p.overdue_amount, 0) > 0 then 'vencido'
    when s.paid_amount > 0 then 'abonado'
    else 'pendiente'
  end as status,
  coalesce(p.installments, 0)::integer as installments_count,
  coalesce(p.done, 0)::integer as installments_done,
  p.next_due_date,
  coalesce(p.next_due_amount, 0)::numeric(14, 2) as next_due_amount,
  coalesce(p.overdue_amount, 0)::numeric(14, 2) as overdue_amount,
  s.pending_payment
from public.sales s
left join lateral (
  select
    count(*) as installments,
    count(*) filter (where i.cum <= s.paid_amount) as done,
    min(i.due_date) filter (where i.cum > s.paid_amount) as next_due_date,
    min(i.cum) filter (where i.cum > s.paid_amount) - s.paid_amount as next_due_amount,
    greatest(
      coalesce(sum(i.amount) filter (where i.due_date < public.business_today()), 0) - s.paid_amount,
      0
    ) as overdue_amount,
    min(i.due_date) filter (
      where i.cum > s.paid_amount and i.due_date < public.business_today()
    ) as first_late
  from (
    select si.due_date, si.amount,
           sum(si.amount) over (order by si.seq) as cum
    from public.sale_installments si
    where si.sale_id = s.id
  ) i
) p on true
where s.status = 'activa' and s.payment_method = 'credito';

-- Vencido = lo que ya debía estar pagado (no el saldo completo de la venta).
create or replace view public.customer_balances
with (security_invoker = true) as
select
  r.customer_id,
  sum(r.balance)::numeric(14, 2) as balance,
  coalesce(sum(r.overdue_amount), 0)::numeric(14, 2) as overdue_balance
from public.receivables r
where r.balance > 0
group by r.customer_id;

-- Pagos atrasados del cliente (sin contar p_except_sale): monto vencido y
-- días del atraso más viejo.
create or replace function public.customer_overdue(p_customer_id uuid, p_except_sale uuid default null)
returns table (amount numeric, days integer)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(r.overdue_amount), 0)::numeric(14, 2), coalesce(max(r.days_late), 0)::integer
  from public.receivables r
  where r.customer_id = p_customer_id
    and r.overdue_amount > 0
    and (p_except_sale is null or r.sale_id <> p_except_sale);
$$;

revoke execute on function public.customer_overdue(uuid, uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Alta de venta con plan, pago pendiente y reglas de crédito
-- ----------------------------------------------------------------------------

create or replace function public.create_sale_internal(p_header jsonb, p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer     public.customers%rowtype;
  v_warehouse    public.warehouses%rowtype;
  v_date         date;
  v_method       public.sale_payment_method;
  v_pay_method   public.money_method;
  v_discount     numeric(14, 2);
  v_initial      numeric(14, 2);
  v_notes        text;
  v_pending      boolean;
  v_schedule     jsonb;
  v_sale         uuid;
  v_folio        text;
  v_line         jsonb;
  v_index        integer := 0;
  v_needs        jsonb := '{}'::jsonb;
  v_subtotal     numeric(14, 2);
  v_total        numeric(14, 2);
  v_paid         numeric(14, 2);
  v_owed         numeric(14, 2);
  v_limit_left   numeric(14, 2);
  v_overdue      numeric(14, 2);
  v_overdue_days integer;
  v_max_due      date;
  v_reasons      text[] := array[]::text[];
  v_status       public.sale_payment_status;
  v_due          date;
  v_category     uuid;
  v_income       uuid;
begin
  begin
    -- El candado del cliente serializa la revisión del límite de crédito.
    select * into v_customer
    from public.customers where id = (p_header ->> 'customer_id')::uuid
    for update;
  exception when others then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end;
  if v_customer.id is null then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;
  if not v_customer.is_active then
    raise exception 'customer_inactive' using errcode = 'P0001';
  end if;

  begin
    select * into v_warehouse from public.warehouses where id = (p_header ->> 'warehouse_id')::uuid;
  exception when others then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end;
  if v_warehouse.id is null or not v_warehouse.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  begin
    v_date := coalesce(nullif(p_header ->> 'date', '')::date, public.business_today());
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_date > public.business_today() then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;

  begin
    v_method := (p_header ->> 'payment_method')::public.sale_payment_method;
  exception when others then
    v_method := null;
  end;
  if v_method is null then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;

  begin
    v_discount := round(coalesce(nullif(p_header ->> 'global_discount', '')::numeric, 0), 2);
    v_initial := round(coalesce(nullif(p_header ->> 'initial_payment', '')::numeric, 0), 2);
  exception when others then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end;
  if v_discount < 0 then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end if;
  v_notes := nullif(trim(coalesce(p_header ->> 'notes', '')), '');
  v_pending := v_method = 'credito' and coalesce((p_header ->> 'pending_payment')::boolean, false);

  insert into public.sales (
    customer_id, date, warehouse_id, zone_id, payment_method, global_discount, quote_id,
    user_id, notes, pending_payment
  ) values (
    v_customer.id, v_date, v_warehouse.id, v_customer.zone_id, v_method, v_discount,
    nullif(p_header ->> 'quote_id', '')::uuid, auth.uid(), v_notes, v_pending
  )
  returning id, folio into v_sale, v_folio;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    insert into public.sale_lines (
      sale_id, product_id, presentation_id, qty, factor, unit_price, price_source,
      line_discount_pct, sort_order
    ) values (
      v_sale,
      (v_line ->> 'product_id')::uuid,
      (v_line ->> 'presentation_id')::uuid,
      (v_line ->> 'qty')::numeric,
      (v_line ->> 'factor')::numeric,
      (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'price_source')::public.price_source,
      coalesce((v_line ->> 'line_discount_pct')::numeric, 0),
      v_index
    );
    v_needs := v_needs || jsonb_build_object(
      v_line ->> 'product_id',
      coalesce((v_needs ->> (v_line ->> 'product_id'))::numeric, 0)
        + round((v_line ->> 'qty')::numeric * (v_line ->> 'factor')::numeric, 3)
    );
    v_index := v_index + 1;
  end loop;

  select coalesce(sum(subtotal), 0) into v_subtotal from public.sale_lines where sale_id = v_sale;
  if v_discount > v_subtotal then
    raise exception 'discount_exceeds_subtotal' using errcode = 'P0001';
  end if;
  v_total := v_subtotal - v_discount;
  if v_total <= 0 then
    raise exception 'invalid_total' using errcode = 'P0001';
  end if;

  -- Pago al momento: contado = total; crédito = pago inicial opcional (el
  -- pago pendiente no lleva) y plan de pagos por el total.
  if v_method = 'credito' then
    if v_pending and v_initial <> 0 then
      raise exception 'invalid_initial_payment' using errcode = 'P0001';
    end if;
    if v_initial < 0 or v_initial > v_total then
      raise exception 'invalid_initial_payment' using errcode = 'P0001';
    end if;
    v_paid := v_initial;
    if v_paid > 0 then
      begin
        v_pay_method := (p_header ->> 'initial_payment_method')::public.money_method;
      exception when others then
        v_pay_method := null;
      end;
      if v_pay_method is null then
        raise exception 'invalid_initial_method' using errcode = 'P0001';
      end if;
    end if;

    if v_pending then
      v_schedule := jsonb_build_array(jsonb_build_object('due_date', v_date, 'amount', v_total));
    elsif p_header ? 'schedule' and jsonb_typeof(p_header -> 'schedule') = 'array' then
      v_schedule := public.normalize_schedule(p_header -> 'schedule', v_date, v_total);
    else
      v_schedule := jsonb_build_array(
        jsonb_build_object('due_date', v_date + v_customer.credit_days, 'amount', v_total)
      );
    end if;
    select max((r ->> 'due_date')::date) into v_max_due from jsonb_array_elements(v_schedule) r;
    v_due := v_max_due;
  else
    v_paid := v_total;
    v_pay_method := v_method::text::public.money_method;
    v_due := null;
  end if;

  -- Reglas al dejar saldo: atrasos, límite y días de crédito. Sin
  -- `ventas.exceder_credito` bloquean; con el permiso piden confirmar.
  v_owed := v_total - v_paid;
  if v_owed > 0 then
    select o.amount, o.days into v_overdue, v_overdue_days
    from public.customer_overdue(v_customer.id, v_sale) o;
    if v_overdue > 0 then
      v_reasons := array_append(v_reasons, 'overdue');
    end if;

    if not v_pending then
      select v_customer.credit_limit - coalesce(sum(s.total - s.paid_amount), 0)
      into v_limit_left
      from public.sales s
      where s.customer_id = v_customer.id and s.status = 'activa' and s.id <> v_sale;
      if v_owed > v_limit_left then
        v_reasons := array_append(v_reasons, 'limit');
      end if;
      if v_max_due > v_date + v_customer.credit_days then
        v_reasons := array_append(v_reasons, 'terms');
      end if;
    end if;

    if cardinality(v_reasons) > 0 then
      if not public.has_permission('ventas.exceder_credito') then
        if 'overdue' = any (v_reasons) then
          raise exception 'customer_overdue' using errcode = 'P0001',
            detail = jsonb_build_object('overdue', v_overdue, 'days', v_overdue_days)::text;
        elsif 'limit' = any (v_reasons) then
          raise exception 'credit_limit_exceeded' using errcode = 'P0001',
            detail = jsonb_build_object(
              'limit', v_customer.credit_limit, 'available', greatest(v_limit_left, 0), 'owed', v_owed
            )::text;
        else
          raise exception 'credit_terms_exceeded' using errcode = 'P0001',
            detail = jsonb_build_object(
              'credit_days', v_customer.credit_days, 'days', v_max_due - v_date
            )::text;
        end if;
      elsif not coalesce((p_header ->> 'allow_over_credit')::boolean, false) then
        raise exception 'credit_limit_confirm' using errcode = 'P0001',
          detail = jsonb_build_object(
            'reasons', to_jsonb(v_reasons),
            'limit', v_customer.credit_limit, 'available', greatest(coalesce(v_limit_left, 0), 0),
            'owed', v_owed, 'overdue', coalesce(v_overdue, 0), 'overdue_days', coalesce(v_overdue_days, 0),
            'credit_days', v_customer.credit_days, 'days', coalesce(v_max_due - v_date, 0)
          )::text;
      end if;
    end if;
  end if;

  perform public.assert_stock_for(v_warehouse.id, v_needs);

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id
  )
  select
    v_warehouse.id, sl.product_id, -round(sl.qty * sl.factor, 3), 'venta', v_folio, 'sale',
    v_sale, auth.uid()
  from public.sale_lines sl
  where sl.sale_id = v_sale
  order by sl.sort_order;

  if v_paid > 0 then
    select id into v_category from public.income_categories where code = 'venta';
    if v_category is null then
      raise exception 'income_category_missing' using errcode = 'P0001';
    end if;
    insert into public.incomes (
      date, concept, category_id, amount, method, reference, ref_type, ref_id, user_id
    ) values (
      v_date, 'Venta ' || v_folio || ' · ' || v_customer.name, v_category, v_paid, v_pay_method,
      v_folio, 'sale', v_sale, auth.uid()
    )
    returning id into v_income;
    insert into public.payments (sale_id, kind, date, amount, method, income_id, user_id)
    values (v_sale, 'venta', v_date, v_paid, v_pay_method, v_income, auth.uid());
  end if;

  v_status := case
    when v_paid >= v_total then 'pagado'
    when v_paid > 0 then 'parcial'
    else 'pendiente'
  end;
  update public.sales
  set subtotal = v_subtotal, total = v_total, paid_amount = v_paid, payment_status = v_status,
      due_date = v_due
  where id = v_sale;

  if v_method = 'credito' then
    perform public.write_installments(v_sale, v_schedule);
  end if;

  return jsonb_build_object(
    'sale_id', v_sale, 'folio', v_folio, 'customer', v_customer.name,
    'warehouse', v_warehouse.name, 'total', v_total, 'paid_amount', v_paid,
    'balance', v_total - v_paid, 'payment_status', v_status, 'lines', v_index,
    'installments', coalesce(jsonb_array_length(v_schedule), 0), 'pending_payment', v_pending
  );
end;
$$;

revoke execute on function public.create_sale_internal(jsonb, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. El plan sigue al total
-- ----------------------------------------------------------------------------

-- Si el total de una venta a crédito cambia (update_sale), la diferencia se
-- ajusta desde el último pago del plan: sube el último o, al bajar, se
-- descuenta del último hacia atrás y se quitan los que llegan a cero.
create or replace function public.sync_installments_to_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_diff  numeric(14, 2);
  v_row   public.sale_installments%rowtype;
begin
  if new.payment_method <> 'credito' or new.total = old.total then
    return new;
  end if;

  select new.total - coalesce(sum(amount), 0) into v_diff
  from public.sale_installments where sale_id = new.id;

  if v_diff > 0 then
    select * into v_row from public.sale_installments
    where sale_id = new.id order by seq desc limit 1;
    if found then
      update public.sale_installments set amount = amount + v_diff where id = v_row.id;
    else
      insert into public.sale_installments (sale_id, seq, due_date, amount)
      values (new.id, 1, coalesce(new.due_date, new.date), v_diff);
    end if;
  elsif v_diff < 0 then
    for v_row in
      select * from public.sale_installments where sale_id = new.id order by seq desc
    loop
      exit when v_diff >= 0;
      if v_row.amount <= -v_diff then
        v_diff := v_diff + v_row.amount;
        delete from public.sale_installments where id = v_row.id;
      else
        update public.sale_installments set amount = amount + v_diff where id = v_row.id;
        v_diff := 0;
      end if;
    end loop;
  end if;

  new.due_date := (select max(due_date) from public.sale_installments where sale_id = new.id);
  return new;
end;
$$;

create trigger sales_sync_installments
  before update of total on public.sales
  for each row execute function public.sync_installments_to_total();

-- ----------------------------------------------------------------------------
-- 6. Reprogramar
-- ----------------------------------------------------------------------------

-- Reemplaza el plan de una venta a crédito activa con saldo. Suma = total;
-- fechas desde la venta; pasar de los días de crédito del cliente exige
-- `ventas.exceder_credito`. Un pago pendiente reprogramado deja de serlo.
-- Devuelve { sale_id, folio, installments, due_date }.
create or replace function public.reschedule_sale(
  p_sale_id uuid,
  p_schedule jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_customer  public.customers%rowtype;
  v_schedule  jsonb;
  v_max_due   date;
  v_reason    text := trim(coalesce(p_reason, ''));
begin
  perform public.assert_permission('ventas.modificar');

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if v_sale.payment_method <> 'credito' then
    raise exception 'sale_not_credit' using errcode = 'P0001';
  end if;
  if v_sale.total - v_sale.paid_amount <= 0 then
    raise exception 'sale_already_paid' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'reschedule_reason_required' using errcode = 'P0001';
  end if;

  v_schedule := public.normalize_schedule(p_schedule, v_sale.date, v_sale.total);
  select max((r ->> 'due_date')::date) into v_max_due from jsonb_array_elements(v_schedule) r;

  select * into v_customer from public.customers where id = v_sale.customer_id;
  if v_max_due > v_sale.date + v_customer.credit_days
     and not public.has_permission('ventas.exceder_credito') then
    raise exception 'credit_terms_exceeded' using errcode = 'P0001',
      detail = jsonb_build_object(
        'credit_days', v_customer.credit_days, 'days', v_max_due - v_sale.date
      )::text;
  end if;

  perform public.write_installments(v_sale.id, v_schedule);
  update public.sales
  set due_date = v_max_due, pending_payment = false
  where id = v_sale.id;

  perform public.log_activity(
    'cobranza.reprogramada', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'name', v_customer.name, 'reason', v_reason,
      'installments', jsonb_array_length(v_schedule), 'due_date', v_max_due,
      'previous_due_date', v_sale.due_date
    )
  );
  return jsonb_build_object(
    'sale_id', v_sale.id, 'folio', v_sale.folio,
    'installments', jsonb_array_length(v_schedule), 'due_date', v_max_due
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Reportes: lo vencido es lo que ya debía estar pagado
-- ----------------------------------------------------------------------------

create or replace function public.report_receivables()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver_finanzas');

  return (
    with pend as (
      select r.*,
        case
          when r.days_late <= 0 then 'current'
          when r.days_late <= 7 then 'd1_7'
          when r.days_late <= 30 then 'd8_30'
          else 'd31_plus'
        end as bucket
      from public.receivables r
      where r.balance > 0
    )
    select jsonb_build_object(
      'total', coalesce((select sum(balance) from pend), 0),
      'overdue', coalesce((select sum(overdue_amount) from pend), 0),
      'customers', (select count(distinct customer_id) from pend),
      'buckets', (
        select jsonb_agg(jsonb_build_object(
          'key', k.key,
          'total', coalesce((select sum(balance) from pend o where o.bucket = k.key), 0),
          'count', (select count(*) from pend o where o.bucket = k.key)
        ) order by k.ord)
        from (values ('current', 1), ('d1_7', 2), ('d8_30', 3), ('d31_plus', 4)) as k (key, ord)
      ),
      'by_customer', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.balance desc), '[]'::jsonb)
        from (
          select c.id as customer_id, c.name, c.phone,
                 sum(o.balance) as balance,
                 coalesce(sum(o.overdue_amount), 0) as overdue,
                 count(*) as sales,
                 max(o.days_late) as max_days_late
          from pend o
          join public.customers c on c.id = o.customer_id
          group by c.id, c.name, c.phone
        ) t
      )
    )
  );
end;
$$;

-- Igual que en la 0010; «receivable_overdue» suma solo lo vencido.
create or replace function public.dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today      date := public.business_today();
  v_month      date := date_trunc('month', public.business_today())::date;
  v_sales      jsonb;
  v_finance    jsonb;
  v_inventory  jsonb;
  v_cash       jsonb;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  if public.has_any_permission(array['reportes.ver', 'ventas.ver']) then
    select jsonb_build_object(
      'today_total', coalesce(sum(s.total) filter (where s.date = v_today), 0),
      'today_count', count(*) filter (where s.date = v_today),
      'month_total', coalesce(sum(s.total), 0),
      'month_count', count(*)
    )
    into v_sales
    from public.sales s
    where s.status = 'activa' and s.date between v_month and v_today;

    v_sales := v_sales || jsonb_build_object(
      'latest', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
        from (
          select s.id, s.folio, c.name as customer, s.total, s.payment_method, s.status,
                 s.payment_status, s.date, s.created_at
          from public.sales s
          join public.customers c on c.id = s.customer_id
          order by s.created_at desc
          limit 6
        ) t
      )
    );
  end if;

  if public.has_permission('reportes.ver_finanzas') then
    v_finance := jsonb_build_object(
      'income_today', (
        select coalesce(sum(amount), 0) from public.incomes
        where voided_at is null and date = v_today),
      'income_month', (
        select coalesce(sum(amount), 0) from public.incomes
        where voided_at is null and date between v_month and v_today),
      'expense_today', (
        select coalesce(sum(amount), 0) from public.expenses
        where voided_at is null and date = v_today),
      'expense_month', (
        select coalesce(sum(amount), 0) from public.expenses
        where voided_at is null and date between v_month and v_today),
      'receivable_total', (
        select coalesce(sum(balance), 0) from public.receivables where balance > 0),
      'receivable_overdue', (
        select coalesce(sum(overdue_amount), 0) from public.receivables where balance > 0),
      'overdue_sales', (
        select count(*) from public.receivables where balance > 0 and days_late > 0),
      'customers_with_debt', (
        select count(distinct customer_id) from public.receivables where balance > 0)
    );
  end if;

  if public.has_permission('inventario.ver') then
    v_inventory := jsonb_build_object(
      'units', (
        select coalesce(jsonb_agg(to_jsonb(u) order by u.qty desc), '[]'::jsonb)
        from (
          select p.base_unit as unit, sum(t.qty) as qty, count(*) as products
          from public.stock_totals t
          join public.products p on p.id = t.product_id
          where p.is_active and t.qty > 0
          group by p.base_unit
        ) u
      ),
      'low', (
        select coalesce(jsonb_agg(to_jsonb(l) order by l.name), '[]'::jsonb)
        from (
          select p.id, p.name, p.base_unit as unit, t.qty, p.min_stock
          from public.stock_totals t
          join public.products p on p.id = t.product_id
          where p.is_active and t.is_low
        ) l
      )
    );
  end if;

  if public.has_permission('caja.ver') then
    v_cash := jsonb_build_object(
      'closed_today', exists (select 1 from public.cash_closings where date = v_today),
      'last_date', (select max(date) from public.cash_closings)
    );
  end if;

  return jsonb_build_object(
    'today', v_today, 'sales', v_sales, 'finance', v_finance, 'inventory', v_inventory,
    'cash', v_cash
  );
end;
$$;
