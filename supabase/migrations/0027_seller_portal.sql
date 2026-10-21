-- ============================================================================
-- LA YEMA · 0027 · Portal de vendedores (15/10/2026)
-- ============================================================================
-- El vendedor de campo es personal de La Yema con su propio usuario. Desde el
-- portal atiende a cualquier cliente: ve su saldo, sus pedidos y la entrega,
-- consulta el catálogo con el precio de ESE cliente y si alcanza o no (sin
-- cantidades), y le levanta una cotización o un pedido. Nada de eso es todavía
-- una venta: el pedido llega a Pedidos › Por confirmar y la oficina lo
-- confirma con la forma de pago, como cualquier cotización guardada.
--
--   · Permisos nuevos (módulo `portal`): `portal.pedidos` (clientes, catálogo,
--     cotizaciones y pedidos del portal) y `portal.clientes` (alta rápida).
--   · Rol de sistema `vendedor` (nivel 20, como el Repartidor) con los dos.
--   · quotes.ordered_at / ordered_by: la cotización que el vendedor mandó como
--     pedido («el cliente lo pidió»). Confirmarla es la conversión de siempre.
--   · orders: etapa `pedido` y, al final, `ordered_at`, `created_by` y
--     `created_by_name` (quién la levantó).
--   · Lecturas del portal (SECURITY DEFINER con `portal.pedidos`, sin pasar
--     por la RLS de cada tabla, como los reportes): portal_customers,
--     portal_customer, portal_catalog, portal_orders y portal_order. No
--     exponen costos ni existencias: solo si alcanza para una presentación.
--   · Escrituras del portal: portal_save_quote (solo lo suyo, sin descuentos
--     ni precios a mano: el precio lo pone `resolve_price`),
--     portal_mark_quote_sent, portal_mark_quote_lost y portal_create_customer
--     (`portal.clientes`).
--   · dashboard_summary: bloque `seller` con `portal.pedidos` y, en `sales`,
--     los pedidos de vendedores que esperan confirmación.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Permisos y rol
-- ----------------------------------------------------------------------------

insert into public.permissions (key, module, action, label, sort_order) values
  ('portal.pedidos', 'portal', 'pedidos',
   'Levantar cotizaciones y pedidos desde el portal de vendedores', 160),
  ('portal.clientes', 'portal', 'clientes', 'Dar de alta clientes desde el portal', 161)
on conflict (key) do nothing;

-- Un rol «Vendedor» creado a mano antes de esta migración se adopta (el nombre
-- de un rol es único) en lugar de chocar con él.
update public.roles set code = 'vendedor'
where code is null and lower(name) = 'vendedor';

insert into public.roles (code, name, level, is_system)
select 'vendedor', 'Vendedor', 20, true
where not exists (select 1 from public.roles where code = 'vendedor');

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array['portal.pedidos', 'portal.clientes']) as k
where r.code = 'vendedor'
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 2. El pedido del vendedor
-- ----------------------------------------------------------------------------

alter table public.quotes
  add column ordered_at timestamptz,
  add column ordered_by uuid references public.profiles (id) on delete set null;

comment on column public.quotes.ordered_at is
  'El vendedor la mandó como pedido (el cliente dijo que sí): espera que la oficina la confirme.';

create index quotes_user_created_idx on public.quotes (user_id, created_at desc);
create index quotes_ordered_open_idx on public.quotes (ordered_at)
  where ordered_at is not null and sale_id is null;

-- ----------------------------------------------------------------------------
-- 3. La vista de pedidos: etapa `pedido` y quién lo levantó
-- ----------------------------------------------------------------------------

-- Igual que en la 0022, con la etapa `pedido` (una cotización abierta que el
-- vendedor mandó como pedido; antes que «vencida», porque sigue pidiendo que
-- alguien la atienda) y tres columnas al final: `ordered_at`, `created_by`
-- (quien levantó la cotización o, sin ella, registró la venta) y su nombre.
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
    q.user_id          as quote_user_id
  from public.quotes q
  left join public.sales s on s.id = q.sale_id
  union all
  select
    null::uuid, null::text, null::text, null::date, null::date, null::text,
    null::uuid, null::numeric, null::timestamptz, null::timestamptz,
    null::text, null::date, null::uuid,
    s.id,
    null::timestamptz, null::uuid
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
  u.full_name                                           as created_by_name
from base b
left join public.sales s on s.id = b.sale_id
left join public.customers c on c.id = coalesce(s.customer_id, b.quote_customer_id)
left join public.warehouses w on w.id = coalesce(s.vehicle_id, b.quote_vehicle_id)
left join public.zones z on z.id = coalesce(s.zone_id, c.zone_id)
left join public.receivables r on r.sale_id = s.id
left join public.profiles u on u.id = coalesce(b.quote_user_id, s.user_id);

grant select on public.orders to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Lecturas del portal
-- ----------------------------------------------------------------------------

-- Directorio: todos los clientes activos con lo que el vendedor necesita para
-- decidir a quién atiende (saldo, vencido, última compra y si ya hay un pedido
-- esperando confirmación, para no levantarlo dos veces).
create or replace function public.portal_customers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('portal.pedidos');

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'folio', c.folio,
      'name', c.name,
      'contact_name', c.contact_name,
      'phone', c.phone,
      'address', c.address,
      'maps_url', c.maps_url,
      'zone_id', c.zone_id,
      'zone', z.name,
      'customer_type', t.name,
      'image_path', c.image_path,
      'credit_limit', c.credit_limit,
      'credit_days', c.credit_days,
      'balance', coalesce(b.balance, 0),
      'overdue', coalesce(b.overdue_balance, 0),
      'last_sale_date', ls.last_date,
      'pending_orders', coalesce(po.n, 0)
    ) order by lower(c.name)), '[]'::jsonb)
    from public.customers c
    join public.customer_types t on t.id = c.customer_type_id
    left join public.zones z on z.id = c.zone_id
    left join public.customer_balances b on b.customer_id = c.id
    left join lateral (
      select max(s.date) as last_date
      from public.sales s
      where s.customer_id = c.id and s.status = 'activa'
    ) ls on true
    left join lateral (
      select count(*) as n
      from public.quotes q
      where q.customer_id = c.id
        and q.ordered_at is not null
        and q.sale_id is null
        and q.status::text in ('borrador', 'enviada')
    ) po on true
    where c.is_active
  );
end;
$$;

-- Ficha del cliente en el portal: datos de contacto, direcciones, saldo con
-- lo que vence y sus pedidos (de quien sea), los abiertos primero.
create or replace function public.portal_customer(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('portal.pedidos');

  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'customer', (
      select jsonb_build_object(
        'id', c.id,
        'folio', c.folio,
        'name', c.name,
        'contact_name', c.contact_name,
        'phone', c.phone,
        'email', c.email,
        'address', c.address,
        'postal_code', c.postal_code,
        'maps_url', c.maps_url,
        'zone_id', c.zone_id,
        'zone', z.name,
        'customer_type', t.name,
        'branch', c.branch,
        'image_path', c.image_path,
        'is_active', c.is_active,
        'credit_limit', c.credit_limit,
        'credit_days', c.credit_days,
        'created_at', c.created_at
      )
      from public.customers c
      join public.customer_types t on t.id = c.customer_type_id
      left join public.zones z on z.id = c.zone_id
      where c.id = p_customer_id
    ),
    'balance', (
      select coalesce(sum(r.balance), 0) from public.receivables r
      where r.customer_id = p_customer_id and r.balance > 0
    ),
    'overdue', (
      select coalesce(sum(r.overdue_amount), 0) from public.receivables r
      where r.customer_id = p_customer_id and r.balance > 0
    ),
    'receivables', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'sale_id', r.sale_id,
        'quote_id', s.quote_id,
        'folio', r.folio,
        'date', r.date,
        'total', r.total,
        'paid_amount', r.paid_amount,
        'balance', r.balance,
        'due_date', r.due_date,
        'next_due_date', r.next_due_date,
        'next_due_amount', r.next_due_amount,
        'overdue_amount', r.overdue_amount,
        'days_late', r.days_late,
        'pending_payment', r.pending_payment
      ) order by r.date, r.folio), '[]'::jsonb)
      from public.receivables r
      join public.sales s on s.id = r.sale_id
      where r.customer_id = p_customer_id and r.balance > 0
    ),
    'addresses', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id,
        'label', a.label,
        'address', a.address,
        'delivery_references', a.delivery_references,
        'location', a.location,
        'zone_id', a.zone_id,
        'zone', z.name,
        'postal_code', a.postal_code,
        'is_default', a.is_default,
        'lat', a.lat,
        'lng', a.lng
      ) order by a.is_default desc, lower(a.label)), '[]'::jsonb)
      from public.customer_addresses a
      left join public.zones z on z.id = a.zone_id
      where a.customer_id = p_customer_id and a.is_active
    ),
    -- El renglón completo de `orders` (la app lo lee igual que en Pedidos) y
    -- el token de la página pública de su cotización.
    'orders', (
      select coalesce(jsonb_agg(t.j order by t.is_open desc, t.created_at desc), '[]'::jsonb)
      from (
        select
          to_jsonb(o) || jsonb_build_object('public_token', q.public_token) as j,
          o.stage in ('cotizacion', 'pedido', 'confirmado', 'por_entregar', 'por_cobrar') as is_open,
          o.created_at
        from public.orders o
        left join public.quotes q on q.id = o.quote_id
        where o.customer_id = p_customer_id
        order by is_open desc, o.created_at desc
        limit 30
      ) t
    )
  );
end;
$$;

-- Catálogo activo con el precio de ese cliente (`resolve_price`, la única
-- fuente del precio; sin cliente, el de lista) y si alcanza para UNA de cada
-- presentación en las bodegas activas. Ni costo ni cantidad.
create or replace function public.portal_catalog(p_customer_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('portal.pedidos');

  if p_customer_id is not null
     and not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'base_unit', p.base_unit,
      'image_path', p.image_path,
      'presentations', pres.items
    ) order by lower(p.name)), '[]'::jsonb)
    from public.products p
    left join lateral (
      select coalesce(sum(m.qty_base), 0) as qty
      from public.inventory_movements m
      join public.warehouses w on w.id = m.warehouse_id
      where m.product_id = p.id and w.kind = 'bodega' and w.is_active
    ) st on true
    cross join lateral (
      select jsonb_agg(jsonb_build_object(
        'id', pp.id,
        'name', pp.name,
        'factor', pp.factor,
        'image_path', pp.image_path,
        'is_default', pp.is_default,
        'price', r.price,
        'source', r.source,
        'available', st.qty >= pp.factor
      ) order by pp.factor, lower(pp.name)) as items
      from public.product_presentations pp
      cross join lateral public.resolve_price(p_customer_id, pp.id, 1) r
      where pp.product_id = p.id and pp.is_active and pp.deleted_at is null
    ) pres
    where p.is_active and pres.items is not null
  );
end;
$$;

-- «Mis pedidos»: lo que levantó el vendedor. Lo abierto (cotizaciones,
-- pedidos por confirmar y lo confirmado que no llega) siempre; lo demás, si
-- cae en el periodo.
create or replace function public.portal_orders(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('portal.pedidos');

  return (
    select coalesce(jsonb_agg(
      to_jsonb(o) || jsonb_build_object('public_token', q.public_token)
      order by o.created_at desc
    ), '[]'::jsonb)
    from public.orders o
    join public.quotes q on q.id = o.quote_id
    where q.user_id = auth.uid()
      and (
        o.stage in ('cotizacion', 'pedido', 'confirmado', 'por_entregar')
        or o.date between p_from and p_to
      )
  );
end;
$$;

-- Un pedido completo para el portal: el renglón de `orders`, sus productos
-- (los de la venta si ya se confirmó; si no, los de la cotización), la
-- entrega y lo cobrado. Acepta el id del pedido, de la cotización o de la
-- venta, como `?ver=` en Pedidos.
create or replace function public.portal_order(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_quote  public.quotes%rowtype;
  v_sale   public.sales%rowtype;
  v_lines  jsonb;
begin
  perform public.assert_permission('portal.pedidos');

  select * into v_order
  from public.orders o
  where o.id = p_id or o.quote_id = p_id or o.sale_id = p_id
  order by (o.id = p_id) desc
  limit 1;
  if v_order.id is null then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  if v_order.quote_id is not null then
    select * into v_quote from public.quotes where id = v_order.quote_id;
  end if;
  if v_order.sale_id is not null then
    select * into v_sale from public.sales where id = v_order.sale_id;
  end if;

  if v_sale.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'presentation_id', pp.id,
      'product_name', pr.name,
      'presentation_name', pp.name,
      'base_unit', pr.base_unit,
      'factor', sl.factor,
      'qty', sl.qty,
      'unit_price', sl.unit_price,
      'line_discount_pct', sl.line_discount_pct,
      'subtotal', sl.subtotal,
      'image_path', coalesce(pp.image_path, pr.image_path)
    ) order by sl.sort_order), '[]'::jsonb)
    into v_lines
    from public.sale_lines sl
    join public.product_presentations pp on pp.id = sl.presentation_id
    join public.products pr on pr.id = sl.product_id
    where sl.sale_id = v_sale.id;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'presentation_id', pp.id,
      'product_name', pr.name,
      'presentation_name', pp.name,
      'base_unit', pr.base_unit,
      'factor', pp.factor,
      'qty', ql.qty,
      'unit_price', ql.unit_price,
      'line_discount_pct', ql.line_discount_pct,
      'subtotal', ql.subtotal,
      'image_path', coalesce(pp.image_path, pr.image_path)
    ) order by ql.sort_order), '[]'::jsonb)
    into v_lines
    from public.quote_lines ql
    join public.product_presentations pp on pp.id = ql.presentation_id
    join public.products pr on pr.id = ql.product_id
    where ql.quote_id = v_quote.id;
  end if;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'lines', coalesce(v_lines, '[]'::jsonb),
    'quote', case when v_quote.id is null then null else jsonb_build_object(
      'id', v_quote.id,
      'folio', v_quote.folio,
      'status', v_quote.status,
      'date', v_quote.date,
      'valid_until', v_quote.valid_until,
      'public_token', v_quote.public_token,
      'notes', v_quote.notes,
      'proposed_payment', v_quote.proposed_payment,
      'subtotal', v_quote.subtotal,
      'global_discount', v_quote.global_discount,
      'total', v_quote.total,
      'delivery_kind', v_quote.delivery_kind,
      'delivery_date', v_quote.delivery_date,
      'delivery_address_id', v_quote.delivery_address_id,
      'delivery_zone_id', v_quote.delivery_zone_id,
      'address', v_quote.address,
      'delivery_references', v_quote.delivery_references,
      'location', v_quote.location,
      'ordered_at', v_quote.ordered_at,
      'mine', coalesce(v_quote.user_id = auth.uid(), false),
      'editable', coalesce(
        v_quote.user_id = auth.uid()
        and v_quote.sale_id is null
        and v_quote.status::text in ('borrador', 'enviada'),
        false
      )
    ) end,
    'sale', case when v_sale.id is null then null else jsonb_build_object(
      'id', v_sale.id,
      'folio', v_sale.folio,
      'date', v_sale.date,
      'status', v_sale.status,
      'subtotal', v_sale.subtotal,
      'global_discount', v_sale.global_discount,
      'total', v_sale.total,
      'paid_amount', v_sale.paid_amount,
      'payment_method', v_sale.payment_method,
      'pending_payment', v_sale.pending_payment,
      'due_date', v_sale.due_date,
      'delivery_kind', v_sale.delivery_kind,
      'delivery_status', v_sale.delivery_status,
      'delivery_date', v_sale.delivery_date,
      'delivered_at', v_sale.delivered_at,
      'delivery_received_by', v_sale.delivery_received_by,
      'delivery_address', v_sale.delivery_address,
      'delivery_references', v_sale.delivery_references,
      'delivery_location', v_sale.delivery_location,
      'notes', v_sale.notes
    ) end
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Escrituras del portal
-- ----------------------------------------------------------------------------

-- payload: id? (una cotización suya y abierta), customer_id, lines
-- [{presentation_id, qty}], notes?, proposed_payment?, ordered? y la entrega
-- del payload de save_quote_internal (delivery_kind, delivery_date,
-- delivery_address_id o address / delivery_references / location con
-- delivery_zone_id y save_address_label). La fecha es hoy (guardar vuelve a
-- poner los precios de hoy), la vigencia la de siempre y la camioneta la
-- decide la oficina. Precios a mano y descuentos no viajan.
--
-- `ordered` = el cliente lo pidió: exige cómo se entrega y, a domicilio,
-- fecha y dirección. Un pedido sigue siendo pedido al editarlo; para
-- retirarlo está portal_mark_quote_lost.
create or replace function public.portal_save_quote(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id        uuid;
  v_existing  public.quotes%rowtype;
  v_ordered   boolean;
  v_kind      text;
  v_lines     jsonb;
  v_result    jsonb;
  v_customer  text;
  v_action    text;
begin
  perform public.assert_permission('portal.pedidos');

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    v_id := nullif(payload ->> 'id', '')::uuid;
    v_ordered := coalesce(nullif(payload ->> 'ordered', '')::boolean, false);
  exception when others then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end;
  v_kind := nullif(payload ->> 'delivery_kind', '');

  if v_id is not null then
    select * into v_existing from public.quotes where id = v_id for update;
    if not found then
      raise exception 'quote_not_found' using errcode = 'P0001';
    end if;
    if v_existing.user_id is distinct from auth.uid() then
      raise exception 'quote_not_owned' using errcode = 'P0001';
    end if;
    if v_existing.status::text not in ('borrador', 'enviada') or v_existing.sale_id is not null then
      raise exception 'quote_not_editable' using errcode = 'P0001';
    end if;
    v_ordered := v_ordered or v_existing.ordered_at is not null;
  end if;

  if v_ordered then
    if v_kind is null then
      raise exception 'delivery_kind_required' using errcode = 'P0001';
    end if;
    if v_kind = 'domicilio' then
      if nullif(payload ->> 'delivery_date', '') is null then
        raise exception 'delivery_date_required' using errcode = 'P0001';
      end if;
      if nullif(payload ->> 'delivery_address_id', '') is null
         and nullif(btrim(coalesce(payload ->> 'address', '')), '') is null
         and nullif(btrim(coalesce(payload ->> 'location', '')), '') is null then
        raise exception 'delivery_address_required' using errcode = 'P0001';
      end if;
    end if;
  end if;

  -- Solo presentación y cantidad, en el orden en que llegaron.
  select coalesce(jsonb_agg(jsonb_build_object(
           'presentation_id', e.l ->> 'presentation_id',
           'qty', e.l ->> 'qty'
         ) order by e.n), '[]'::jsonb)
  into v_lines
  from jsonb_array_elements(
    case when jsonb_typeof(payload -> 'lines') = 'array' then payload -> 'lines'
         else '[]'::jsonb end
  ) with ordinality as e(l, n);

  v_result := public.save_quote_internal(jsonb_build_object(
    'id', v_id,
    'customer_id', payload ->> 'customer_id',
    'date', public.business_today(),
    'valid_until', null,
    'proposed_payment', nullif(payload ->> 'proposed_payment', ''),
    'global_discount', 0,
    'notes', payload ->> 'notes',
    'lines', v_lines,
    'delivery_kind', v_kind,
    'vehicle_id', v_existing.vehicle_id,
    'delivery_date', payload ->> 'delivery_date',
    'delivery_address_id', payload ->> 'delivery_address_id',
    'address', payload ->> 'address',
    'delivery_references', payload ->> 'delivery_references',
    'location', payload ->> 'location',
    'delivery_zone_id', payload ->> 'delivery_zone_id',
    'save_address_label', payload ->> 'save_address_label'
  ), false);
  v_id := (v_result ->> 'quote_id')::uuid;

  if v_ordered and v_existing.ordered_at is null then
    update public.quotes set ordered_at = now(), ordered_by = auth.uid() where id = v_id;
    v_action := 'cotizacion.pedida';
  elsif v_existing.id is null then
    v_action := 'cotizacion.creada';
  else
    v_action := 'cotizacion.editada';
  end if;

  select c.name into v_customer
  from public.quotes q join public.customers c on c.id = q.customer_id
  where q.id = v_id;
  perform public.log_activity(
    v_action, 'quote', v_id::text,
    jsonb_build_object(
      'folio', v_result ->> 'folio', 'name', v_customer,
      'lines', jsonb_array_length(v_lines), 'total', (v_result ->> 'total')::numeric,
      'origin', 'portal'
    )
  );

  return v_result || jsonb_build_object('ordered', v_ordered);
end;
$$;

-- Compartir una cotización suya en borrador la marca como enviada. Compartir
-- una de la oficina no le cambia el estado.
create or replace function public.portal_mark_quote_sent(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes%rowtype;
begin
  perform public.assert_permission('portal.pedidos');

  select * into v_quote from public.quotes where id = p_id;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.user_id is distinct from auth.uid() or v_quote.status::text <> 'borrador' then
    return;
  end if;

  update public.quotes set status = 'enviada' where id = p_id;
  perform public.log_activity(
    'cotizacion.enviada', 'quote', p_id::text,
    jsonb_build_object('folio', v_quote.folio, 'total', v_quote.total, 'origin', 'portal')
  );
end;
$$;

-- «Cancelar pedido» / «El cliente no la quiso»: lo mismo que mark_quote_lost
-- (0016), solo sobre una cotización suya y abierta.
create or replace function public.portal_mark_quote_lost(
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
  perform public.assert_permission('portal.pedidos');

  select * into v_quote from public.quotes where id = p_id for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.user_id is distinct from auth.uid() then
    raise exception 'quote_not_owned' using errcode = 'P0001';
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
      'reason', p_reason, 'notes', v_notes, 'origin', 'portal'
    )
  );
end;
$$;

-- Dígitos de un teléfono sin el 52 (o 521) de México, como `phoneDigits`
-- (lib/customers/phone.ts).
create or replace function public.phone_digits(p_phone text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when length(d) = 13 and d like '521%' then substr(d, 4)
    when length(d) = 12 and d like '52%' then substr(d, 3)
    else d
  end
  from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) t;
$$;

-- Alta rápida desde el portal: negocio, encargado, teléfono, tipo (sin él, el
-- «general»), zona y dirección (el trigger de la 0013 la vuelve su dirección
-- principal). Sin crédito: eso lo decide la oficina. Un teléfono que ya es de
-- otro cliente activo no da de alta un repetido (`duplicate_phone`, con el
-- nombre en detail).
create or replace function public.portal_create_customer(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name     text := nullif(btrim(coalesce(payload ->> 'name', '')), '');
  v_contact  text := nullif(btrim(coalesce(payload ->> 'contact_name', '')), '');
  v_phone    text := nullif(btrim(coalesce(payload ->> 'phone', '')), '');
  v_address  text := nullif(btrim(coalesce(payload ->> 'address', '')), '');
  v_maps     text := nullif(btrim(coalesce(payload ->> 'maps_url', '')), '');
  v_postal   text := nullif(btrim(coalesce(payload ->> 'postal_code', '')), '');
  v_zone     uuid;
  v_type     uuid;
  v_digits   text;
  v_dup      text;
  v_row      public.customers%rowtype;
begin
  perform public.assert_permission('portal.clientes');

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid_customer_name' using errcode = 'P0001';
  end if;
  if v_postal is not null and v_postal !~ '^[0-9]{5}$' then
    raise exception 'invalid_postal_code' using errcode = 'P0001';
  end if;

  begin
    v_zone := nullif(payload ->> 'zone_id', '')::uuid;
  exception when others then
    raise exception 'zone_not_found' using errcode = 'P0001';
  end;
  if v_zone is not null and not exists (
    select 1 from public.zones where id = v_zone and is_active
  ) then
    raise exception 'zone_not_found' using errcode = 'P0001';
  end if;

  begin
    v_type := nullif(payload ->> 'customer_type_id', '')::uuid;
  exception when others then
    raise exception 'customer_type_not_found' using errcode = 'P0001';
  end;
  if v_type is null then
    select t.id into v_type
    from public.customer_types t
    where t.is_active
    order by (t.name ilike '%general%') desc, lower(t.name)
    limit 1;
  end if;
  if v_type is null or not exists (
    select 1 from public.customer_types where id = v_type and is_active
  ) then
    raise exception 'customer_type_not_found' using errcode = 'P0001';
  end if;

  v_digits := public.phone_digits(v_phone);
  if char_length(v_digits) >= 7 then
    select c.name into v_dup
    from public.customers c
    where c.is_active and public.phone_digits(c.phone) = v_digits
    limit 1;
    if v_dup is not null then
      raise exception 'duplicate_phone' using errcode = 'P0001', detail = v_dup;
    end if;
  end if;

  insert into public.customers (
    folio, name, contact_name, phone, address, maps_url, postal_code, zone_id, customer_type_id
  ) values (
    '', v_name, v_contact, v_phone, v_address, v_maps, v_postal, v_zone, v_type
  )
  returning * into v_row;

  perform public.log_activity(
    'cliente.creado', 'customer', v_row.id::text,
    jsonb_build_object('name', v_row.name, 'folio', v_row.folio, 'origin', 'portal')
  );

  return jsonb_build_object('id', v_row.id, 'folio', v_row.folio, 'name', v_row.name);
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Tablero de Inicio: el bloque del vendedor
-- ----------------------------------------------------------------------------

-- Igual que en la 0021 más:
--   · sales.pending_orders: pedidos de vendedores que esperan confirmación
--     (el aviso de «Por cerrar» es para quien puede confirmar).
--   · seller (con `portal.pedidos`): lo que vendió en el mes (ventas activas
--     que nacieron de sus cotizaciones), sus pedidos por confirmar, sus
--     cotizaciones abiertas, lo confirmado que no se ha entregado y sus seis
--     últimos pedidos.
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
  v_purchases  jsonb;
  v_seller     jsonb;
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
      ),
      'pending_orders', (
        select count(*) from public.quotes q
        where q.ordered_at is not null
          and q.sale_id is null
          and q.status::text in ('borrador', 'enviada')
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
        select coalesce(sum(balance), 0) from public.receivables
        where balance > 0 and days_late > 0),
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

  -- Compras del mes, las últimas y los costos que todavía no se trasladan a
  -- los precios (el aviso es para quien tenga `precios.editar`).
  if public.has_permission('compras.ver') then
    select jsonb_build_object(
      'month_total', coalesce(sum(p.total), 0),
      'month_count', count(*)
    )
    into v_purchases
    from public.purchases p
    where p.date between v_month and v_today;

    v_purchases := v_purchases || jsonb_build_object(
      'pending_costs', (select count(*) from public.presentation_cost_changes where pending),
      'latest', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
        from (
          select p.id, p.folio, s.name as supplier, p.total, p.date, p.created_at
          from public.purchases p
          join public.suppliers s on s.id = p.supplier_id
          order by p.created_at desc
          limit 6
        ) t
      )
    );
  end if;

  if public.has_permission('portal.pedidos') then
    select jsonb_build_object(
      'month_total', coalesce(sum(s.total), 0),
      'month_count', count(*)
    )
    into v_seller
    from public.sales s
    join public.quotes q on q.id = s.quote_id
    where q.user_id = auth.uid()
      and s.status = 'activa'
      and s.date between v_month and v_today;

    v_seller := v_seller || jsonb_build_object(
      'to_confirm', (
        select count(*) from public.quotes q
        where q.user_id = auth.uid()
          and q.ordered_at is not null
          and q.sale_id is null
          and q.status::text in ('borrador', 'enviada')
      ),
      'open_quotes', (
        select count(*) from public.quotes q
        where q.user_id = auth.uid()
          and q.ordered_at is null
          and q.sale_id is null
          and q.status::text in ('borrador', 'enviada')
          and q.valid_until >= v_today
      ),
      'to_deliver', (
        select count(*) from public.sales s
        join public.quotes q on q.id = s.quote_id
        where q.user_id = auth.uid()
          and s.status = 'activa'
          and s.delivery_status <> 'entregada'
      ),
      'latest', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
        from (
          select o.id, o.quote_folio, o.sale_folio, o.customer_name as customer, o.total,
                 o.stage, o.date, o.created_at, o.delivery_kind, o.delivery_status,
                 o.delivery_date
          from public.orders o
          join public.quotes q on q.id = o.quote_id
          where q.user_id = auth.uid()
          order by o.created_at desc
          limit 6
        ) t
      )
    );
  end if;

  return jsonb_build_object(
    'today', v_today, 'sales', v_sales, 'finance', v_finance, 'inventory', v_inventory,
    'cash', v_cash, 'purchases', v_purchases, 'seller', v_seller
  );
end;
$$;
