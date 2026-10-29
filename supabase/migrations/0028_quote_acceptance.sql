-- ============================================================================
-- LA YEMA · 0028 · El cliente acepta la cotización desde el link (22/10/2026)
-- ============================================================================
-- Pedido de Alex: cotizar sin vender, mandar la cotización y que al aprobarse
-- se vuelva pedido. La cotización ya tenía su link público (`/c/<token>`);
-- ahora el cliente la acepta desde ahí y queda como pedido por confirmar, igual
-- que los que levantan los vendedores en el portal (0027): no mueve inventario
-- ni crédito hasta que la oficina la confirma con la forma de pago.
--
--   · quotes.ordered_source ('vendedor' | 'cliente'): quién dijo que sí. Los
--     pedidos que ya existían son de vendedores. Un trigger lo llena cuando
--     `portal_save_quote` marca `ordered_at` sin decir de dónde viene, así esa
--     función no se toca.
--   · quotes.ordered_notes: el comentario que deja el cliente al aceptar.
--   · accept_public_quote(token, notes): ejecutable SIN sesión, como
--     `get_public_quote`. Repetirla no hace nada; una vencida no se acepta;
--     una perdida que todavía está vigente se reabre (el cliente cambió de
--     opinión). Deja rastro `cotizacion.aceptada` sin usuario.
--   · get_public_quote: suma `accepted_at` y `accepted_notes` para que la
--     página diga que ya se recibió.
--   · orders: suma `ordered_source` al final.
--   · convert_quote_to_sale: lo que el cliente aceptó dentro de la vigencia
--     se confirma con sus precios aunque la oficina lo haga después de que
--     venció (antes lanzaba `quote_expired` y la única salida era renovarla
--     con los precios de hoy; también les pasaba a los pedidos del portal).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Quién aceptó y qué comentó
-- ----------------------------------------------------------------------------

alter table public.quotes
  add column ordered_source text,
  add column ordered_notes text;

update public.quotes set ordered_source = 'vendedor' where ordered_at is not null;

alter table public.quotes
  add constraint quotes_ordered_source_valid
    check (ordered_source is null or ordered_source in ('vendedor', 'cliente')),
  add constraint quotes_ordered_source_consistent
    check ((ordered_at is null) = (ordered_source is null)),
  add constraint quotes_ordered_notes_length
    check (ordered_notes is null or char_length(ordered_notes) <= 500);

comment on column public.quotes.ordered_source is
  'Quién dijo que sí: vendedor (portal) o cliente (desde el link público).';
comment on column public.quotes.ordered_notes is
  'Comentario que dejó el cliente al aceptar la cotización desde el link.';

-- `portal_save_quote` marca `ordered_at` sin conocer `ordered_source`: lo que
-- llega sin origen es de un vendedor. Sin `ordered_at` no hay origen ni
-- comentario.
create or replace function public.quotes_sync_ordered_source()
returns trigger
language plpgsql
as $$
begin
  if new.ordered_at is null then
    new.ordered_source := null;
    new.ordered_notes := null;
  elsif new.ordered_source is null then
    new.ordered_source := 'vendedor';
  end if;
  return new;
end;
$$;

create trigger quotes_sync_ordered_source
  before insert or update of ordered_at, ordered_source, ordered_notes on public.quotes
  for each row execute function public.quotes_sync_ordered_source();

-- ----------------------------------------------------------------------------
-- 2. El cliente acepta desde el link
-- ----------------------------------------------------------------------------

-- Sin sesión: el token es la llave (32+ caracteres al azar, como en
-- `get_public_quote`). Solo marca que el cliente dijo que sí; la venta la
-- confirma la oficina. Devuelve {status: aceptada | confirmada, ordered_at}.
create or replace function public.accept_public_quote(
  p_token text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote    public.quotes%rowtype;
  v_notes    text := nullif(btrim(coalesce(p_notes, '')), '');
  v_customer text;
begin
  if p_token is null or char_length(p_token) < 32 then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;

  select * into v_quote from public.quotes where public_token = p_token for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;

  -- Ya es venta, o ya dijo que sí (aquí o con un vendedor): no pasa nada.
  if v_quote.sale_id is not null or v_quote.status::text = 'convertida' then
    return jsonb_build_object('status', 'confirmada', 'ordered_at', v_quote.ordered_at);
  end if;
  if v_quote.ordered_at is not null and v_quote.status::text <> 'perdida' then
    return jsonb_build_object('status', 'aceptada', 'ordered_at', v_quote.ordered_at);
  end if;

  if v_quote.valid_until < public.business_today() then
    raise exception 'quote_expired' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_notes, '')) > 500 then
    raise exception 'invalid_accept_notes' using errcode = 'P0001';
  end if;

  -- Una perdida que sigue vigente se reabre: para el cliente nunca dejó de estarlo.
  update public.quotes
  set status = 'enviada',
      lost_reason = null, lost_notes = null, lost_at = null, lost_by = null,
      ordered_at = now(),
      ordered_by = null,
      ordered_source = 'cliente',
      ordered_notes = v_notes
  where id = v_quote.id
  returning * into v_quote;

  select name into v_customer from public.customers where id = v_quote.customer_id;
  -- `log_activity` exige sesión: el rastro va sin usuario (lo hizo el cliente).
  insert into public.activity_log (user_id, action, entity, entity_id, metadata)
  values (
    null, 'cotizacion.aceptada', 'quote', v_quote.id::text,
    jsonb_build_object(
      'folio', v_quote.folio, 'name', v_customer, 'total', v_quote.total,
      'notes', v_notes, 'origin', 'link'
    )
  );

  return jsonb_build_object('status', 'aceptada', 'ordered_at', v_quote.ordered_at);
end;
$$;

revoke all on function public.accept_public_quote(text, text) from public;
grant execute on function public.accept_public_quote(text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Página pública: si ya la aceptó
-- ----------------------------------------------------------------------------

-- Igual que en la 0022 más `accepted_at` (cuándo dijo que sí, por el link o con
-- un vendedor) y `accepted_notes`. Una perdida no se muestra aceptada: para el
-- cliente sigue vigente y la puede volver a aceptar.
create or replace function public.get_public_quote(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quote    public.quotes%rowtype;
  v_accepted boolean;
  v_result   jsonb;
begin
  if p_token is null or char_length(p_token) < 32 then
    return null;
  end if;
  select * into v_quote from public.quotes where public_token = p_token;
  if not found then
    return null;
  end if;
  v_accepted := v_quote.ordered_at is not null and v_quote.status::text <> 'perdida';

  select jsonb_build_object(
    'id', v_quote.id,
    'folio', v_quote.folio,
    'date', v_quote.date,
    'valid_until', v_quote.valid_until,
    'status', public.quote_effective_status(v_quote.status, v_quote.valid_until),
    'accepted_at', case when v_accepted then v_quote.ordered_at end,
    'accepted_notes', case when v_accepted then v_quote.ordered_notes end,
    'proposed_payment', v_quote.proposed_payment,
    'global_discount', v_quote.global_discount,
    'subtotal', v_quote.subtotal,
    'total', v_quote.total,
    'location', v_quote.location,
    'address', v_quote.address,
    'delivery_references', v_quote.delivery_references,
    'notes', v_quote.notes,
    'customer', (
      select jsonb_build_object('name', c.name, 'contact_name', c.contact_name, 'phone', c.phone)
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

-- ----------------------------------------------------------------------------
-- 4. La vista de pedidos: de dónde vino el sí
-- ----------------------------------------------------------------------------

-- Igual que en la 0027 más `ordered_source` al final.
create or replace view public.orders
with (security_invoker = true) as
with base as (
  select
    q.id               as quote_id,
    q.folio            as quote_folio,
    q.status::text     as quote_status,
    q.date             as quote_date,
    q.valid_until,
    q.lost_reason,
    q.customer_id      as quote_customer_id,
    q.total            as quote_total,
    q.created_at       as quote_created_at,
    q.updated_at       as quote_updated_at,
    q.delivery_kind::text as quote_delivery_kind,
    q.delivery_date    as quote_delivery_date,
    q.vehicle_id       as quote_vehicle_id,
    s.id               as sale_id,
    q.ordered_at,
    q.user_id          as quote_user_id,
    q.ordered_source
  from public.quotes q
  left join public.sales s on s.id = q.sale_id
  union all
  select
    null::uuid, null::text, null::text, null::date, null::date, null::text,
    null::uuid, null::numeric, null::timestamptz, null::timestamptz,
    null::text, null::date, null::uuid,
    s.id,
    null::timestamptz, null::uuid,
    null::text
  from public.sales s
  where not exists (select 1 from public.quotes q where q.sale_id = s.id)
)
select
  coalesce(b.quote_id, b.sale_id)                       as id,
  b.quote_id,
  b.quote_folio,
  b.quote_status,
  b.quote_date,
  b.valid_until,
  b.lost_reason,
  s.id                                                  as sale_id,
  s.folio                                               as sale_folio,
  s.status::text                                        as sale_status,
  coalesce(s.customer_id, b.quote_customer_id)          as customer_id,
  c.name                                                as customer_name,
  c.contact_name                                        as customer_contact,
  c.phone                                               as customer_phone,
  coalesce(s.date, b.quote_date)                        as date,
  coalesce(b.quote_created_at, s.created_at)            as created_at,
  greatest(b.quote_updated_at, s.updated_at)            as updated_at,
  coalesce(s.total, b.quote_total, 0)::numeric(14, 2)   as total,
  coalesce(s.paid_amount, 0)::numeric(14, 2)            as paid_amount,
  (case when s.status = 'activa' then s.total - s.paid_amount else 0 end)::numeric(14, 2)
                                                        as balance,
  s.payment_method::text                                as payment_method,
  coalesce(s.pending_payment, false)                    as pending_payment,
  coalesce(s.delivery_kind::text, b.quote_delivery_kind) as delivery_kind,
  s.delivery_status::text                               as delivery_status,
  coalesce(s.delivery_date, b.quote_delivery_date)      as delivery_date,
  s.delivered_at,
  w.name                                                as vehicle_name,
  coalesce(s.zone_id, c.zone_id)                        as zone_id,
  z.name                                                as zone_name,
  coalesce(r.overdue_amount, 0)::numeric(14, 2)         as overdue_amount,
  coalesce(r.days_late, 0)::integer                     as days_late,
  r.next_due_date,
  case
    when s.id is not null and s.status = 'cancelada' then 'cancelado'
    when s.id is null and b.quote_status = 'convertida' then 'confirmado'
    when s.id is null and b.quote_status = 'perdida' then 'perdida'
    when s.id is null and b.ordered_at is not null then 'pedido'
    when s.id is null and b.valid_until < public.business_today() then 'vencida'
    when s.id is null then 'cotizacion'
    when s.delivery_status <> 'entregada' then 'por_entregar'
    when s.total - s.paid_amount > 0 then 'por_cobrar'
    else 'cerrado'
  end                                                   as stage,
  b.ordered_at,
  coalesce(b.quote_user_id, s.user_id)                  as created_by,
  u.full_name                                           as created_by_name,
  b.ordered_source
from base b
left join public.sales s on s.id = b.sale_id
left join public.customers c on c.id = coalesce(s.customer_id, b.quote_customer_id)
left join public.warehouses w on w.id = coalesce(s.vehicle_id, b.quote_vehicle_id)
left join public.zones z on z.id = coalesce(s.zone_id, c.zone_id)
left join public.receivables r on r.sale_id = s.id
left join public.profiles u on u.id = coalesce(b.quote_user_id, s.user_id);

grant select on public.orders to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Confirmar lo que el cliente aceptó a tiempo
-- ----------------------------------------------------------------------------

-- Igual que en la 0015, salvo la vigencia: una cotización que el cliente
-- aceptó (desde su link o con un vendedor) en un día dentro de su vigencia se
-- confirma con los precios cotizados aunque ya haya vencido. Sin aceptación,
-- una vencida sigue rechazándose (`quote_expired`): se renueva primero.
create or replace function public.convert_quote_to_sale(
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
  v_quote    public.quotes%rowtype;
  v_lines    jsonb;
  v_result   jsonb;
  v_payment  jsonb := coalesce(p_payment, '{}'::jsonb);
  v_delivery jsonb;
begin
  perform public.assert_permission('ventas.crear');

  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.status = 'convertida' then
    raise exception 'quote_converted' using errcode = 'P0001';
  end if;
  if v_quote.valid_until < public.business_today()
     and not (
       v_quote.ordered_at is not null
       and (v_quote.ordered_at at time zone 'America/Mexico_City')::date <= v_quote.valid_until
     ) then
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
    v_payment - 'date' || jsonb_build_object(
      'customer_id', v_quote.customer_id,
      'warehouse_id', p_warehouse_id,
      'global_discount', v_quote.global_discount,
      'quote_id', v_quote.id,
      'notes', coalesce(nullif(trim(coalesce(v_payment ->> 'notes', '')), ''), v_quote.notes)
    ),
    v_lines
  );

  if nullif(v_payment ->> 'delivery_kind', '') is null and v_quote.delivery_kind is not null then
    v_delivery := jsonb_build_object(
      'delivery_kind', v_quote.delivery_kind,
      'vehicle_id', v_quote.vehicle_id,
      'delivery_date', greatest(v_quote.delivery_date, public.business_today()),
      'delivery_address_id', (
        select a.id from public.customer_addresses a
        where a.id = v_quote.delivery_address_id
          and a.customer_id = v_quote.customer_id
          and a.is_active
      ),
      'delivery_address', v_quote.address,
      'delivery_references', v_quote.delivery_references,
      'delivery_location', v_quote.location,
      'delivery_zone_id', v_quote.delivery_zone_id
    );
  else
    v_delivery := v_payment || jsonb_build_object(
      'delivery_address', coalesce(nullif(v_payment ->> 'delivery_address', ''), v_quote.address),
      'delivery_references',
        coalesce(nullif(v_payment ->> 'delivery_references', ''), v_quote.delivery_references),
      'delivery_location', coalesce(nullif(v_payment ->> 'delivery_location', ''), v_quote.location)
    );
  end if;
  perform public.apply_sale_delivery((v_result ->> 'sale_id')::uuid, v_delivery);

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
