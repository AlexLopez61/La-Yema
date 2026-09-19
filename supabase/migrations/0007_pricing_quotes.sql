-- ============================================================================
-- 0007 · Precios por cliente y cotizaciones (Fase 4)
--
--   customer_prices          — precio especial por cliente y presentación, con
--                              vigencia opcional. Borrado lógico (`is_active`).
--   customer_prices_status   — vista con el estado: vigente | programado |
--                              vencido | inactivo.
--   resolve_price()          — ÚNICA fuente del precio: especial vigente →
--                              mayoreo (por tipo de cliente o por cantidad) →
--                              general. `resolve_prices()` lo aplica por lote.
--   quotes + quote_lines     — cotizaciones con descuento por línea (%) y
--                              global ($), folio COT- y `public_token` para la
--                              página pública sin sesión.
--
-- RPCs SECURITY DEFINER: save_customer_price, set_customer_price_active,
-- save_quote, mark_quote_sent, get_public_quote (anon) y la firma de
-- convert_quote_to_sale, que se completa en la fase 5.
--
-- El estado «vencida» no se guarda: se deriva de `valid_until` al leer
-- (quote_effective_status), así una cotización vence sola a medianoche.
-- ============================================================================

create type public.price_source as enum ('especial', 'mayoreo', 'general', 'manual');
create type public.quote_status as enum ('borrador', 'enviada', 'convertida', 'vencida');
-- Forma de pago de una venta (fase 5) y la propuesta en una cotización.
create type public.sale_payment_method as enum ('efectivo', 'transferencia', 'tarjeta', 'credito');

-- ----------------------------------------------------------------------------
-- 1. Helper de permisos
-- ----------------------------------------------------------------------------

create or replace function public.has_any_permission(p_keys text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.id = p.role_id
    join public.role_permissions rp on rp.role_id = p.role_id
    where p.id = auth.uid()
      and p.is_active
      and r.is_active
      and rp.permission_key = any (p_keys)
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. Precios especiales por cliente
-- ----------------------------------------------------------------------------

create table public.customer_prices (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.customers (id) on delete cascade,
  presentation_id  uuid not null references public.product_presentations (id) on delete cascade,
  price            public.money_amount not null,
  -- Vigencia inclusiva; null = sin límite por ese lado.
  starts_at        date,
  ends_at          date,
  notes            text,
  is_active        boolean not null default true,
  user_id          uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint customer_prices_price_positive check (price > 0),
  constraint customer_prices_range check (starts_at is null or ends_at is null or ends_at >= starts_at)
);

create index customer_prices_lookup_idx
  on public.customer_prices (customer_id, presentation_id) where is_active;
create index customer_prices_customer_idx on public.customer_prices (customer_id);

create trigger customer_prices_set_updated_at
  before update on public.customer_prices
  for each row execute function public.set_updated_at();

create view public.customer_prices_status
with (security_invoker = true) as
select
  cp.id,
  cp.customer_id,
  cp.presentation_id,
  cp.price,
  cp.starts_at,
  cp.ends_at,
  cp.notes,
  cp.is_active,
  cp.created_at,
  case
    when not cp.is_active then 'inactivo'
    when cp.starts_at is not null and cp.starts_at > public.business_today() then 'programado'
    when cp.ends_at is not null and cp.ends_at < public.business_today() then 'vencido'
    else 'vigente'
  end as status
from public.customer_prices cp;

-- Alta (p_id null) o edición de un precio especial.
create or replace function public.save_customer_price(
  p_customer_id uuid,
  p_presentation_id uuid,
  p_price numeric,
  p_starts_at date default null,
  p_ends_at date default null,
  p_notes text default null,
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer      text;
  v_presentation  text;
  v_id            uuid;
begin
  perform public.assert_permission('precios.editar');

  select name into v_customer from public.customers where id = p_customer_id;
  if v_customer is null then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;
  select p.name || ' · ' || pp.name into v_presentation
  from public.product_presentations pp
  join public.products p on p.id = pp.product_id
  where pp.id = p_presentation_id;
  if v_presentation is null then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;
  if p_price is null or round(p_price, 2) <= 0 then
    raise exception 'invalid_price' using errcode = 'P0001';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_ends_at < p_starts_at then
    raise exception 'invalid_range' using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into public.customer_prices (
      customer_id, presentation_id, price, starts_at, ends_at, notes, user_id
    ) values (
      p_customer_id, p_presentation_id, round(p_price, 2), p_starts_at, p_ends_at,
      nullif(trim(coalesce(p_notes, '')), ''), auth.uid()
    )
    returning id into v_id;
  else
    update public.customer_prices
    set presentation_id = p_presentation_id,
        price = round(p_price, 2),
        starts_at = p_starts_at,
        ends_at = p_ends_at,
        notes = nullif(trim(coalesce(p_notes, '')), '')
    where id = p_id and customer_id = p_customer_id
    returning id into v_id;
    if v_id is null then
      raise exception 'customer_price_not_found' using errcode = 'P0001';
    end if;
  end if;

  perform public.log_activity(
    case when p_id is null then 'precio.creado' else 'precio.editado' end,
    'customer', p_customer_id::text,
    jsonb_build_object(
      'name', v_customer, 'presentation', v_presentation, 'price', round(p_price, 2),
      'starts_at', p_starts_at, 'ends_at', p_ends_at, 'customer_price_id', v_id
    )
  );
  return v_id;
end;
$$;

create or replace function public.set_customer_price_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row       public.customer_prices%rowtype;
  v_customer  text;
begin
  perform public.assert_permission('precios.editar');

  select * into v_row from public.customer_prices where id = p_id;
  if not found then
    raise exception 'customer_price_not_found' using errcode = 'P0001';
  end if;
  if v_row.is_active = p_active then
    return;
  end if;
  update public.customer_prices set is_active = p_active where id = p_id;

  select name into v_customer from public.customers where id = v_row.customer_id;
  perform public.log_activity(
    case when p_active then 'precio.reactivado' else 'precio.desactivado' end,
    'customer', v_row.customer_id::text,
    jsonb_build_object('name', v_customer, 'price', v_row.price, 'customer_price_id', p_id)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. resolve_price: la única fuente del precio
-- ----------------------------------------------------------------------------

-- Orden: precio especial vigente → mayoreo (el tipo de cliente lo fija, o la
-- cantidad alcanza `wholesale_min_qty`) → general. Un mayoreo sin precio
-- capturado (0) no aplica. p_customer_id null = público en general.
create or replace function public.resolve_price(
  p_customer_id uuid,
  p_presentation_id uuid,
  p_qty numeric
)
returns table (price numeric, source public.price_source)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pres     public.product_presentations%rowtype;
  v_tier     public.price_tier;
  v_special  numeric;
  v_today    date := public.business_today();
begin
  if not public.is_active_user() then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select * into v_pres from public.product_presentations where id = p_presentation_id;
  if not found then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;

  if p_customer_id is not null then
    select cp.price into v_special
    from public.customer_prices cp
    where cp.customer_id = p_customer_id
      and cp.presentation_id = p_presentation_id
      and cp.is_active
      and (cp.starts_at is null or cp.starts_at <= v_today)
      and (cp.ends_at is null or cp.ends_at >= v_today)
    order by cp.starts_at desc nulls last, cp.created_at desc
    limit 1;
    if v_special is not null then
      return query select v_special, 'especial'::public.price_source;
      return;
    end if;

    select ct.default_price_tier into v_tier
    from public.customers c
    join public.customer_types ct on ct.id = c.customer_type_id
    where c.id = p_customer_id;
  end if;

  if v_pres.wholesale_price > 0 and (
    v_tier = 'mayoreo'
    or (v_pres.wholesale_min_qty is not null and coalesce(p_qty, 0) >= v_pres.wholesale_min_qty)
  ) then
    return query select v_pres.wholesale_price::numeric, 'mayoreo'::public.price_source;
    return;
  end if;

  return query select v_pres.general_price::numeric, 'general'::public.price_source;
end;
$$;

-- Por lote, para el formulario: p_lines = [{ presentation_id, qty }].
-- Devuelve [{ presentation_id, qty, price, source }] en el mismo orden.
create or replace function public.resolve_prices(p_customer_id uuid, p_lines jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_line    jsonb;
  v_result  jsonb := '[]'::jsonb;
  v_price   numeric;
  v_source  public.price_source;
  v_qty     numeric;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    return v_result;
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    begin
      v_qty := coalesce(nullif(v_line ->> 'qty', '')::numeric, 0);
    exception when others then
      v_qty := 0;
    end;
    select r.price, r.source into v_price, v_source
    from public.resolve_price(p_customer_id, (v_line ->> 'presentation_id')::uuid, v_qty) r;
    v_result := v_result || jsonb_build_object(
      'presentation_id', v_line ->> 'presentation_id',
      'qty', v_qty,
      'price', v_price,
      'source', v_source
    );
  end loop;
  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Cotizaciones
-- ----------------------------------------------------------------------------

create table public.quotes (
  id                   uuid primary key default gen_random_uuid(),
  folio                text not null unique,
  customer_id          uuid not null references public.customers (id) on delete restrict,
  date                 date not null default public.business_today(),
  -- Ciclo de vida guardado: borrador → enviada → convertida. «vencida» se deriva.
  status               public.quote_status not null default 'borrador',
  valid_until          date not null,
  proposed_payment     public.sale_payment_method,
  global_discount      public.money_amount not null default 0,
  subtotal             public.money_amount not null default 0,
  total                public.money_amount not null default 0,
  location             text,
  address              text,
  delivery_references  text,
  notes                text,
  public_token         text not null unique
                         default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  user_id              uuid references public.profiles (id) on delete set null,
  -- FK a sales en la fase 5.
  sale_id              uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint quotes_valid_until check (valid_until >= date),
  constraint quotes_amounts_nonneg check (global_discount >= 0 and subtotal >= 0 and total >= 0),
  constraint quotes_status_stored check (status <> 'vencida')
);

create index quotes_date_idx on public.quotes (date desc, created_at desc);
create index quotes_customer_idx on public.quotes (customer_id, date desc);

create trigger quotes_assign_folio
  before insert on public.quotes
  for each row execute function public.assign_folio('COT-');
create trigger quotes_set_updated_at
  before update on public.quotes
  for each row execute function public.set_updated_at();

create table public.quote_lines (
  id                 uuid primary key default gen_random_uuid(),
  quote_id           uuid not null references public.quotes (id) on delete cascade,
  product_id         uuid not null references public.products (id) on delete restrict,
  presentation_id    uuid not null references public.product_presentations (id) on delete restrict,
  qty                numeric(14, 3) not null,
  unit_price         public.money_amount not null,
  price_source       public.price_source not null,
  -- Descuento de la línea en porcentaje (0–100).
  line_discount_pct  numeric(5, 2) not null default 0,
  subtotal           numeric(14, 2) generated always as (
                       round(qty * unit_price * (1 - line_discount_pct / 100), 2)
                     ) stored,
  sort_order         integer not null default 0,
  constraint quote_lines_qty_positive check (qty > 0),
  constraint quote_lines_price_nonneg check (unit_price >= 0),
  constraint quote_lines_discount_range check (line_discount_pct >= 0 and line_discount_pct <= 100)
);

create index quote_lines_quote_idx on public.quote_lines (quote_id, sort_order);

create or replace function public.quote_effective_status(p_status public.quote_status, p_valid_until date)
returns public.quote_status
language sql
stable
as $$
  select case
    when p_status in ('borrador', 'enviada') and p_valid_until < public.business_today()
      then 'vencida'::public.quote_status
    else p_status
  end;
$$;

-- payload: {
--   id?, customer_id, date?, valid_until?, proposed_payment?, global_discount?,
--   location?, address?, delivery_references?, notes?,
--   lines: [{ presentation_id, qty, unit_price?, line_discount_pct? }]
-- }
-- El precio de cada línea sale de resolve_price. Un unit_price distinto solo
-- se respeta con `ventas.cambiar_precio` (queda como «manual»), o si la línea
-- ya era manual con ese mismo precio (quien edita sin permiso no lo pierde).
-- Devuelve { quote_id, folio, subtotal, total }.
create or replace function public.save_quote(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id          uuid;
  v_existing    public.quotes%rowtype;
  v_customer    public.customers%rowtype;
  v_date        date;
  v_valid       date;
  v_payment     public.sale_payment_method;
  v_discount    numeric(14, 2);
  v_lines       jsonb;
  v_line        jsonb;
  v_old_lines   jsonb := '{}'::jsonb;
  v_pres        public.product_presentations%rowtype;
  v_product     public.products%rowtype;
  v_qty         numeric;
  v_pct         numeric;
  v_given       numeric;
  v_price       numeric;
  v_source      public.price_source;
  v_can_price   boolean;
  v_seen        uuid[] := '{}';
  v_index       integer := 0;
  v_folio       text;
  v_subtotal    numeric(14, 2);
  v_total       numeric(14, 2);
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    v_id := nullif(payload ->> 'id', '')::uuid;
  exception when others then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end;

  if v_id is null then
    perform public.assert_permission('cotizaciones.crear');
  else
    perform public.assert_permission('cotizaciones.editar');
    select * into v_existing from public.quotes where id = v_id;
    if not found then
      raise exception 'quote_not_found' using errcode = 'P0001';
    end if;
    if v_existing.status = 'convertida' then
      raise exception 'quote_converted' using errcode = 'P0001';
    end if;
    select coalesce(jsonb_object_agg(
      ql.presentation_id::text,
      jsonb_build_object('unit_price', ql.unit_price, 'price_source', ql.price_source)
    ), '{}'::jsonb)
    into v_old_lines
    from public.quote_lines ql where ql.quote_id = v_id;
  end if;

  begin
    select * into v_customer from public.customers where id = (payload ->> 'customer_id')::uuid;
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
    v_date := coalesce(nullif(payload ->> 'date', '')::date, public.business_today());
    v_valid := coalesce(nullif(payload ->> 'valid_until', '')::date, v_date + 15);
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_valid < v_date then
    raise exception 'invalid_valid_until' using errcode = 'P0001';
  end if;

  begin
    v_payment := nullif(payload ->> 'proposed_payment', '')::public.sale_payment_method;
  exception when others then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end;

  begin
    v_discount := round(coalesce(nullif(payload ->> 'global_discount', '')::numeric, 0), 2);
  exception when others then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end;
  if v_discount < 0 then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end if;

  v_lines := payload -> 'lines';
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  v_can_price := public.has_permission('ventas.cambiar_precio');

  if v_id is null then
    insert into public.quotes (
      customer_id, date, valid_until, proposed_payment, global_discount,
      location, address, delivery_references, notes, user_id
    ) values (
      v_customer.id, v_date, v_valid, v_payment, v_discount,
      nullif(trim(coalesce(payload ->> 'location', '')), ''),
      nullif(trim(coalesce(payload ->> 'address', '')), ''),
      nullif(trim(coalesce(payload ->> 'delivery_references', '')), ''),
      nullif(trim(coalesce(payload ->> 'notes', '')), ''),
      auth.uid()
    )
    returning id, folio into v_id, v_folio;
  else
    update public.quotes
    set customer_id = v_customer.id,
        date = v_date,
        valid_until = v_valid,
        proposed_payment = v_payment,
        global_discount = v_discount,
        location = nullif(trim(coalesce(payload ->> 'location', '')), ''),
        address = nullif(trim(coalesce(payload ->> 'address', '')), ''),
        delivery_references = nullif(trim(coalesce(payload ->> 'delivery_references', '')), ''),
        notes = nullif(trim(coalesce(payload ->> 'notes', '')), '')
    where id = v_id
    returning folio into v_folio;
    delete from public.quote_lines where quote_id = v_id;
  end if;

  for v_line in select * from jsonb_array_elements(v_lines) loop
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
    from public.resolve_price(v_customer.id, v_pres.id, v_qty) r;

    if v_given is not null and v_given <> v_price then
      if v_given < 0 then
        raise exception 'invalid_price' using errcode = 'P0001';
      end if;
      if v_can_price or (
        v_old_lines -> v_pres.id::text ->> 'price_source' = 'manual'
        and (v_old_lines -> v_pres.id::text ->> 'unit_price')::numeric = v_given
      ) then
        v_price := v_given;
        v_source := 'manual';
      end if;
    end if;

    insert into public.quote_lines (
      quote_id, product_id, presentation_id, qty, unit_price, price_source,
      line_discount_pct, sort_order
    ) values (
      v_id, v_product.id, v_pres.id, v_qty, v_price, v_source, v_pct, v_index
    );
    v_index := v_index + 1;
  end loop;

  select coalesce(sum(subtotal), 0) into v_subtotal from public.quote_lines where quote_id = v_id;
  if v_discount > v_subtotal then
    raise exception 'discount_exceeds_subtotal' using errcode = 'P0001';
  end if;
  v_total := v_subtotal - v_discount;
  update public.quotes set subtotal = v_subtotal, total = v_total where id = v_id;

  perform public.log_activity(
    case when v_existing.id is null then 'cotizacion.creada' else 'cotizacion.editada' end,
    'quote', v_id::text,
    jsonb_build_object('folio', v_folio, 'name', v_customer.name, 'lines', v_index, 'total', v_total)
  );

  return jsonb_build_object(
    'quote_id', v_id, 'folio', v_folio, 'subtotal', v_subtotal, 'total', v_total
  );
end;
$$;

-- Compartir una cotización en borrador la marca como enviada.
create or replace function public.mark_quote_sent(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if not public.has_any_permission(array['cotizaciones.crear', 'cotizaciones.editar']) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'cotizaciones.editar';
  end if;

  select * into v_quote from public.quotes where id = p_id;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.status <> 'borrador' then
    return;
  end if;
  update public.quotes set status = 'enviada' where id = p_id;

  perform public.log_activity(
    'cotizacion.enviada', 'quote', p_id::text,
    jsonb_build_object('folio', v_quote.folio, 'total', v_quote.total)
  );
end;
$$;

-- Lectura pública por token (página /c/<token> y su PDF). Solo expone lo que
-- va impreso en la cotización.
create or replace function public.get_public_quote(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quote  public.quotes%rowtype;
  v_result jsonb;
begin
  if p_token is null or char_length(p_token) < 32 then
    return null;
  end if;
  select * into v_quote from public.quotes where public_token = p_token;
  if not found then
    return null;
  end if;

  select jsonb_build_object(
    'id', v_quote.id,
    'folio', v_quote.folio,
    'date', v_quote.date,
    'valid_until', v_quote.valid_until,
    'status', public.quote_effective_status(v_quote.status, v_quote.valid_until),
    'proposed_payment', v_quote.proposed_payment,
    'global_discount', v_quote.global_discount,
    'subtotal', v_quote.subtotal,
    'total', v_quote.total,
    'location', v_quote.location,
    'address', v_quote.address,
    'delivery_references', v_quote.delivery_references,
    'notes', v_quote.notes,
    'customer', (
      select jsonb_build_object('name', c.name, 'business_name', c.business_name, 'phone', c.phone)
      from public.customers c where c.id = v_quote.customer_id
    ),
    'seller', (select p.full_name from public.profiles p where p.id = v_quote.user_id),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product', p.name,
        'presentation', pp.name,
        'qty', ql.qty,
        'unit_price', ql.unit_price,
        'line_discount_pct', ql.line_discount_pct,
        'subtotal', ql.subtotal
      ) order by ql.sort_order)
      from public.quote_lines ql
      join public.products p on p.id = ql.product_id
      join public.product_presentations pp on pp.id = ql.presentation_id
      where ql.quote_id = v_quote.id
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

grant execute on function public.get_public_quote(text) to anon, authenticated;

-- Firma de la conversión a venta; la fase 5 (ventas) la implementa.
create or replace function public.convert_quote_to_sale(
  p_quote_id uuid,
  p_warehouse_id uuid,
  p_payment jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('cotizaciones.convertir');
  raise exception 'not_implemented' using errcode = 'P0001';
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. RLS
-- ----------------------------------------------------------------------------

alter table public.customer_prices enable row level security;
alter table public.quotes          enable row level security;
alter table public.quote_lines     enable row level security;

create policy customer_prices_select on public.customer_prices
  for select to authenticated using (public.has_permission('precios.ver'));
-- Escrituras solo por RPC (save_customer_price, set_customer_price_active).

create policy quotes_select on public.quotes
  for select to authenticated using (public.has_permission('cotizaciones.ver'));
create policy quote_lines_select on public.quote_lines
  for select to authenticated using (public.has_permission('cotizaciones.ver'));
-- Escrituras solo por RPC (save_quote, mark_quote_sent).

-- Quien cotiza necesita leer clientes, productos y presentaciones; quien ve
-- precios especiales, productos y presentaciones.
drop policy customers_select on public.customers;
create policy customers_select on public.customers
  for select to authenticated
  using (public.has_any_permission(array['clientes.ver', 'cotizaciones.ver']));

drop policy products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (public.has_any_permission(array[
    'productos.ver', 'inventario.ver', 'compras.ver', 'cotizaciones.ver', 'precios.ver'
  ]));

drop policy product_presentations_select on public.product_presentations;
create policy product_presentations_select on public.product_presentations
  for select to authenticated
  using (public.has_any_permission(array[
    'productos.ver', 'inventario.ver', 'compras.ver', 'cotizaciones.ver', 'precios.ver'
  ]));
