-- ============================================================================
-- LA YEMA · 0036 · El conductor de la camioneta llega a sus rutas (06/11/2026)
-- ============================================================================
-- Alex reportó que los repartidores no veían las entregas asignadas. En prod
-- la única camioneta tenía de conductor al Administrador: el repartidor solo ve
-- en Mi ruta la camioneta que maneja (la de su ruta del día o, sin ruta, la que
-- tiene asignada en Vehículos). Eso se corrige cambiando el conductor, pero la
-- app tenía una trampa: la ruta de un día copia al conductor de la camioneta
-- SOLO al nacer, y después manda la ruta aunque esté «sin conductor». Si la
-- ruta ya existía, cambiar el conductor en Vehículos no servía para ese día.
--
--   · save_vehicle (igual que en la 0014) pasa el conductor nuevo a las rutas
--     de esa camioneta de hoy en adelante que todavía no salen y seguían con el
--     anterior o sin conductor; el «Conductor de este día» que la oficina puso
--     a otra persona se respeta. La bitácora dice cuántas rutas cambiaron.
--   · Las rutas que ya nacieron sin conductor y no han salido toman el de su
--     camioneta.
--   · delivery_board (igual que en la 0033) manda también la dirección
--     principal del cliente (`customer_address`): el punto del cliente solo
--     sirve para una parada que va a esa dirección. Una entrega a otra
--     dirección escrita a mano sin ubicación se navega por su texto; antes
--     llevaba al repartidor a la dirección principal y dos pedidos del mismo
--     cliente a lugares distintos salían como «mismo domicilio».
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rutas sin conductor que todavía no salen
-- ----------------------------------------------------------------------------

update public.delivery_routes r
set driver_id = w.driver_id
from public.warehouses w
where w.id = r.vehicle_id
  and r.driver_id is null
  and w.driver_id is not null
  and r.status = 'planeada'
  and r.date >= public.business_today();

-- ----------------------------------------------------------------------------
-- 2. Cambiar el conductor de la camioneta cambia sus rutas por salir
-- ----------------------------------------------------------------------------

-- payload: { id?, name, brand?, model?, year?, plates?, color?, driver_id?,
-- notes?, photo_path?, is_active? }. Devuelve el id.
create or replace function public.save_vehicle(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current     public.warehouses%rowtype;
  v_id          uuid;
  v_name        text := trim(coalesce(payload ->> 'name', ''));
  v_brand       text := nullif(trim(coalesce(payload ->> 'brand', '')), '');
  v_model       text := nullif(trim(coalesce(payload ->> 'model', '')), '');
  v_plates      text := nullif(upper(trim(coalesce(payload ->> 'plates', ''))), '');
  v_color       text := nullif(trim(coalesce(payload ->> 'color', '')), '');
  v_notes       text := nullif(trim(coalesce(payload ->> 'notes', '')), '');
  v_photo       text := nullif(trim(coalesce(payload ->> 'photo_path', '')), '');
  v_year        smallint;
  v_driver      uuid;
  v_active      boolean;
  v_constraint  text;
  v_moved       integer := 0;
begin
  perform public.assert_permission('entregas.vehiculos');
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  if char_length(v_name) < 2 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  begin
    v_year := nullif(payload ->> 'year', '')::smallint;
  exception when others then
    raise exception 'invalid_vehicle_year' using errcode = 'P0001';
  end;
  if v_year is not null and (v_year < 1950 or v_year > 2100) then
    raise exception 'invalid_vehicle_year' using errcode = 'P0001';
  end if;
  begin
    v_driver := nullif(payload ->> 'driver_id', '')::uuid;
  exception when others then
    raise exception 'driver_not_found' using errcode = 'P0001';
  end;
  if v_driver is not null and not exists (
    select 1 from public.profiles where id = v_driver and is_active
  ) then
    raise exception 'driver_not_found' using errcode = 'P0001';
  end if;
  if v_photo is not null and left(v_photo, 10) <> 'vehiculos/' then
    raise exception 'invalid_proof_path' using errcode = 'P0001';
  end if;

  if nullif(payload ->> 'id', '') is not null then
    begin
      select * into v_current from public.warehouses where id = (payload ->> 'id')::uuid for update;
    exception when others then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end;
    if v_current.id is null or v_current.kind <> 'vehiculo' then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end if;
  end if;
  v_active := coalesce((payload ->> 'is_active')::boolean, v_current.is_active, true);

  if v_current.id is not null and v_current.is_active and not v_active and exists (
    select 1 from public.sales
    where vehicle_id = v_current.id and delivery_kind = 'domicilio' and status = 'activa'
      and delivery_status <> 'entregada'
  ) then
    raise exception 'vehicle_has_deliveries' using errcode = 'P0001';
  end if;

  begin
    if v_current.id is null then
      insert into public.warehouses (
        name, kind, brand, model, year, plates, color, driver_id, notes, photo_path, is_active
      ) values (
        v_name, 'vehiculo', v_brand, v_model, v_year, v_plates, v_color, v_driver, v_notes,
        v_photo, v_active
      )
      returning id into v_id;
    else
      update public.warehouses
      set name = v_name, brand = v_brand, model = v_model, year = v_year, plates = v_plates,
          color = v_color, driver_id = v_driver, notes = v_notes,
          photo_path = coalesce(v_photo, photo_path), is_active = v_active
      where id = v_current.id
      returning id into v_id;
    end if;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    raise exception '%', case v_constraint
      when 'warehouses_plates_unique' then 'plates_taken'
      when 'warehouses_driver_unique' then 'driver_taken'
      else 'vehicle_name_taken'
    end using errcode = 'P0001';
  end;

  -- El conductor de la camioneta también maneja sus rutas que todavía no
  -- salen, de hoy en adelante, si seguían con el anterior o sin conductor: si
  -- no, el repartidor nuevo no las vería en Mi ruta. Las que la oficina le dio
  -- a otro conductor ese día («Conductor de este día») se respetan.
  if v_current.id is not null and v_current.driver_id is distinct from v_driver then
    update public.delivery_routes
    set driver_id = v_driver
    where vehicle_id = v_current.id
      and date >= public.business_today()
      and status = 'planeada'
      and (driver_id is null or driver_id = v_current.driver_id);
    get diagnostics v_moved = row_count;
  end if;

  perform public.log_activity(
    case when v_current.id is null then 'vehiculo.creado' else 'vehiculo.editado' end,
    'warehouse', v_id::text,
    jsonb_build_object('name', v_name, 'brand', v_brand, 'model', v_model, 'plates', v_plates,
                       'driver_id', v_driver, 'is_active', v_active, 'routes', v_moved)
  );
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. El tablero manda la dirección principal del cliente
-- ----------------------------------------------------------------------------

-- Igual que en la 0033, más `customer_address` en cada parada.
create or replace function public.delivery_board(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_today      date := public.business_today();
  v_all        boolean;
  v_routes     jsonb;
  v_unsettled  jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  v_all := public.has_any_permission(array['entregas.ver', 'entregas.despachar']);
  if not v_all and not public.has_permission('entregas.marcar') then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'entregas.ver';
  end if;

  with stops as (
    select s.*
    from public.sales s
    where s.delivery_kind = 'domicilio' and s.status = 'activa' and s.vehicle_id is not null
      and (
        (s.delivery_status = 'entregada'
          and (s.delivered_at at time zone 'America/Mexico_City')::date = p_date)
        or (s.delivery_status = 'no_entregada'
          and ((coalesce(s.delivery_status_at, s.created_at) at time zone 'America/Mexico_City')::date = p_date
            or (p_date = v_today and s.delivery_date <= v_today)))
        or (s.delivery_status in ('por_entregar', 'en_camino')
          and (s.delivery_date = p_date or (p_date = v_today and s.delivery_date < v_today)))
      )
  ),
  vehicles as (
    select w.*, r.id as route_id,
           case when r.id is not null then r.driver_id else w.driver_id end as eff_driver
    from public.warehouses w
    left join public.delivery_routes r on r.vehicle_id = w.id and r.date = p_date
    where w.kind = 'vehiculo'
      and (w.is_active or exists (select 1 from stops st where st.vehicle_id = w.id))
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'vehicle', jsonb_build_object(
        'id', v.id, 'name', v.name, 'brand', v.brand, 'model', v.model, 'year', v.year,
        'plates', v.plates, 'color', v.color, 'photo_path', v.photo_path, 'is_active', v.is_active
      ),
      'driver', case when dp.id is null then null
                     else jsonb_build_object('id', dp.id, 'name', dp.full_name,
                                             'debt', public.driver_debt_balance(dp.id)) end,
      'route', case when r.id is null then null else jsonb_build_object(
        'id', r.id, 'status', r.status, 'loaded_at', r.loaded_at, 'started_at', r.started_at,
        'finished_at', r.finished_at, 'cash_expected', r.cash_expected,
        'cash_counted', r.cash_counted, 'cash_difference', r.cash_difference,
        'settled_at', r.settled_at, 'settled_by', sp.full_name, 'settlement_notes', r.settlement_notes,
        'float_amount', case when r.float_given_at is not null then r.float_amount else 0 end,
        'float_given_at', r.float_given_at, 'float_given_by', fp.full_name,
        'float_locked', r.float_closing_id is not null,
        'cash_collected', r.cash_collected, 'cash_spent', r.cash_spent,
        'settle_locked', r.settle_closing_id is not null,
        'cash_via_settlement', r.cash_via_settlement
      ) end,
      'collected', (
        select jsonb_build_object(
          'efectivo', coalesce(sum(p.amount) filter (where p.method = 'efectivo'), 0),
          'transferencia', coalesce(sum(p.amount) filter (where p.method = 'transferencia'), 0),
          'tarjeta', coalesce(sum(p.amount) filter (where p.method = 'tarjeta'), 0)
        )
        from public.payments p
        where r.id is not null and p.delivery_route_id = r.id
          and p.voided_at is null and p.kind <> 'devolucion'
      ),
      'expenses', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'label', split_part(e.concept, ' · ', 1), 'amount', e.amount,
          'notes', e.notes, 'receipt_path', e.receipt_path, 'created_at', e.created_at,
          'by', ep.full_name
        ) order by e.created_at)
        from public.expenses e
        left join public.profiles ep on ep.id = e.user_id
        where r.id is not null and e.ref_type = 'delivery_route' and e.ref_id = r.id
          and e.voided_at is null
      ), '[]'::jsonb),
      'stops', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'sale_id', st.id, 'folio', st.folio, 'sale_date', st.date,
            'delivery_date', st.delivery_date, 'status', st.delivery_status,
            'status_at', st.delivery_status_at, 'stop_order', st.delivery_stop_order,
            'customer', jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone),
            'zone', case when z.id is null then null
                         else jsonb_build_object('id', z.id, 'name', z.name) end,
            'address', st.delivery_address, 'references', st.delivery_references,
            'location', st.delivery_location, 'address_location', ca.location,
            'customer_location', c.maps_url, 'customer_address', c.address,
            'payment_method', st.payment_method, 'pending_payment', st.pending_payment,
            'total', st.total, 'paid', st.paid_amount,
            'delivered_at', st.delivered_at, 'delivered_by', db.full_name,
            'received_by', st.delivery_received_by,
            'signature_path', st.delivery_signature_path, 'photo_path', st.delivery_photo_path,
            'failed_reason', st.delivery_failed_reason, 'notes', st.delivery_notes,
            'lines', coalesce((
              select jsonb_agg(jsonb_build_object(
                'product_id', pr.id, 'product_name', pr.name, 'base_unit', pr.base_unit,
                'presentation_id', pp.id, 'presentation_name', pp.name,
                'qty', sl.qty, 'factor', sl.factor
              ) order by sl.sort_order)
              from public.sale_lines sl
              join public.products pr on pr.id = sl.product_id
              join public.product_presentations pp on pp.id = sl.presentation_id
              where sl.sale_id = st.id
            ), '[]'::jsonb),
            'events', coalesce((
              select jsonb_agg(jsonb_build_object(
                'kind', e.kind, 'at', e.created_at, 'by', ep.full_name, 'route_id', e.route_id,
                'reason', e.reason,
                'notes', e.notes, 'amount', e.amount, 'method', e.method,
                'lat', e.lat, 'lng', e.lng, 'details', e.details
              ) order by e.created_at)
              from public.delivery_events e
              left join public.profiles ep on ep.id = e.user_id
              where e.sale_id = st.id
            ), '[]'::jsonb)
          )
          order by st.delivery_stop_order nulls last, z.name nulls last, st.created_at
        )
        from stops st
        join public.customers c on c.id = st.customer_id
        left join public.zones z on z.id = st.zone_id
        left join public.customer_addresses ca on ca.id = st.delivery_address_id
        left join public.profiles db on db.id = st.delivered_by
        where st.vehicle_id = v.id
      ), '[]'::jsonb)
    )
    order by v.is_active desc, v.name
  ), '[]'::jsonb)
  into v_routes
  from vehicles v
  left join public.delivery_routes r on r.id = v.route_id
  left join public.profiles dp on dp.id = v.eff_driver
  left join public.profiles sp on sp.id = r.settled_by
  left join public.profiles fp on fp.id = r.float_given_by
  where v_all or v.eff_driver = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'route_id', t.id, 'date', t.date, 'status', t.status,
    'vehicle', jsonb_build_object('id', t.vehicle_id, 'name', t.vehicle),
    'driver', t.driver, 'driver_id', t.driver_id,
    'amount', t.float_amount + t.collected - t.spent
  ) order by t.date, t.vehicle), '[]'::jsonb)
  into v_unsettled
  from (
    select r.id, r.date, r.status, r.vehicle_id, w.name as vehicle, dp.full_name as driver,
           r.driver_id,
           cp.float_amount, cp.collected, cp.spent
    from public.delivery_routes r
    join public.warehouses w on w.id = r.vehicle_id
    left join public.profiles dp on dp.id = r.driver_id
    cross join lateral public.route_cash_parts(r.id) cp
    where r.cash_via_settlement and r.settled_at is null and r.date < v_today
      and (v_all or r.driver_id = v_uid)
      and (r.status <> 'planeada' or cp.float_amount > 0 or cp.collected > 0 or cp.spent > 0)
  ) t;

  return jsonb_build_object(
    'date', p_date, 'today', v_today, 'settings', public.delivery_settings(),
    'routes', v_routes, 'unsettled', v_unsettled
  );
end;
$$;
