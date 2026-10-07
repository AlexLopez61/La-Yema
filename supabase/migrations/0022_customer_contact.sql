-- ============================================================================
-- LA YEMA · 0022 · El cliente es el negocio, la persona es el encargado (29/09/2026)
-- ============================================================================
-- Hasta hoy el cliente se llamaba como la PERSONA (`customers.name`, obligatorio,
-- el que sale en listas, notas y PDFs) y el negocio era un dato secundario
-- (`business_name`). Alex lo pidió al revés: le vendemos a changarros, así que
-- el nombre del cliente ES el nombre del negocio y la persona pasa a ser el
-- «Encargado».
--
--   · `business_name` se renombra a `contact_name` (el encargado, opcional).
--   · Los clientes que YA tengan negocio capturado intercambian los dos
--     valores: el negocio sube a `name` y la persona baja a `contact_name`.
--     A quien no tenga negocio no se le toca nada: su nombre sigue siendo el
--     nombre del cliente y se queda sin encargado (para un changarro que se
--     llama como su dueño eso es lo correcto).
--   · Se vuelven a crear los objetos cuyo cuerpo nombra la columna vieja:
--     `global_search` (0021), `get_public_quote` (0007), `delivery_receipt`
--     (0014) y la vista `orders` (0016), donde la columna de salida
--     `customer_business` pasa a `customer_contact`.
--
-- Nada de esto toca permisos ni RLS: es el mismo dato con otro papel.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. La columna y el intercambio
-- ----------------------------------------------------------------------------

alter table public.customers rename column business_name to contact_name;

comment on column public.customers.name is
  'Nombre del cliente = nombre del negocio (obligatorio).';
comment on column public.customers.contact_name is
  'Encargado: la persona con la que se trata en ese negocio (opcional).';

-- El lado derecho de un `update` ve los valores VIEJOS del renglón, así que
-- esto intercambia de verdad. Solo donde el negocio alcanza el mínimo que pide
-- `customers_name_length` (2 caracteres), para no romper el check.
update public.customers
   set name         = btrim(contact_name),
       contact_name = name
 where contact_name is not null
   and char_length(btrim(contact_name)) >= 2;

-- ----------------------------------------------------------------------------
-- 2. Lo que nombraba la columna vieja
-- ----------------------------------------------------------------------------

-- La vista cambia el NOMBRE de una columna de salida, así que no basta un
-- `create or replace view`: hay que tirarla y volverla a crear.
drop view if exists public.orders;

-- stage (etapa, para las colas):
--   cotizacion | vencida | perdida  — sin venta
--   confirmado                     — convertida, pero su venta no es visible
--   por_entregar | por_cobrar | cerrado — con venta activa (cerrado = entregada y pagada)
--   cancelado                      — venta cancelada
create view public.orders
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
    s.id               as sale_id
  from public.quotes q
  left join public.sales s on s.id = q.sale_id
  union all
  select
    null::uuid, null::text, null::text, null::date, null::date, null::text,
    null::uuid, null::numeric, null::timestamptz, null::timestamptz,
    null::text, null::date, null::uuid,
    s.id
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
    when s.id is null and b.valid_until < public.business_today() then 'vencida'
    when s.id is null then 'cotizacion'
    when s.delivery_status <> 'entregada' then 'por_entregar'
    when s.total - s.paid_amount > 0 then 'por_cobrar'
    else 'cerrado'
  end                                                   as stage
from base b
left join public.sales s on s.id = b.sale_id
left join public.customers c on c.id = coalesce(s.customer_id, b.quote_customer_id)
left join public.warehouses w on w.id = coalesce(s.vehicle_id, b.quote_vehicle_id)
left join public.zones z on z.id = coalesce(s.zone_id, c.zone_id)
left join public.receivables r on r.sale_id = s.id;

grant select on public.orders to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Funciones que leían `business_name`
-- ----------------------------------------------------------------------------

create or replace function public.global_search(p_query text)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_query   text := trim(coalesce(p_query, ''));
  v_like    text;
  v_digits  text;
begin
  if char_length(v_query) < 2 then
    return jsonb_build_object(
      'customers', '[]'::jsonb, 'sales', '[]'::jsonb,
      'suppliers', '[]'::jsonb, 'purchases', '[]'::jsonb
    );
  end if;
  v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_digits := regexp_replace(v_query, '\D', '', 'g');

  return jsonb_build_object(
    'customers', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]'::jsonb)
      from (
        select c.id, c.folio, c.name, c.phone
        from public.customers c
        where c.name ilike v_like
           or c.contact_name ilike v_like
           or c.folio ilike v_like
           or (char_length(v_digits) >= 3
               and regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') like '%' || v_digits || '%')
        order by c.is_active desc, c.name
        limit 8
      ) t
    ),
    'sales', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
      from (
        select s.id, s.folio, c.name as customer, s.total, s.date, s.status, s.created_at
        from public.sales s
        join public.customers c on c.id = s.customer_id
        where s.folio ilike v_like
           or (char_length(v_digits) >= 1 and v_digits = v_query
               and s.folio like '%' || lpad(v_digits, 6, '0'))
        order by s.created_at desc
        limit 8
      ) t
    ),
    'suppliers', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]'::jsonb)
      from (
        select s.id, s.folio, s.name, s.phone
        from public.suppliers s
        where s.name ilike v_like
           or s.company ilike v_like
           or s.folio ilike v_like
           or (char_length(v_digits) >= 3
               and regexp_replace(coalesce(s.phone, ''), '\D', '', 'g') like '%' || v_digits || '%')
        order by s.is_active desc, s.name
        limit 8
      ) t
    ),
    'purchases', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
      from (
        select p.id, p.folio, s.name as supplier, p.total, p.date, p.created_at
        from public.purchases p
        join public.suppliers s on s.id = p.supplier_id
        where p.folio ilike v_like
           or (char_length(v_digits) >= 1 and v_digits = v_query
               and p.folio like '%' || lpad(v_digits, 6, '0'))
        order by p.created_at desc
        limit 8
      ) t
    )
  );
end;
$$;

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

create or replace function public.delivery_receipt(p_sale_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sale    public.sales%rowtype;
  v_result  jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select * into v_sale from public.sales where id = p_sale_id;
  if not found or v_sale.delivery_kind <> 'domicilio' then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if not public.has_any_permission(array['entregas.ver', 'entregas.despachar', 'ventas.ver'])
     and not (
       public.has_permission('entregas.marcar')
       and (v_sale.delivered_by = auth.uid()
            or public.route_driver(v_sale.vehicle_id, public.business_today()) = auth.uid())
     ) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'entregas.ver';
  end if;

  select jsonb_build_object(
    'sale_id', s.id, 'folio', s.folio, 'sale_date', s.date, 'status', s.status,
    'delivery_status', s.delivery_status, 'delivery_date', s.delivery_date,
    'customer', jsonb_build_object('name', c.name, 'contact_name', c.contact_name, 'phone', c.phone),
    'address', s.delivery_address, 'references', s.delivery_references,
    'vehicle', jsonb_build_object('name', w.name, 'plates', w.plates, 'brand', w.brand, 'model', w.model),
    'delivered_at', s.delivered_at, 'delivered_by', db.full_name,
    'received_by', s.delivery_received_by, 'signature_path', s.delivery_signature_path,
    'photo_path', s.delivery_photo_path, 'notes', s.delivery_notes,
    'global_discount', s.global_discount, 'total', s.total, 'paid', s.paid_amount,
    'payment_method', s.payment_method, 'pending_payment', s.pending_payment,
    'location', (
      select jsonb_build_object('lat', e.lat, 'lng', e.lng)
      from public.delivery_events e
      where e.sale_id = s.id and e.kind = 'entregada' and e.lat is not null
      order by e.created_at desc limit 1
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', pr.name, 'presentation_name', pp.name, 'base_unit', pr.base_unit,
        'qty', sl.qty, 'factor', sl.factor, 'unit_price', sl.unit_price,
        'line_discount_pct', sl.line_discount_pct, 'subtotal', sl.subtotal
      ) order by sl.sort_order)
      from public.sale_lines sl
      join public.products pr on pr.id = sl.product_id
      join public.product_presentations pp on pp.id = sl.presentation_id
      where sl.sale_id = s.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.sales s
  join public.customers c on c.id = s.customer_id
  left join public.warehouses w on w.id = s.vehicle_id
  left join public.profiles db on db.id = s.delivered_by
  where s.id = p_sale_id;

  return v_result;
end;
$$;
