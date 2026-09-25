-- ============================================================================
-- 0016 · Pedidos: un solo lugar para el ciclo pedido → entrega → cobro
--
-- Una cotización y su venta son el mismo pedido. La vista `orders` los junta
-- en una fila con tres estados independientes (pedido, entrega y cobro) y una
-- etapa para las colas de trabajo; `order_timeline` arma su historial desde
-- `activity_log`. Nada cambia en cómo se registra: es una forma de verlo junto.
--
--   quotes.lost_*          — «Perdida»: el cliente no la aceptó, con motivo.
--   mark_quote_lost()      — marca una cotización abierta como perdida.
--   reopen_quote()         — la regresa a borrador.
--   orders                 — vista (security_invoker): una fila por cotización
--                            con su venta vigente, más las ventas que no son la
--                            venta vigente de una cotización visible (las de
--                            antes de la nota única, las canceladas y las que el
--                            usuario ve sin ver cotizaciones).
--   order_timeline()       — historial de un pedido (cotización y todas sus ventas).
--
-- «perdida» se agrega al enum y solo se usa dentro de funciones plpgsql o
-- comparando como texto: un valor nuevo no se puede usar en la misma
-- transacción que lo crea.
-- ============================================================================

alter type public.quote_status add value if not exists 'perdida';

alter table public.quotes
  add column lost_reason text,
  add column lost_notes  text,
  add column lost_at     timestamptz,
  add column lost_by     uuid references public.profiles (id) on delete set null,
  add constraint quotes_lost_reason check (
    lost_reason is null
    or lost_reason in ('precio', 'otro_proveedor', 'sin_existencia', 'sin_respuesta', 'otro')
  );

-- ----------------------------------------------------------------------------
-- 1. Perdida y reabrir
-- ----------------------------------------------------------------------------

create or replace function public.mark_quote_lost(
  p_id uuid,
  p_reason text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote    public.quotes%rowtype;
  v_notes    text := nullif(trim(coalesce(p_notes, '')), '');
  v_customer text;
begin
  perform public.assert_permission('cotizaciones.editar');

  select * into v_quote from public.quotes where id = p_id for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.status::text not in ('borrador', 'enviada') or v_quote.sale_id is not null then
    raise exception 'quote_not_open' using errcode = 'P0001';
  end if;
  if p_reason is null
     or p_reason not in ('precio', 'otro_proveedor', 'sin_existencia', 'sin_respuesta', 'otro') then
    raise exception 'invalid_lost_reason' using errcode = 'P0001';
  end if;
  if p_reason = 'otro' and v_notes is null then
    raise exception 'lost_notes_required' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_notes, '')) > 300 then
    raise exception 'invalid_lost_notes' using errcode = 'P0001';
  end if;

  update public.quotes
  set status = 'perdida', lost_reason = p_reason, lost_notes = v_notes,
      lost_at = now(), lost_by = auth.uid()
  where id = p_id;

  select name into v_customer from public.customers where id = v_quote.customer_id;
  perform public.log_activity(
    'cotizacion.perdida', 'quote', p_id::text,
    jsonb_build_object(
      'folio', v_quote.folio, 'name', v_customer, 'total', v_quote.total,
      'reason', p_reason, 'notes', v_notes
    )
  );
end;
$$;

create or replace function public.reopen_quote(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote    public.quotes%rowtype;
  v_customer text;
begin
  perform public.assert_permission('cotizaciones.editar');

  select * into v_quote from public.quotes where id = p_id for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.status::text <> 'perdida' then
    raise exception 'quote_not_lost' using errcode = 'P0001';
  end if;

  update public.quotes
  set status = 'borrador', lost_reason = null, lost_notes = null, lost_at = null, lost_by = null
  where id = p_id;

  select name into v_customer from public.customers where id = v_quote.customer_id;
  perform public.log_activity(
    'cotizacion.reabierta', 'quote', p_id::text,
    jsonb_build_object('folio', v_quote.folio, 'name', v_customer, 'total', v_quote.total)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. La vista de pedidos
-- ----------------------------------------------------------------------------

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
  c.business_name                                       as customer_business,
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
-- 3. Historial del pedido
-- ----------------------------------------------------------------------------

-- Lo que registró `activity_log` para la cotización y todas sus ventas (la
-- vigente y las canceladas), más reciente primero. Con permiso de ver
-- ventas, cotizaciones, cobranza o entregas (la bitácora completa sigue
-- siendo de `configuracion.actividad`).
create or replace function public.order_timeline(
  p_quote_id uuid default null,
  p_sale_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.has_any_permission(
    array['ventas.ver', 'cotizaciones.ver', 'cobranza.ver', 'entregas.ver']
  ) then
    raise exception 'permission_denied' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'at', a.created_at,
    'action', a.action,
    'entity', a.entity,
    'entity_id', a.entity_id,
    'metadata', a.metadata,
    'user', p.full_name
  ) order by a.created_at desc, a.id desc), '[]'::jsonb)
  into v_result
  from public.activity_log a
  left join public.profiles p on p.id = a.user_id
  where (p_quote_id is not null and a.entity = 'quote' and a.entity_id = p_quote_id::text)
     or (a.entity = 'sale' and a.entity_id in (
          select s.id::text from public.sales s
          where s.id = p_sale_id or (p_quote_id is not null and s.quote_id = p_quote_id)
        ));
  return v_result;
end;
$$;
