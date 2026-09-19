-- ============================================================================
-- 0008 · Ventas y cuentas por cobrar (Fase 5)
--
--   sales + sale_lines   — venta a un cliente desde un almacén (el vehículo
--                          que entrega). Copia la zona del cliente y congela
--                          el factor de cada presentación. Folio VTA-.
--   payments             — pagos de una venta: `venta` (al registrarla) o
--                          `abono` (cobranza posterior).
--   incomes              — ingresos. Aquí solo los automáticos (venta y
--                          abono); el alta manual llega con Caja (fase 6).
--   receivables          — vista de cuentas por cobrar por venta a crédito.
--   customer_balances    — vista de saldo y saldo vencido por cliente.
--
-- RPCs SECURITY DEFINER: register_sale, update_sale, register_payment,
-- cancel_sale y convert_quote_to_sale (completa la firma de la fase 4).
-- La app nunca inserta ventas, pagos, ingresos ni movimientos directamente.
-- ============================================================================

create type public.sale_payment_status as enum ('pagado', 'parcial', 'pendiente');
create type public.sale_status as enum ('activa', 'cancelada');
create type public.payment_kind as enum ('venta', 'abono');

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------

create table public.incomes (
  id           uuid primary key default gen_random_uuid(),
  date         date not null default public.business_today(),
  concept      text not null,
  category_id  uuid not null references public.income_categories (id) on delete restrict,
  amount       public.money_amount not null,
  method       public.money_method not null,
  reference    text,
  ref_type     text,
  ref_id       uuid,
  notes        text,
  user_id      uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint incomes_concept_length check (char_length(trim(concept)) >= 2),
  constraint incomes_amount_positive check (amount > 0)
);

create index incomes_date_idx on public.incomes (date desc);
create index incomes_category_idx on public.incomes (category_id);
create index incomes_created_at_idx on public.incomes (created_at desc);
create index incomes_ref_idx on public.incomes (ref_type, ref_id);

create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  folio           text not null unique,
  customer_id     uuid not null references public.customers (id) on delete restrict,
  date            date not null default public.business_today(),
  warehouse_id    uuid not null references public.warehouses (id) on delete restrict,
  -- Zona del cliente en el momento de la venta.
  zone_id         uuid references public.zones (id) on delete set null,
  payment_method  public.sale_payment_method not null,
  payment_status  public.sale_payment_status not null default 'pendiente',
  status          public.sale_status not null default 'activa',
  global_discount public.money_amount not null default 0,
  subtotal        public.money_amount not null default 0,
  total           public.money_amount not null default 0,
  paid_amount     public.money_amount not null default 0,
  -- Solo ventas a crédito: fecha + días de crédito del cliente.
  due_date        date,
  quote_id        uuid references public.quotes (id) on delete set null,
  user_id         uuid references public.profiles (id) on delete set null,
  notes           text,
  cancelled_at    timestamptz,
  cancelled_by    uuid references public.profiles (id) on delete set null,
  cancel_reason   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint sales_amounts_nonneg check (global_discount >= 0 and subtotal >= 0 and total >= 0),
  constraint sales_paid_range check (paid_amount >= 0 and paid_amount <= total)
);

create index sales_date_idx on public.sales (date desc, created_at desc);
create index sales_customer_idx on public.sales (customer_id, date desc);
create index sales_receivable_idx on public.sales (customer_id)
  where status = 'activa' and payment_method = 'credito';
create index sales_warehouse_idx on public.sales (warehouse_id);

create trigger sales_assign_folio
  before insert on public.sales
  for each row execute function public.assign_folio('VTA-');
create trigger sales_set_updated_at
  before update on public.sales
  for each row execute function public.set_updated_at();

create table public.sale_lines (
  id                 uuid primary key default gen_random_uuid(),
  sale_id            uuid not null references public.sales (id) on delete cascade,
  product_id         uuid not null references public.products (id) on delete restrict,
  presentation_id    uuid not null references public.product_presentations (id) on delete restrict,
  qty                numeric(14, 3) not null,
  -- Factor de la presentación al vender: salieron qty × factor del almacén.
  factor             numeric(14, 3) not null,
  unit_price         public.money_amount not null,
  price_source       public.price_source not null,
  line_discount_pct  numeric(5, 2) not null default 0,
  subtotal           numeric(14, 2) generated always as (
                       round(qty * unit_price * (1 - line_discount_pct / 100), 2)
                     ) stored,
  sort_order         integer not null default 0,
  constraint sale_lines_qty_positive check (qty > 0),
  constraint sale_lines_factor_positive check (factor > 0),
  constraint sale_lines_price_nonneg check (unit_price >= 0),
  constraint sale_lines_discount_range check (line_discount_pct >= 0 and line_discount_pct <= 100)
);

create index sale_lines_sale_idx on public.sale_lines (sale_id, sort_order);
create index sale_lines_presentation_idx on public.sale_lines (presentation_id);

create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales (id) on delete restrict,
  kind        public.payment_kind not null,
  date        date not null default public.business_today(),
  amount      public.money_amount not null,
  method      public.money_method not null,
  income_id   uuid references public.incomes (id) on delete set null,
  user_id     uuid references public.profiles (id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now(),
  constraint payments_amount_positive check (amount > 0)
);

create index payments_sale_idx on public.payments (sale_id, created_at);
create index payments_date_idx on public.payments (date desc);

alter table public.quotes
  add constraint quotes_sale_fk foreign key (sale_id) references public.sales (id) on delete set null;

-- ----------------------------------------------------------------------------
-- 2. Vistas de cuentas por cobrar (security_invoker)
-- ----------------------------------------------------------------------------

create view public.receivables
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
    when s.total - s.paid_amount > 0 and s.due_date is not null and s.due_date < public.business_today()
      then public.business_today() - s.due_date
    else 0
  end as days_late,
  case
    when s.total - s.paid_amount <= 0 then 'pagado'
    when s.due_date is not null and s.due_date < public.business_today() then 'vencido'
    when s.paid_amount > 0 then 'abonado'
    else 'pendiente'
  end as status
from public.sales s
where s.status = 'activa' and s.payment_method = 'credito';

create view public.customer_balances
with (security_invoker = true) as
select
  r.customer_id,
  sum(r.balance)::numeric(14, 2) as balance,
  coalesce(sum(r.balance) filter (where r.status = 'vencido'), 0)::numeric(14, 2) as overdue_balance
from public.receivables r
where r.balance > 0
group by r.customer_id;

-- ----------------------------------------------------------------------------
-- 3. Helpers internos
-- ----------------------------------------------------------------------------

-- Valida y pone precio a las líneas de una venta:
--   p_lines     [{ presentation_id, qty, unit_price?, line_discount_pct? }]
--   p_old_lines { presentation_id: { unit_price, price_source } } de la venta
--               que se edita: un precio que no cambia se conserva tal cual.
-- El precio sale de resolve_price; uno distinto solo se respeta con
-- `ventas.cambiar_precio` (queda «manual»).
-- Devuelve [{ product_id, product_name, presentation_id, qty, factor,
--             unit_price, price_source, line_discount_pct }].
create or replace function public.price_document_lines(
  p_customer_id uuid,
  p_lines jsonb,
  p_old_lines jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line       jsonb;
  v_result     jsonb := '[]'::jsonb;
  v_pres       public.product_presentations%rowtype;
  v_product    public.products%rowtype;
  v_qty        numeric;
  v_pct        numeric;
  v_given      numeric;
  v_price      numeric;
  v_source     public.price_source;
  v_old        jsonb;
  v_can_price  boolean := public.has_permission('ventas.cambiar_precio');
  v_seen       uuid[] := '{}';
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_line ->> 'presentation_id')::uuid;
    exception when others then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end;
    if v_pres.id is null or not v_pres.is_active then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_pres.id = any (v_seen) then
      raise exception 'duplicate_line' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_seen := v_seen || v_pres.id;

    select * into v_product from public.products where id = v_pres.product_id;
    if not v_product.is_active then
      raise exception 'product_inactive' using errcode = 'P0001', detail = v_product.name;
    end if;

    begin
      v_qty := round((v_line ->> 'qty')::numeric, 3);
      v_pct := round(coalesce(nullif(v_line ->> 'line_discount_pct', '')::numeric, 0), 2);
      v_given := round(nullif(v_line ->> 'unit_price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_pct < 0 or v_pct > 100 then
      raise exception 'invalid_discount' using errcode = 'P0001';
    end if;

    select r.price, r.source into v_price, v_source
    from public.resolve_price(p_customer_id, v_pres.id, v_qty) r;

    if v_given is not null and v_given <> v_price then
      if v_given < 0 then
        raise exception 'invalid_price' using errcode = 'P0001';
      end if;
      v_old := coalesce(p_old_lines, '{}'::jsonb) -> v_pres.id::text;
      if v_old is not null and (v_old ->> 'unit_price')::numeric = v_given then
        v_price := v_given;
        v_source := (v_old ->> 'price_source')::public.price_source;
      elsif v_can_price then
        v_price := v_given;
        v_source := 'manual';
      end if;
    end if;

    v_result := v_result || jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'base_unit', v_product.base_unit,
      'presentation_id', v_pres.id,
      'qty', v_qty,
      'factor', v_pres.factor,
      'unit_price', v_price,
      'price_source', v_source,
      'line_discount_pct', v_pct
    );
  end loop;
  return v_result;
end;
$$;

revoke execute on function public.price_document_lines(uuid, jsonb, jsonb) from public, anon, authenticated;

-- Verifica que el almacén alcance para las salidas por producto (una venta
-- puede llevar varias presentaciones del mismo producto). p_needs:
-- { product_id: qty_base }. Toma los candados en orden de producto.
create or replace function public.assert_stock_for(p_warehouse_id uuid, p_needs jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key        text;
  v_need       numeric;
  v_available  numeric;
  v_product    public.products%rowtype;
begin
  for v_key in select k from jsonb_object_keys(p_needs) as k order by k loop
    v_need := (p_needs ->> v_key)::numeric;
    if v_need <= 0 then
      continue;
    end if;
    v_available := public.lock_stock(p_warehouse_id, v_key::uuid);
    if v_available < v_need then
      select * into v_product from public.products where id = v_key::uuid;
      raise exception 'insufficient_stock' using errcode = 'P0001',
        detail = jsonb_build_object(
          'product', v_product.name,
          'unit', v_product.base_unit,
          'available', trim_scale(v_available),
          'needed', trim_scale(v_need)
        )::text;
    end if;
  end loop;
end;
$$;

revoke execute on function public.assert_stock_for(uuid, jsonb) from public, anon, authenticated;

-- Crea la venta con líneas YA valoradas (de price_document_lines o de una
-- cotización). p_header: { customer_id, warehouse_id, date?, payment_method,
-- initial_payment?, initial_payment_method?, global_discount?, notes?,
-- quote_id?, allow_over_credit? }. Quien llama ya validó el permiso.
-- Devuelve { sale_id, folio, total, paid_amount, balance, payment_status }.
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

  insert into public.sales (
    customer_id, date, warehouse_id, zone_id, payment_method, global_discount, quote_id,
    user_id, notes
  ) values (
    v_customer.id, v_date, v_warehouse.id, v_customer.zone_id, v_method, v_discount,
    nullif(p_header ->> 'quote_id', '')::uuid, auth.uid(), v_notes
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

  -- Pago al momento: contado = total; crédito = pago inicial opcional.
  if v_method = 'credito' then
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
    v_due := v_date + v_customer.credit_days;
  else
    v_paid := v_total;
    v_pay_method := v_method::text::public.money_method;
    v_due := null;
  end if;

  -- Límite de crédito: avisa; solo continúa quien tiene el permiso y confirma.
  v_owed := v_total - v_paid;
  if v_owed > 0 then
    select v_customer.credit_limit - coalesce(sum(s.total - s.paid_amount), 0)
    into v_limit_left
    from public.sales s
    where s.customer_id = v_customer.id and s.status = 'activa' and s.id <> v_sale;
    if v_owed > v_limit_left then
      if not public.has_permission('ventas.exceder_credito') then
        raise exception 'credit_limit_exceeded' using errcode = 'P0001',
          detail = jsonb_build_object(
            'limit', v_customer.credit_limit, 'available', greatest(v_limit_left, 0), 'owed', v_owed
          )::text;
      elsif not coalesce((p_header ->> 'allow_over_credit')::boolean, false) then
        raise exception 'credit_limit_confirm' using errcode = 'P0001',
          detail = jsonb_build_object(
            'limit', v_customer.credit_limit, 'available', greatest(v_limit_left, 0), 'owed', v_owed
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

  return jsonb_build_object(
    'sale_id', v_sale, 'folio', v_folio, 'customer', v_customer.name,
    'warehouse', v_warehouse.name, 'total', v_total, 'paid_amount', v_paid,
    'balance', v_total - v_paid, 'payment_status', v_status, 'lines', v_index
  );
end;
$$;

revoke execute on function public.create_sale_internal(jsonb, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. RPCs
-- ----------------------------------------------------------------------------

-- payload: cabecera de create_sale_internal + lines [{ presentation_id, qty,
-- unit_price?, line_discount_pct? }].
create or replace function public.register_sale(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer  uuid;
  v_lines     jsonb;
  v_result    jsonb;
begin
  perform public.assert_permission('ventas.crear');
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  begin
    v_customer := (payload ->> 'customer_id')::uuid;
  exception when others then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end;

  v_lines := public.price_document_lines(v_customer, payload -> 'lines');
  v_result := public.create_sale_internal(payload - 'lines' - 'quote_id', v_lines);

  perform public.log_activity(
    'venta.registrada', 'sale', v_result ->> 'sale_id',
    jsonb_build_object(
      'folio', v_result ->> 'folio', 'name', v_result ->> 'customer',
      'warehouse', v_result ->> 'warehouse', 'total', v_result -> 'total',
      'balance', v_result -> 'balance', 'payment_method', payload ->> 'payment_method'
    )
  );
  return v_result;
end;
$$;

-- Convierte una cotización vigente en venta respetando SUS precios (son el
-- compromiso con el cliente). p_payment: { payment_method, initial_payment?,
-- initial_payment_method?, notes?, allow_over_credit? }.
drop function public.convert_quote_to_sale(uuid, uuid, jsonb);
create function public.convert_quote_to_sale(
  p_quote_id uuid,
  p_warehouse_id uuid,
  p_payment jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote   public.quotes%rowtype;
  v_lines   jsonb;
  v_result  jsonb;
begin
  perform public.assert_permission('cotizaciones.convertir');

  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.status = 'convertida' then
    raise exception 'quote_converted' using errcode = 'P0001';
  end if;
  if v_quote.valid_until < public.business_today() then
    raise exception 'quote_expired' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object(
    'product_id', ql.product_id,
    'presentation_id', ql.presentation_id,
    'qty', ql.qty,
    'factor', pp.factor,
    'unit_price', ql.unit_price,
    'price_source', ql.price_source,
    'line_discount_pct', ql.line_discount_pct
  ) order by ql.sort_order)
  into v_lines
  from public.quote_lines ql
  join public.product_presentations pp on pp.id = ql.presentation_id
  where ql.quote_id = p_quote_id;
  if v_lines is null then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  v_result := public.create_sale_internal(
    coalesce(p_payment, '{}'::jsonb) - 'date' || jsonb_build_object(
      'customer_id', v_quote.customer_id,
      'warehouse_id', p_warehouse_id,
      'global_discount', v_quote.global_discount,
      'quote_id', v_quote.id,
      'notes', coalesce(nullif(trim(coalesce(p_payment ->> 'notes', '')), ''), v_quote.notes)
    ),
    v_lines
  );

  update public.quotes
  set status = 'convertida', sale_id = (v_result ->> 'sale_id')::uuid
  where id = p_quote_id;

  perform public.log_activity(
    'cotizacion.convertida', 'quote', p_quote_id::text,
    jsonb_build_object(
      'folio', v_quote.folio, 'name', v_result ->> 'customer',
      'sale_folio', v_result ->> 'folio', 'total', v_result -> 'total'
    )
  );
  return v_result;
end;
$$;

-- Modifica líneas, descuento global y notas de una venta activa y ajusta el
-- inventario por la diferencia. El total no puede quedar por debajo de lo
-- cobrado; una venta de contado conserva su total (ya se cobró completo).
-- payload: { id, global_discount?, notes?, lines: [...] }.
create or replace function public.update_sale(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale       public.sales%rowtype;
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
  v_status     public.sale_payment_status;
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
  if v_total < v_sale.paid_amount then
    raise exception 'total_below_paid' using errcode = 'P0001', detail = v_sale.paid_amount::text;
  end if;
  if v_sale.payment_method <> 'credito' and v_total <> v_sale.paid_amount then
    raise exception 'paid_sale_total_locked' using errcode = 'P0001', detail = v_sale.paid_amount::text;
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

  v_status := case
    when v_sale.paid_amount >= v_total then 'pagado'
    when v_sale.paid_amount > 0 then 'parcial'
    else 'pendiente'
  end;
  update public.sales
  set global_discount = v_discount,
      subtotal = v_subtotal,
      total = v_total,
      payment_status = v_status,
      notes = nullif(trim(coalesce(payload ->> 'notes', '')), '')
  where id = v_sale.id;

  perform public.log_activity(
    'venta.modificada', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'total', v_total, 'previous_total', v_sale.total, 'lines', v_index
    )
  );
  return jsonb_build_object(
    'sale_id', v_sale.id, 'folio', v_sale.folio, 'total', v_total,
    'balance', v_total - v_sale.paid_amount, 'payment_status', v_status
  );
end;
$$;

-- Abono a una venta a crédito. No admite pagar de más. Crea el ingreso.
-- Devuelve { payment_id, balance, payment_status }.
create or replace function public.register_payment(
  p_sale_id uuid,
  p_amount numeric,
  p_method public.money_method,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_customer  text;
  v_amount    numeric(14, 2);
  v_balance   numeric(14, 2);
  v_category  uuid;
  v_income    uuid;
  v_payment   uuid;
  v_status    public.sale_payment_status;
begin
  perform public.assert_permission('cobranza.registrar_abono');

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if p_method is null then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;

  v_amount := round(p_amount, 2);
  v_balance := v_sale.total - v_sale.paid_amount;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if v_balance <= 0 then
    raise exception 'sale_already_paid' using errcode = 'P0001';
  end if;
  if v_amount > v_balance then
    raise exception 'payment_exceeds_balance' using errcode = 'P0001', detail = v_balance::text;
  end if;

  select name into v_customer from public.customers where id = v_sale.customer_id;
  select id into v_category from public.income_categories where code = 'abono';
  if v_category is null then
    raise exception 'income_category_missing' using errcode = 'P0001';
  end if;

  insert into public.incomes (
    concept, category_id, amount, method, reference, ref_type, ref_id, notes, user_id
  ) values (
    'Abono ' || v_sale.folio || ' · ' || v_customer, v_category, v_amount, p_method,
    v_sale.folio, 'sale', v_sale.id, nullif(trim(coalesce(p_notes, '')), ''), auth.uid()
  )
  returning id into v_income;

  insert into public.payments (sale_id, kind, amount, method, income_id, user_id, notes)
  values (
    v_sale.id, 'abono', v_amount, p_method, v_income, auth.uid(),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_payment;

  v_balance := v_balance - v_amount;
  v_status := case when v_balance <= 0 then 'pagado' else 'parcial' end;
  update public.sales
  set paid_amount = paid_amount + v_amount, payment_status = v_status
  where id = v_sale.id;

  perform public.log_activity(
    'cobranza.abono', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'name', v_customer, 'amount', v_amount, 'balance', v_balance,
      'method', p_method
    )
  );
  return jsonb_build_object('payment_id', v_payment, 'balance', v_balance, 'payment_status', v_status);
end;
$$;

-- Cancela una venta SIN pagos: regresa el inventario al almacén y, si venía
-- de una cotización, la deja otra vez como enviada.
create or replace function public.cancel_sale(p_sale_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_customer  text;
begin
  perform public.assert_permission('ventas.cancelar');

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if v_sale.paid_amount > 0 then
    raise exception 'sale_has_payments' using errcode = 'P0001', detail = v_sale.paid_amount::text;
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'cancel_reason_required' using errcode = 'P0001';
  end if;

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id, notes
  )
  select
    v_sale.warehouse_id, sl.product_id, sum(round(sl.qty * sl.factor, 3)), 'cancelacion',
    v_sale.folio, 'sale', v_sale.id, auth.uid(), trim(p_reason)
  from public.sale_lines sl
  where sl.sale_id = v_sale.id
  group by sl.product_id;

  update public.sales
  set status = 'cancelada', cancelled_at = now(), cancelled_by = auth.uid(),
      cancel_reason = trim(p_reason)
  where id = v_sale.id;

  update public.quotes set status = 'enviada', sale_id = null where sale_id = v_sale.id;

  select name into v_customer from public.customers where id = v_sale.customer_id;
  perform public.log_activity(
    'venta.cancelada', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'name', v_customer, 'total', v_sale.total, 'reason', trim(p_reason)
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. RLS
-- ----------------------------------------------------------------------------

alter table public.incomes    enable row level security;
alter table public.sales      enable row level security;
alter table public.sale_lines enable row level security;
alter table public.payments   enable row level security;

create policy incomes_select on public.incomes
  for select to authenticated using (public.has_permission('ingresos.ver'));

-- Ventas y pagos los lee quien vende, quien ve ventas y quien cobra (la
-- pantalla de nueva venta necesita el saldo del cliente).
create policy sales_select on public.sales
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver']));
create policy sale_lines_select on public.sale_lines
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver']));
create policy payments_select on public.payments
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver']));
-- Escrituras solo por RPC.

-- Quien vende o cobra necesita leer clientes, productos y presentaciones.
drop policy customers_select on public.customers;
create policy customers_select on public.customers
  for select to authenticated
  using (public.has_any_permission(array[
    'clientes.ver', 'cotizaciones.ver', 'ventas.ver', 'ventas.crear', 'cobranza.ver'
  ]));

drop policy products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (public.has_any_permission(array[
    'productos.ver', 'inventario.ver', 'compras.ver', 'cotizaciones.ver', 'precios.ver',
    'ventas.ver', 'ventas.crear', 'cobranza.ver'
  ]));

drop policy product_presentations_select on public.product_presentations;
create policy product_presentations_select on public.product_presentations
  for select to authenticated
  using (public.has_any_permission(array[
    'productos.ver', 'inventario.ver', 'compras.ver', 'cotizaciones.ver', 'precios.ver',
    'ventas.ver', 'ventas.crear', 'cobranza.ver'
  ]));
