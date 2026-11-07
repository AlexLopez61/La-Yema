-- ============================================================================
-- LA YEMA · 0034 · Pedidos por asignar: el repartidor se elige en Entregas (04/11/2026)
-- ============================================================================
-- Pedido de Alex: al crear un pedido a domicilio ya no se elige quién lo
-- entrega, solo el DÍA de la entrega (y la dirección). La oficina reparte
-- después desde Entregas › Por asignar, un buzón con los pedidos que esperan
-- repartidor.
--
--   · `sales.vehicle_id` queda en null hasta que se asigna (una venta a
--     domicilio sin camioneta está «por asignar»). El tablero y «Mi ruta»
--     siguen mostrando solo lo asignado (`delivery_board` ya filtra por
--     camioneta).
--   · `apply_sale_delivery`: la camioneta es opcional; si se manda se valida.
--     Al editar una venta sin la llave `vehicle_id`, conserva la que tenía.
--   · `assign_deliveries(ventas[], camioneta, día?)` (`entregas.despachar`):
--     asigna (o regresa al buzón, con null) uno o varios pedidos por entregar
--     y, opcionalmente, les cambia el día. Deja «asignada» en el historial de
--     la parada y `entrega.asignada` en la bitácora de cada venta.
--   · `delivery_orders()` (`entregas.ver` o `entregas.despachar`): los pedidos
--     a domicilio por entregar, asignados o no, con lo que hace falta para
--     repartirlos, las camionetas activas con su conductor y el conductor de
--     cada ruta ya creada de hoy en adelante.
--   · Operar una parada sin camioneta (en camino, entregar, cobrar) lanza
--     `delivery_not_assigned`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

-- A domicilio siempre lleva día; la camioneta puede esperar (por asignar).
alter table public.sales drop constraint sales_delivery_vehicle;
alter table public.sales add constraint sales_delivery_vehicle check (
  delivery_kind = 'mostrador' or delivery_date is not null
);

alter table public.delivery_events drop constraint delivery_events_kind;
alter table public.delivery_events add constraint delivery_events_kind check (
  kind in (
    'en_camino', 'entregada', 'no_entregada', 'por_entregar', 'reprogramada', 'cobro', 'asignada'
  )
);

create index sales_unassigned_idx on public.sales (delivery_date)
  where delivery_kind = 'domicilio' and vehicle_id is null and status = 'activa';

-- ----------------------------------------------------------------------------
-- 2. La entrega de una venta: la camioneta es opcional
-- ----------------------------------------------------------------------------

-- Igual que en la 0013, salvo la camioneta: sin ella la venta queda por
-- asignar; con la llave `vehicle_id` se valida (null = por asignar) y sin la
-- llave, al editar (p_new = false), se conserva la que tenía.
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
  v_sale        public.sales%rowtype;
  v_kind        public.delivery_kind;
  v_vehicle     public.warehouses%rowtype;
  v_vehicle_id  uuid;
  v_date        date;
  v_addr        public.customer_addresses%rowtype;
  v_addr_id     uuid;
  v_address     text := nullif(trim(coalesce(p_header ->> 'delivery_address', '')), '');
  v_refs        text := nullif(trim(coalesce(p_header ->> 'delivery_references', '')), '');
  v_location    text := nullif(trim(coalesce(p_header ->> 'delivery_location', '')), '');
  v_zone        uuid;
  v_label       text := nullif(trim(coalesce(p_header ->> 'save_address_label', '')), '');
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
        delivery_date = null, delivery_address_id = null, delivered_at = now(),
        delivered_by = auth.uid()
    where id = p_sale_id;
    return;
  end if;

  if p_header ? 'vehicle_id' then
    begin
      v_vehicle_id := nullif(p_header ->> 'vehicle_id', '')::uuid;
    exception when others then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end;
  elsif not p_new then
    v_vehicle_id := v_sale.vehicle_id;
  end if;
  if v_vehicle_id is not null then
    select * into v_vehicle from public.warehouses where id = v_vehicle_id;
    if v_vehicle.id is null or not v_vehicle.is_active or v_vehicle.kind <> 'vehiculo' then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end if;
  end if;

  begin
    v_date := coalesce(nullif(p_header ->> 'delivery_date', '')::date, v_sale.date);
  exception when others then
    raise exception 'invalid_delivery_date' using errcode = 'P0001';
  end;
  if v_date < v_sale.date then
    raise exception 'invalid_delivery_date' using errcode = 'P0001';
  end if;

  if nullif(p_header ->> 'delivery_address_id', '') is not null then
    begin
      select * into v_addr
      from public.customer_addresses
      where id = (p_header ->> 'delivery_address_id')::uuid
        and customer_id = v_sale.customer_id and is_active;
    exception when others then
      raise exception 'address_not_found' using errcode = 'P0001';
    end;
    if v_addr.id is null then
      raise exception 'address_not_found' using errcode = 'P0001';
    end if;
  else
    begin
      v_zone := nullif(p_header ->> 'delivery_zone_id', '')::uuid;
    exception when others then
      raise exception 'zone_not_found' using errcode = 'P0001';
    end;
    if v_zone is not null and not exists (select 1 from public.zones where id = v_zone) then
      raise exception 'zone_not_found' using errcode = 'P0001';
    end if;

    if v_address is null and v_location is null then
      -- Sin dirección: la principal del cliente.
      select * into v_addr
      from public.customer_addresses
      where customer_id = v_sale.customer_id and is_default and is_active;
    elsif v_label is not null then
      if char_length(v_label) > 60 then
        raise exception 'invalid_address_label' using errcode = 'P0001';
      end if;
      insert into public.customer_addresses (
        customer_id, label, address, delivery_references, location, zone_id, is_default
      ) values (
        v_sale.customer_id, v_label, v_address, v_refs, v_location, v_zone,
        not exists (
          select 1 from public.customer_addresses
          where customer_id = v_sale.customer_id and is_default and is_active
        )
      )
      returning * into v_addr;
    end if;
  end if;

  if v_addr.id is not null then
    v_addr_id := v_addr.id;
    v_address := v_addr.address;
    v_refs := v_addr.delivery_references;
    v_location := v_addr.location;
    v_zone := v_addr.zone_id;
  end if;

  update public.sales
  set delivery_kind = 'domicilio', delivery_status = 'por_entregar', vehicle_id = v_vehicle_id,
      delivery_date = v_date, delivery_address_id = v_addr_id,
      delivery_address = v_address, delivery_references = v_refs, delivery_location = v_location,
      zone_id = coalesce(v_zone, zone_id),
      delivered_at = null, delivered_by = null
  where id = p_sale_id;
end;
$$;

revoke execute on function public.apply_sale_delivery(uuid, jsonb, boolean)
  from public, anon, authenticated;

-- Venta a domicilio activa y ASIGNADA, bloqueada para escribir.
create or replace function public.delivery_sale_for_update(p_sale_id uuid)
returns public.sales
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.sales%rowtype;
begin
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
  if v_sale.vehicle_id is null then
    raise exception 'delivery_not_assigned' using errcode = 'P0001', detail = v_sale.folio;
  end if;
  return v_sale;
end;
$$;

revoke execute on function public.delivery_sale_for_update(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Asignar
-- ----------------------------------------------------------------------------

-- Asigna a una camioneta (null = de regreso al buzón) los pedidos por
-- entregar y, con p_date, les cambia el día (de hoy en adelante). Uno en
-- camino o que ya salió de otra forma no se toca; una ruta que ya terminó
-- ese día no recibe paradas. Devuelve { assigned, vehicle, driver }.
create or replace function public.assign_deliveries(
  p_sale_ids uuid[],
  p_vehicle uuid,
  p_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today     date := public.business_today();
  v_vehicle   public.warehouses%rowtype;
  v_sale      public.sales%rowtype;
  v_id        uuid;
  v_day       date;
  v_date      date;
  v_route     public.delivery_routes%rowtype;
  v_driver    text;
  v_customer  text;
  v_count     integer := 0;
begin
  perform public.assert_permission('entregas.despachar');
  if p_sale_ids is null or cardinality(p_sale_ids) = 0 or cardinality(p_sale_ids) > 500 then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  if p_date is not null and p_date < v_today then
    raise exception 'invalid_delivery_date' using errcode = 'P0001';
  end if;
  if p_vehicle is not null then
    select * into v_vehicle from public.warehouses where id = p_vehicle;
    if v_vehicle.id is null or not v_vehicle.is_active or v_vehicle.kind <> 'vehiculo' then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end if;
  end if;

  foreach v_id in array p_sale_ids loop
    select * into v_sale from public.sales where id = v_id for update;
    if not found then
      raise exception 'sale_not_found' using errcode = 'P0001';
    end if;
    if v_sale.status = 'cancelada' then
      raise exception 'sale_cancelled' using errcode = 'P0001', detail = v_sale.folio;
    end if;
    if v_sale.delivery_kind <> 'domicilio' then
      raise exception 'sale_not_delivery' using errcode = 'P0001', detail = v_sale.folio;
    end if;
    if v_sale.delivery_status <> 'por_entregar' then
      raise exception 'delivery_not_assignable' using errcode = 'P0001', detail = v_sale.folio;
    end if;

    v_date := coalesce(p_date, v_sale.delivery_date, v_today);
    if v_sale.vehicle_id is not distinct from p_vehicle and v_sale.delivery_date = v_date then
      continue;
    end if;

    if p_vehicle is not null then
      v_day := greatest(v_date, v_today);
      select * into v_route
      from public.delivery_routes
      where vehicle_id = p_vehicle and date = v_day;
      if v_route.id is not null and v_route.status = 'terminada' then
        raise exception 'route_finished' using errcode = 'P0001', detail = v_sale.folio;
      end if;
    end if;

    update public.sales
    set vehicle_id = p_vehicle, delivery_date = v_date, delivery_stop_order = null,
        delivery_status_at = now()
    where id = v_sale.id;

    perform public.log_delivery_event(
      v_sale.id, null, 'asignada', '{}'::jsonb, null, null,
      jsonb_build_object('from_vehicle', v_sale.vehicle_id, 'to_vehicle', p_vehicle,
                         'vehicle', v_vehicle.name, 'from_date', v_sale.delivery_date,
                         'to_date', v_date)
    );

    select name into v_customer from public.customers where id = v_sale.customer_id;
    select full_name into v_driver
    from public.profiles
    where id = public.route_driver(p_vehicle, greatest(v_date, v_today));
    perform public.log_activity(
      case when p_vehicle is null then 'entrega.desasignada' else 'entrega.asignada' end,
      'sale', v_sale.id::text,
      jsonb_build_object('folio', v_sale.folio, 'name', v_customer, 'vehicle', v_vehicle.name,
                         'driver', v_driver, 'delivery_date', v_date)
    );
    v_count := v_count + 1;
  end loop;

  if p_vehicle is not null then
    select full_name into v_driver
    from public.profiles
    where id = public.route_driver(p_vehicle, greatest(coalesce(p_date, v_today), v_today));
  else
    v_driver := null;
  end if;
  return jsonb_build_object('assigned', v_count, 'vehicle', v_vehicle.name, 'driver', v_driver);
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. El buzón
-- ----------------------------------------------------------------------------

-- Los pedidos a domicilio por entregar (por entregar o en camino), asignados
-- o no, más lo que hace falta para repartirlos.
create or replace function public.delivery_orders()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today   date := public.business_today();
  v_result  jsonb;
begin
  if not public.has_any_permission(array['entregas.ver', 'entregas.despachar']) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'entregas.ver';
  end if;

  select jsonb_build_object(
    'today', v_today,
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sale_id', s.id, 'folio', s.folio, 'sale_date', s.date,
        'delivery_date', s.delivery_date, 'status', s.delivery_status,
        'created_at', s.created_at,
        'vehicle', case when w.id is null then null
                        else jsonb_build_object('id', w.id, 'name', w.name) end,
        'driver', case when w.id is null then null else (
          select p.full_name from public.profiles p
          where p.id = public.route_driver(w.id, greatest(coalesce(s.delivery_date, v_today), v_today))
        ) end,
        'customer', jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone),
        'zone', case when z.id is null then null
                     else jsonb_build_object('id', z.id, 'name', z.name) end,
        'address', s.delivery_address, 'references', s.delivery_references,
        'total', s.total, 'paid', s.paid_amount, 'pending_payment', s.pending_payment,
        'payment_method', s.payment_method,
        'seller', up.full_name,
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object(
            'product_name', pr.name, 'presentation_name', pp.name, 'qty', sl.qty
          ) order by sl.sort_order)
          from public.sale_lines sl
          join public.products pr on pr.id = sl.product_id
          join public.product_presentations pp on pp.id = sl.presentation_id
          where sl.sale_id = s.id
        ), '[]'::jsonb)
      ) order by s.delivery_date nulls first, z.name nulls last, s.created_at)
      from public.sales s
      join public.customers c on c.id = s.customer_id
      left join public.zones z on z.id = s.zone_id
      left join public.warehouses w on w.id = s.vehicle_id
      left join public.profiles up on up.id = s.user_id
      where s.status = 'activa' and s.delivery_kind = 'domicilio'
        and s.delivery_status in ('por_entregar', 'en_camino')
    ), '[]'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'name', w.name, 'photo_path', w.photo_path,
        'driver', case when p.id is null then null
                       else jsonb_build_object('id', p.id, 'name', p.full_name) end
      ) order by w.name)
      from public.warehouses w
      left join public.profiles p on p.id = w.driver_id
      where w.kind = 'vehiculo' and w.is_active
    ), '[]'::jsonb),
    'routes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'vehicle_id', r.vehicle_id, 'date', r.date, 'status', r.status,
        'driver', p.full_name
      ))
      from public.delivery_routes r
      left join public.profiles p on p.id = r.driver_id
      where r.date >= v_today
    ), '[]'::jsonb)
  )
  into v_result;
  return v_result;
end;
$$;
