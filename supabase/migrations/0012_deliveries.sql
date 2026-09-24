-- ============================================================================
-- LA YEMA · 0012 · Entregas (22/09/2026)
-- ============================================================================
-- Se vende SIEMPRE desde un almacén de tipo bodega; el inventario se descuenta
-- al vender, como antes. Las camionetas dejan de tener inventario: son
-- unidades de reparto que llevan lo ya vendido.
--
--   · Cada venta dice cómo se entrega (`delivery_kind`): «mostrador» (se la
--     lleva el cliente; queda entregada al registrarla) o «domicilio» (con una
--     camioneta, fecha de entrega y dirección; queda «por entregar»).
--   · La hoja de carga de una camioneta es la suma de sus ventas por entregar
--     de un día (se arma en la app con estas columnas).
--   · `set_sale_delivered` marca o desmarca la entrega (`entregas.marcar`);
--     `update_sale_delivery` cambia camioneta, fecha o dirección mientras no se
--     entregue (`ventas.modificar`).
--   · Un almacén de tipo vehículo ya no recibe entradas de inventario (compra,
--     ajuste o traslado); solo puede vaciarse. Las ventas viejas que salieron
--     de una camioneta conservan sus movimientos (cancelarlas regresa ahí).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

create type public.delivery_kind as enum ('mostrador', 'domicilio');
create type public.delivery_status as enum ('por_entregar', 'entregada');

alter table public.sales
  add column delivery_kind        public.delivery_kind not null default 'mostrador',
  add column delivery_status      public.delivery_status not null default 'entregada',
  add column vehicle_id           uuid references public.warehouses (id) on delete restrict,
  add column delivery_date        date,
  add column delivery_address     text,
  add column delivery_references  text,
  add column delivery_location    text,
  add column delivered_at         timestamptz,
  add column delivered_by         uuid references public.profiles (id) on delete set null,
  add constraint sales_delivery_vehicle check (
    delivery_kind = 'mostrador' or (vehicle_id is not null and delivery_date is not null)
  );

-- Lo que ya existe se entregó en mostrador.
update public.sales set delivered_at = created_at, delivered_by = user_id;

create index sales_delivery_idx on public.sales (delivery_date, vehicle_id)
  where delivery_kind = 'domicilio' and status = 'activa';

insert into public.permissions (key, module, action, label, sort_order) values
  ('entregas.ver',    'entregas', 'ver',    'Ver entregas y hojas de carga', 150),
  ('entregas.marcar', 'entregas', 'marcar', 'Marcar ventas como entregadas', 151)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array['entregas.ver', 'entregas.marcar']) as k
where r.code in ('admin', 'empleado')
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 2. Las camionetas no guardan inventario
-- ----------------------------------------------------------------------------

create or replace function public.block_vehicle_stock()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.qty_base > 0
     and coalesce(new.ref_type, '') <> 'sale'
     and exists (select 1 from public.warehouses w where w.id = new.warehouse_id and w.kind = 'vehiculo')
  then
    raise exception 'vehicle_no_stock' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger inventory_movements_block_vehicle
  before insert on public.inventory_movements
  for each row execute function public.block_vehicle_stock();

-- ----------------------------------------------------------------------------
-- 3. Entrega de una venta nueva
-- ----------------------------------------------------------------------------

-- Valida y guarda cómo se entrega una venta recién creada. Quien llama ya
-- validó el permiso de vender. p_header: { delivery_kind?, vehicle_id?,
-- delivery_date?, delivery_address?, delivery_references?, delivery_location? }.
-- Sin delivery_kind = mostrador (lo de siempre). p_new: venta recién creada
-- (solo entonces se exige que haya salido de una bodega).
create or replace function public.apply_sale_delivery(
  p_sale_id uuid,
  p_header jsonb,
  p_new boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale     public.sales%rowtype;
  v_kind     public.delivery_kind;
  v_vehicle  public.warehouses%rowtype;
  v_date     date;
begin
  select * into v_sale from public.sales where id = p_sale_id;

  if p_new and exists (
    select 1 from public.warehouses w where w.id = v_sale.warehouse_id and w.kind <> 'bodega'
  ) then
    raise exception 'warehouse_not_sellable' using errcode = 'P0001';
  end if;

  begin
    v_kind := coalesce(nullif(p_header ->> 'delivery_kind', ''), 'mostrador')::public.delivery_kind;
  exception when others then
    raise exception 'invalid_delivery_kind' using errcode = 'P0001';
  end;

  if v_kind = 'mostrador' then
    update public.sales
    set delivery_kind = 'mostrador', delivery_status = 'entregada', vehicle_id = null,
        delivery_date = null, delivered_at = now(), delivered_by = auth.uid()
    where id = p_sale_id;
    return;
  end if;

  begin
    select * into v_vehicle from public.warehouses where id = nullif(p_header ->> 'vehicle_id', '')::uuid;
  exception when others then
    raise exception 'vehicle_not_found' using errcode = 'P0001';
  end;
  if v_vehicle.id is null then
    raise exception 'vehicle_required' using errcode = 'P0001';
  end if;
  if not v_vehicle.is_active or v_vehicle.kind <> 'vehiculo' then
    raise exception 'vehicle_not_found' using errcode = 'P0001';
  end if;

  begin
    v_date := coalesce(nullif(p_header ->> 'delivery_date', '')::date, v_sale.date);
  exception when others then
    raise exception 'invalid_delivery_date' using errcode = 'P0001';
  end;
  if v_date < v_sale.date then
    raise exception 'invalid_delivery_date' using errcode = 'P0001';
  end if;

  update public.sales
  set delivery_kind = 'domicilio', delivery_status = 'por_entregar', vehicle_id = v_vehicle.id,
      delivery_date = v_date,
      delivery_address = nullif(trim(coalesce(p_header ->> 'delivery_address', '')), ''),
      delivery_references = nullif(trim(coalesce(p_header ->> 'delivery_references', '')), ''),
      delivery_location = nullif(trim(coalesce(p_header ->> 'delivery_location', '')), ''),
      delivered_at = null, delivered_by = null
  where id = p_sale_id;
end;
$$;

revoke execute on function public.apply_sale_delivery(uuid, jsonb, boolean)
  from public, anon, authenticated;

-- Igual que en la 0008, más la entrega.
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
  perform public.apply_sale_delivery((v_result ->> 'sale_id')::uuid, payload);

  perform public.log_activity(
    'venta.registrada', 'sale', v_result ->> 'sale_id',
    jsonb_build_object(
      'folio', v_result ->> 'folio', 'name', v_result ->> 'customer',
      'warehouse', v_result ->> 'warehouse', 'total', v_result -> 'total',
      'balance', v_result -> 'balance', 'payment_method', payload ->> 'payment_method',
      'delivery_kind', coalesce(nullif(payload ->> 'delivery_kind', ''), 'mostrador')
    )
  );
  return v_result;
end;
$$;

-- Igual que en la 0008, más la entrega: sin datos en p_payment toma la
-- dirección, referencias y ubicación de la cotización.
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
  v_quote   public.quotes%rowtype;
  v_lines   jsonb;
  v_result  jsonb;
  v_payment jsonb := coalesce(p_payment, '{}'::jsonb);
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
    v_payment - 'date' || jsonb_build_object(
      'customer_id', v_quote.customer_id,
      'warehouse_id', p_warehouse_id,
      'global_discount', v_quote.global_discount,
      'quote_id', v_quote.id,
      'notes', coalesce(nullif(trim(coalesce(v_payment ->> 'notes', '')), ''), v_quote.notes)
    ),
    v_lines
  );
  perform public.apply_sale_delivery(
    (v_result ->> 'sale_id')::uuid,
    v_payment || jsonb_build_object(
      'delivery_address', coalesce(nullif(v_payment ->> 'delivery_address', ''), v_quote.address),
      'delivery_references',
        coalesce(nullif(v_payment ->> 'delivery_references', ''), v_quote.delivery_references),
      'delivery_location', coalesce(nullif(v_payment ->> 'delivery_location', ''), v_quote.location)
    )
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

-- ----------------------------------------------------------------------------
-- 4. Marcar la entrega y cambiarla
-- ----------------------------------------------------------------------------

-- Marca (o desmarca) como entregada una venta a domicilio activa.
create or replace function public.set_sale_delivered(
  p_sale_id uuid,
  p_delivered boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_customer  text;
  v_vehicle   text;
begin
  perform public.assert_permission('entregas.marcar');

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if v_sale.delivery_kind <> 'domicilio' then
    raise exception 'sale_not_delivery' using errcode = 'P0001';
  end if;

  if coalesce(p_delivered, true) then
    if v_sale.delivery_status = 'entregada' then
      raise exception 'sale_already_delivered' using errcode = 'P0001';
    end if;
    update public.sales
    set delivery_status = 'entregada', delivered_at = now(), delivered_by = auth.uid()
    where id = v_sale.id;
  else
    if v_sale.delivery_status = 'por_entregar' then
      return;
    end if;
    update public.sales
    set delivery_status = 'por_entregar', delivered_at = null, delivered_by = null
    where id = v_sale.id;
  end if;

  select name into v_customer from public.customers where id = v_sale.customer_id;
  select name into v_vehicle from public.warehouses where id = v_sale.vehicle_id;
  perform public.log_activity(
    case when coalesce(p_delivered, true) then 'entrega.marcada' else 'entrega.desmarcada' end,
    'sale', v_sale.id::text,
    jsonb_build_object('folio', v_sale.folio, 'name', v_customer, 'vehicle', v_vehicle)
  );
end;
$$;

-- Cambia cómo se entrega una venta activa que todavía no se entrega.
-- payload: mismos campos que apply_sale_delivery.
create or replace function public.update_sale_delivery(p_sale_id uuid, payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_customer  text;
begin
  perform public.assert_permission('ventas.modificar');

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.status = 'cancelada' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if v_sale.delivery_kind = 'domicilio' and v_sale.delivery_status = 'entregada' then
    raise exception 'sale_already_delivered' using errcode = 'P0001';
  end if;

  perform public.apply_sale_delivery(v_sale.id, coalesce(payload, '{}'::jsonb), false);

  select name into v_customer from public.customers where id = v_sale.customer_id;
  perform public.log_activity(
    'entrega.modificada', 'sale', v_sale.id::text,
    jsonb_build_object(
      'folio', v_sale.folio, 'name', v_customer,
      'delivery_kind', coalesce(nullif(payload ->> 'delivery_kind', ''), 'mostrador'),
      'delivery_date', payload ->> 'delivery_date'
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Quien reparte lee lo que entrega
-- ----------------------------------------------------------------------------

-- Igual que en la 0008, más `entregas.ver` (la hoja de carga necesita ventas,
-- líneas, pagos para saber qué cobrar, clientes y productos).
drop policy sales_select on public.sales;
create policy sales_select on public.sales
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver']));

drop policy sale_lines_select on public.sale_lines;
create policy sale_lines_select on public.sale_lines
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver']));

drop policy payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated
  using (public.has_any_permission(array['ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver']));

drop policy customers_select on public.customers;
create policy customers_select on public.customers
  for select to authenticated
  using (public.has_any_permission(array[
    'clientes.ver', 'cotizaciones.ver', 'ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver'
  ]));

drop policy products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (public.has_any_permission(array[
    'productos.ver', 'inventario.ver', 'compras.ver', 'cotizaciones.ver', 'precios.ver',
    'ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver'
  ]));

drop policy product_presentations_select on public.product_presentations;
create policy product_presentations_select on public.product_presentations
  for select to authenticated
  using (public.has_any_permission(array[
    'productos.ver', 'inventario.ver', 'compras.ver', 'cotizaciones.ver', 'precios.ver',
    'ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver'
  ]));
