-- ============================================================================
-- LA YEMA · 0014 · Rutas de reparto (23/09/2026)
-- ============================================================================
-- Sobre la 0012 (entregas) y la 0013 (direcciones). Lo que ya existía no
-- cambia: se vende desde la bodega, el inventario sale al vender y la
-- camioneta solo reparte lo vendido.
--
--   · Una RUTA es una camioneta en un día (`delivery_routes`, se crea sola la
--     primera vez que alguien la toca): conductor del día (hereda el de la
--     camioneta), planeada → en ruta → terminada, y su LIQUIDACIÓN: el
--     efectivo que cobró el conductor contra el que entrega al volver.
--   · Cada parada (venta a domicilio) suma estados: por entregar → en camino →
--     entregada | no entregada (con motivo), su orden en la ruta, la prueba de
--     entrega (quién recibió, firma y foto en Storage) y un historial
--     (`delivery_events`) con la ubicación del teléfono cuando se marcó.
--   · El conductor cobra en la entrega: el pago es un abono normal (ingreso
--     «Abono de cliente», entra al corte de caja) que además recuerda su ruta
--     (`payments.delivery_route_id`) para la liquidación.
--   · Las camionetas guardan marca, modelo, año, placas, color, foto y su
--     conductor. Rol nuevo «Repartidor»: solo ve y opera SU ruta.
--   · `app_settings` guarda las reglas: foto y firma obligatorias o no.
--
-- Quién opera una ruta (`assert_route_actor`): `entregas.despachar`, o
-- `entregas.marcar` junto con `entregas.ver` (la oficina, como hasta hoy), o
-- `entregas.marcar` siendo el conductor de esa camioneta ese día.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

-- Los valores nuevos solo se usan dentro de funciones (no en esta misma
-- transacción), como `payment_kind` en la 0009.
alter type public.delivery_status add value if not exists 'en_camino' after 'por_entregar';
alter type public.delivery_status add value if not exists 'no_entregada';

create type public.delivery_route_status as enum ('planeada', 'en_ruta', 'terminada');

-- Camionetas: datos del vehículo y su conductor.
alter table public.warehouses
  add column brand       text,
  add column model       text,
  add column year        smallint,
  add column plates      text,
  add column color       text,
  add column photo_path  text,
  add column driver_id   uuid references public.profiles (id) on delete set null,
  add column notes       text,
  add constraint warehouses_year_range check (year is null or year between 1950 and 2100);

create unique index warehouses_plates_unique on public.warehouses (upper(plates))
  where plates is not null;
-- Un conductor maneja una sola camioneta activa (el día a día se cambia en la ruta).
create unique index warehouses_driver_unique on public.warehouses (driver_id)
  where driver_id is not null and is_active;

create table public.delivery_routes (
  id                uuid primary key default gen_random_uuid(),
  date              date not null,
  vehicle_id        uuid not null references public.warehouses (id) on delete restrict,
  driver_id         uuid references public.profiles (id) on delete set null,
  status            public.delivery_route_status not null default 'planeada',
  loaded_at         timestamptz,
  started_at        timestamptz,
  finished_at       timestamptz,
  cash_expected     numeric(14, 2),
  cash_counted      numeric(14, 2),
  cash_difference   numeric(14, 2) generated always as (cash_counted - cash_expected) stored,
  settled_at        timestamptz,
  settled_by        uuid references public.profiles (id) on delete set null,
  settlement_notes  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint delivery_routes_one_per_day unique (date, vehicle_id)
);

create index delivery_routes_driver_idx on public.delivery_routes (driver_id, date);

create trigger delivery_routes_set_updated_at
  before update on public.delivery_routes
  for each row execute function public.set_updated_at();

alter table public.sales
  add column delivery_status_at       timestamptz,
  add column delivery_stop_order      integer,
  add column delivery_received_by     text,
  add column delivery_signature_path  text,
  add column delivery_photo_path      text,
  add column delivery_failed_reason   text,
  add column delivery_notes           text,
  add constraint sales_delivery_failed_reason check (
    delivery_failed_reason is null
    or delivery_failed_reason in ('ausente', 'cerrado', 'rechazo', 'direccion', 'tiempo', 'otro')
  );

-- Lo que ya existe cambió de estado cuando se entregó o cuando se registró.
update public.sales
set delivery_status_at = coalesce(delivered_at, created_at)
where delivery_kind = 'domicilio';

alter table public.payments
  add column delivery_route_id uuid references public.delivery_routes (id) on delete set null;

create index payments_route_idx on public.payments (delivery_route_id)
  where delivery_route_id is not null;

-- Historial de cada parada: cambios de estado, cobros y reprogramaciones.
create table public.delivery_events (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales (id) on delete cascade,
  route_id    uuid references public.delivery_routes (id) on delete set null,
  kind        text not null,
  reason      text,
  notes       text,
  amount      numeric(14, 2),
  method      public.money_method,
  lat         numeric(9, 6),
  lng         numeric(9, 6),
  accuracy_m  numeric(8, 1),
  details     jsonb not null default '{}'::jsonb,
  user_id     uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint delivery_events_kind check (
    kind in ('en_camino', 'entregada', 'no_entregada', 'por_entregar', 'reprogramada', 'cobro')
  )
);

create index delivery_events_sale_idx on public.delivery_events (sale_id, created_at);
create index delivery_events_route_idx on public.delivery_events (route_id);

-- Ajustes del sistema (clave → valor). Por ahora solo «entregas».
create table public.app_settings (
  key         text primary key,
  value       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);

insert into public.app_settings (key, value)
values ('entregas', '{"photo_required": false, "signature_required": false}'::jsonb)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Permisos y rol Repartidor
-- ----------------------------------------------------------------------------

insert into public.permissions (key, module, action, label, sort_order) values
  ('entregas.cobrar',        'entregas',      'cobrar',    'Cobrar al entregar',                                              152),
  ('entregas.despachar',     'entregas',      'despachar', 'Asignar conductores, ordenar y reprogramar entregas; liquidar rutas', 153),
  ('entregas.vehiculos',     'entregas',      'vehiculos', 'Administrar vehículos y su conductor',                            154),
  ('configuracion.entregas', 'configuracion', 'entregas',  'Reglas de entrega (foto y firma obligatorias)',                   144)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array[
  'entregas.cobrar', 'entregas.despachar', 'entregas.vehiculos', 'configuracion.entregas'
]) as k
where r.code = 'admin'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, 'entregas.cobrar'
from public.roles r
where r.code = 'empleado'
on conflict do nothing;

-- Repartidor: sin `entregas.ver`, así que solo ve y opera la ruta que maneja.
insert into public.roles (code, name, level, is_system)
values ('repartidor', 'Repartidor', 20, true)
on conflict do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array['entregas.marcar', 'entregas.cobrar']) as k
where r.code = 'repartidor'
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 3. Lectura directa (las escrituras van por RPC)
-- ----------------------------------------------------------------------------

alter table public.delivery_routes enable row level security;
create policy delivery_routes_select on public.delivery_routes
  for select to authenticated
  using (
    public.has_any_permission(array['entregas.ver', 'entregas.despachar'])
    or driver_id = auth.uid()
  );

alter table public.delivery_events enable row level security;
create policy delivery_events_select on public.delivery_events
  for select to authenticated
  using (public.has_any_permission(array['entregas.ver', 'entregas.despachar', 'ventas.ver']));

alter table public.app_settings enable row level security;
create policy app_settings_select on public.app_settings
  for select to authenticated using (public.is_active_user());

-- ----------------------------------------------------------------------------
-- 4. Storage: pruebas de entrega y fotos de camionetas
-- ----------------------------------------------------------------------------
-- Bucket privado `entregas`: `pruebas/<venta>/…` (firma y foto de la entrega)
-- y `vehiculos/<camioneta>/…`. Se sube con la sesión del usuario; se lee con
-- URLs firmadas. Nada se sobrescribe ni se borra desde la app.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entregas', 'entregas', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy entregas_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'entregas'
    and public.has_any_permission(array[
      'entregas.ver', 'entregas.marcar', 'entregas.despachar', 'entregas.vehiculos', 'ventas.ver'
    ])
  );

create policy entregas_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'entregas'
    and (
      ((storage.foldername(name))[1] = 'pruebas'
        and public.has_any_permission(array['entregas.marcar', 'entregas.despachar']))
      or ((storage.foldername(name))[1] = 'vehiculos'
        and public.has_permission('entregas.vehiculos'))
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Helpers
-- ----------------------------------------------------------------------------

-- Reglas de entrega con sus valores por defecto.
create or replace function public.delivery_settings()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('photo_required', false, 'signature_required', false)
    || coalesce((select value from public.app_settings where key = 'entregas'), '{}'::jsonb);
$$;

-- Conductor de una camioneta en un día: el de su ruta si ya existe (aunque
-- sea «sin conductor»); si no, el asignado a la camioneta.
create or replace function public.route_driver(p_vehicle uuid, p_date date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case
    when r.id is not null then r.driver_id
    else (select w.driver_id from public.warehouses w where w.id = p_vehicle)
  end
  from (select 1) as one
  left join public.delivery_routes r on r.vehicle_id = p_vehicle and r.date = p_date;
$$;

-- La ruta de una camioneta en un día; la crea con el conductor de la camioneta.
create or replace function public.ensure_delivery_route(p_vehicle uuid, p_date date)
returns public.delivery_routes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route public.delivery_routes%rowtype;
begin
  insert into public.delivery_routes (date, vehicle_id, driver_id)
  select p_date, w.id, w.driver_id
  from public.warehouses w
  where w.id = p_vehicle and w.kind = 'vehiculo'
  on conflict (date, vehicle_id) do nothing;

  select * into v_route
  from public.delivery_routes
  where vehicle_id = p_vehicle and date = p_date;
  if v_route.id is null then
    raise exception 'vehicle_not_found' using errcode = 'P0001';
  end if;
  return v_route;
end;
$$;

-- Despacho; la oficina (marcar + ver); o el conductor de esa camioneta ese día.
create or replace function public.assert_route_actor(p_vehicle uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if public.has_permission('entregas.despachar') then
    return;
  end if;
  if public.has_permission('entregas.marcar') and (
    public.has_permission('entregas.ver')
    or public.route_driver(p_vehicle, p_date) = auth.uid()
  ) then
    return;
  end if;
  raise exception 'permission_denied' using errcode = 'P0001', detail = 'entregas.marcar';
end;
$$;

-- Venta a domicilio activa, bloqueada para escribir.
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
  if v_sale.delivery_kind <> 'domicilio' or v_sale.vehicle_id is null then
    raise exception 'sale_not_delivery' using errcode = 'P0001';
  end if;
  return v_sale;
end;
$$;

-- Número válido en un rango o null (coordenadas que manda el teléfono).
create or replace function public.jsonb_number_in(p_value jsonb, p_min numeric, p_max numeric)
returns numeric
language sql
immutable
as $$
  select case
    when jsonb_typeof(p_value) = 'number' and (p_value #>> '{}')::numeric between p_min and p_max
      then (p_value #>> '{}')::numeric
  end;
$$;

-- Deja una línea en el historial de la parada.
create or replace function public.log_delivery_event(
  p_sale_id uuid,
  p_route_id uuid,
  p_kind text,
  p_payload jsonb,
  p_amount numeric default null,
  p_method public.money_method default null,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
begin
  insert into public.delivery_events (
    sale_id, route_id, kind, reason, notes, amount, method, lat, lng, accuracy_m, details, user_id
  ) values (
    p_sale_id, p_route_id, p_kind,
    nullif(trim(coalesce(v_payload ->> 'reason', '')), ''),
    nullif(trim(coalesce(v_payload ->> 'notes', '')), ''),
    p_amount, p_method,
    public.jsonb_number_in(v_payload -> 'lat', -90, 90),
    public.jsonb_number_in(v_payload -> 'lng', -180, 180),
    public.jsonb_number_in(v_payload -> 'accuracy', 0, 1000000),
    coalesce(p_details, '{}'::jsonb),
    auth.uid()
  );
end;
$$;

revoke execute on function public.ensure_delivery_route(uuid, date) from public, anon, authenticated;
revoke execute on function public.assert_route_actor(uuid, date) from public, anon, authenticated;
revoke execute on function public.delivery_sale_for_update(uuid) from public, anon, authenticated;
revoke execute on function public.log_delivery_event(uuid, uuid, text, jsonb, numeric, public.money_method, jsonb)
  from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Cobro: `register_payment` se parte en permiso + núcleo
-- ----------------------------------------------------------------------------

-- Igual que `register_payment` de la 0008 (sin revisar permiso), más la ruta
-- en la que se cobró.
create or replace function public.register_payment_core(
  p_sale_id uuid,
  p_amount numeric,
  p_method public.money_method,
  p_notes text,
  p_route_id uuid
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

  insert into public.payments (
    sale_id, kind, amount, method, income_id, user_id, notes, delivery_route_id
  )
  values (
    v_sale.id, 'abono', v_amount, p_method, v_income, auth.uid(),
    nullif(trim(coalesce(p_notes, '')), ''), p_route_id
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
      'method', p_method, 'route', p_route_id is not null
    )
  );
  return jsonb_build_object('payment_id', v_payment, 'balance', v_balance, 'payment_status', v_status);
end;
$$;

revoke execute on function public.register_payment_core(uuid, numeric, public.money_method, text, uuid)
  from public, anon, authenticated;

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
begin
  perform public.assert_permission('cobranza.registrar_abono');
  return public.register_payment_core(p_sale_id, p_amount, p_method, p_notes, null);
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. La parada: en camino, entregada, no entregada, cobrar, reprogramar
-- ----------------------------------------------------------------------------

-- p_status: en_camino | no_entregada | por_entregar (deshacer).
-- payload: { reason?, notes?, lat?, lng?, accuracy? }. «No entregada» exige
-- motivo (y nota si es «otro»). Solo una parada «en camino» por camioneta.
create or replace function public.set_delivery_status(
  p_sale_id uuid,
  p_status text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_today     date := public.business_today();
  v_route     public.delivery_routes%rowtype;
  v_payload   jsonb := coalesce(payload, '{}'::jsonb);
  v_reason    text := nullif(trim(coalesce(v_payload ->> 'reason', '')), '');
  v_notes     text := nullif(trim(coalesce(v_payload ->> 'notes', '')), '');
  v_customer  text;
begin
  if p_status is null or p_status not in ('en_camino', 'no_entregada', 'por_entregar') then
    raise exception 'invalid_delivery_status' using errcode = 'P0001';
  end if;
  v_sale := public.delivery_sale_for_update(p_sale_id);
  perform public.assert_route_actor(v_sale.vehicle_id, v_today);

  if v_sale.delivery_status::text = p_status and p_status <> 'no_entregada' then
    return jsonb_build_object('folio', v_sale.folio, 'status', p_status);
  end if;
  if p_status <> 'por_entregar' and v_sale.delivery_status = 'entregada' then
    raise exception 'sale_already_delivered' using errcode = 'P0001';
  end if;

  v_route := public.ensure_delivery_route(v_sale.vehicle_id, v_today);

  if p_status = 'en_camino' then
    update public.sales
    set delivery_status = 'por_entregar', delivery_status_at = now()
    where vehicle_id = v_sale.vehicle_id and delivery_kind = 'domicilio' and status = 'activa'
      and delivery_status = 'en_camino' and id <> v_sale.id;

    update public.sales
    set delivery_status = 'en_camino', delivery_status_at = now(), delivery_failed_reason = null
    where id = v_sale.id;

    if v_route.status = 'planeada' then
      update public.delivery_routes
      set status = 'en_ruta', started_at = coalesce(started_at, now())
      where id = v_route.id;
    end if;
  elsif p_status = 'no_entregada' then
    if v_reason is null
       or v_reason not in ('ausente', 'cerrado', 'rechazo', 'direccion', 'tiempo', 'otro') then
      raise exception 'failed_reason_required' using errcode = 'P0001';
    end if;
    if v_reason = 'otro' and v_notes is null then
      raise exception 'failed_notes_required' using errcode = 'P0001';
    end if;
    update public.sales
    set delivery_status = 'no_entregada', delivery_status_at = now(),
        delivery_failed_reason = v_reason, delivery_notes = v_notes
    where id = v_sale.id;
  else
    update public.sales
    set delivery_status = 'por_entregar', delivery_status_at = now(),
        delivery_failed_reason = null, delivered_at = null, delivered_by = null,
        delivery_received_by = null, delivery_signature_path = null, delivery_photo_path = null
    where id = v_sale.id;
  end if;

  perform public.log_delivery_event(v_sale.id, v_route.id, p_status, v_payload);

  select name into v_customer from public.customers where id = v_sale.customer_id;
  perform public.log_activity(
    case p_status
      when 'en_camino' then 'entrega.en_camino'
      when 'no_entregada' then 'entrega.no_entregada'
      else 'entrega.desmarcada'
    end,
    'sale', v_sale.id::text,
    jsonb_build_object('folio', v_sale.folio, 'name', v_customer, 'reason', v_reason)
  );
  return jsonb_build_object('folio', v_sale.folio, 'status', p_status);
end;
$$;

-- Marca la parada como entregada con su prueba y, si se cobra, el abono.
-- payload: { received_by?, signature_path?, photo_path?, notes?, lat?, lng?,
-- accuracy?, payment?: { amount, method, notes? } }. Las reglas de
-- `delivery_settings()` deciden si la firma o la foto son obligatorias.
create or replace function public.complete_delivery(p_sale_id uuid, payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_today     date := public.business_today();
  v_route     public.delivery_routes%rowtype;
  v_payload   jsonb := coalesce(payload, '{}'::jsonb);
  v_settings  jsonb := public.delivery_settings();
  v_received  text := nullif(trim(coalesce(v_payload ->> 'received_by', '')), '');
  v_signature text := nullif(trim(coalesce(v_payload ->> 'signature_path', '')), '');
  v_photo     text := nullif(trim(coalesce(v_payload ->> 'photo_path', '')), '');
  v_notes     text := nullif(trim(coalesce(v_payload ->> 'notes', '')), '');
  v_pay       jsonb := v_payload -> 'payment';
  v_amount    numeric;
  v_method    public.money_method;
  v_paid      numeric := 0;
  v_customer  text;
  v_vehicle   text;
  v_prefix    text;
begin
  v_sale := public.delivery_sale_for_update(p_sale_id);
  perform public.assert_route_actor(v_sale.vehicle_id, v_today);
  if v_sale.delivery_status = 'entregada' then
    raise exception 'sale_already_delivered' using errcode = 'P0001';
  end if;

  v_prefix := 'pruebas/' || v_sale.id::text || '/';
  if (v_signature is not null and left(v_signature, length(v_prefix)) <> v_prefix)
     or (v_photo is not null and left(v_photo, length(v_prefix)) <> v_prefix) then
    raise exception 'invalid_proof_path' using errcode = 'P0001';
  end if;
  if coalesce((v_settings ->> 'signature_required')::boolean, false) and v_signature is null then
    raise exception 'delivery_signature_required' using errcode = 'P0001';
  end if;
  if coalesce((v_settings ->> 'photo_required')::boolean, false) and v_photo is null then
    raise exception 'delivery_photo_required' using errcode = 'P0001';
  end if;
  if v_signature is not null and v_received is null then
    raise exception 'received_by_required' using errcode = 'P0001';
  end if;
  if v_received is not null and char_length(v_received) > 120 then
    raise exception 'invalid_received_by' using errcode = 'P0001';
  end if;

  v_route := public.ensure_delivery_route(v_sale.vehicle_id, v_today);

  if v_pay is not null and jsonb_typeof(v_pay) = 'object' then
    begin
      v_amount := round((v_pay ->> 'amount')::numeric, 2);
    exception when others then
      raise exception 'invalid_amount' using errcode = 'P0001';
    end;
    if coalesce(v_amount, 0) > 0 then
      perform public.assert_permission('entregas.cobrar');
      if v_route.settled_at is not null then
        raise exception 'route_settled' using errcode = 'P0001';
      end if;
      begin
        v_method := (v_pay ->> 'method')::public.money_method;
      exception when others then
        raise exception 'invalid_payment_method' using errcode = 'P0001';
      end;
      perform public.register_payment_core(v_sale.id, v_amount, v_method, v_pay ->> 'notes', v_route.id);
      perform public.log_delivery_event(v_sale.id, v_route.id, 'cobro', v_payload, v_amount, v_method);
      v_paid := v_amount;
    end if;
  end if;

  update public.sales
  set delivery_status = 'entregada', delivery_status_at = now(), delivered_at = now(),
      delivered_by = auth.uid(), delivery_received_by = v_received,
      delivery_signature_path = v_signature, delivery_photo_path = v_photo,
      delivery_notes = v_notes, delivery_failed_reason = null
  where id = v_sale.id;

  if v_route.status = 'planeada' then
    update public.delivery_routes
    set status = 'en_ruta', started_at = coalesce(started_at, now())
    where id = v_route.id;
  end if;

  perform public.log_delivery_event(
    v_sale.id, v_route.id, 'entregada', v_payload - 'reason', null, null,
    jsonb_build_object('received_by', v_received,
                       'signature', v_signature is not null, 'photo', v_photo is not null)
  );

  select name into v_customer from public.customers where id = v_sale.customer_id;
  select name into v_vehicle from public.warehouses where id = v_sale.vehicle_id;
  perform public.log_activity(
    'entrega.marcada', 'sale', v_sale.id::text,
    jsonb_build_object('folio', v_sale.folio, 'name', v_customer, 'vehicle', v_vehicle,
                       'received_by', v_received, 'amount', v_paid)
  );

  select * into v_sale from public.sales where id = v_sale.id;
  return jsonb_build_object(
    'folio', v_sale.folio, 'paid', v_paid, 'balance', v_sale.total - v_sale.paid_amount
  );
end;
$$;

-- Cobro en la ruta sin cambiar el estado de la parada (paga antes o después).
create or replace function public.collect_delivery_payment(
  p_sale_id uuid,
  p_amount numeric,
  p_method public.money_method,
  p_notes text default null,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale    public.sales%rowtype;
  v_today   date := public.business_today();
  v_route   public.delivery_routes%rowtype;
  v_result  jsonb;
begin
  perform public.assert_permission('entregas.cobrar');
  v_sale := public.delivery_sale_for_update(p_sale_id);
  perform public.assert_route_actor(v_sale.vehicle_id, v_today);

  v_route := public.ensure_delivery_route(v_sale.vehicle_id, v_today);
  if v_route.settled_at is not null then
    raise exception 'route_settled' using errcode = 'P0001';
  end if;

  v_result := public.register_payment_core(v_sale.id, p_amount, p_method, p_notes, v_route.id);
  perform public.log_delivery_event(
    v_sale.id, v_route.id, 'cobro', coalesce(payload, '{}'::jsonb) || jsonb_build_object('notes', p_notes),
    round(p_amount, 2), p_method
  );
  return v_result;
end;
$$;

-- Otra fecha y/o camioneta para una parada que no se entregó. Vuelve a «por
-- entregar» y pierde su lugar en el orden.
create or replace function public.reschedule_delivery(
  p_sale_id uuid,
  p_date date,
  p_vehicle_id uuid default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale      public.sales%rowtype;
  v_vehicle   public.warehouses%rowtype;
  v_customer  text;
begin
  perform public.assert_permission('entregas.despachar');
  v_sale := public.delivery_sale_for_update(p_sale_id);
  if v_sale.delivery_status = 'entregada' then
    raise exception 'sale_already_delivered' using errcode = 'P0001';
  end if;
  if p_date is null or p_date < public.business_today() then
    raise exception 'invalid_delivery_date' using errcode = 'P0001';
  end if;

  select * into v_vehicle from public.warehouses where id = coalesce(p_vehicle_id, v_sale.vehicle_id);
  if v_vehicle.id is null or not v_vehicle.is_active or v_vehicle.kind <> 'vehiculo' then
    raise exception 'vehicle_not_found' using errcode = 'P0001';
  end if;

  update public.sales
  set delivery_date = p_date, vehicle_id = v_vehicle.id, delivery_status = 'por_entregar',
      delivery_status_at = now(), delivery_failed_reason = null, delivery_stop_order = null
  where id = v_sale.id;

  perform public.log_delivery_event(
    v_sale.id, null, 'reprogramada', jsonb_build_object('notes', p_reason), null, null,
    jsonb_build_object('from_date', v_sale.delivery_date, 'to_date', p_date,
                       'from_vehicle', v_sale.vehicle_id, 'to_vehicle', v_vehicle.id)
  );

  select name into v_customer from public.customers where id = v_sale.customer_id;
  perform public.log_activity(
    'entrega.reprogramada', 'sale', v_sale.id::text,
    jsonb_build_object('folio', v_sale.folio, 'name', v_customer, 'delivery_date', p_date,
                       'vehicle', v_vehicle.name, 'reason', nullif(trim(coalesce(p_reason, '')), ''))
  );
  return jsonb_build_object('folio', v_sale.folio, 'delivery_date', p_date, 'vehicle', v_vehicle.name);
end;
$$;

-- La oficina sigue marcando desde la ficha de venta: ahora pasa por las
-- mismas reglas (firma o foto obligatorias, historial, ruta).
create or replace function public.set_sale_delivered(
  p_sale_id uuid,
  p_delivered boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(p_delivered, true) then
    perform public.complete_delivery(p_sale_id, '{}'::jsonb);
  else
    perform public.set_delivery_status(p_sale_id, 'por_entregar', '{}'::jsonb);
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. La ruta: orden, conductor, salir, terminar y liquidar
-- ----------------------------------------------------------------------------

-- Orden de las paradas: la posición de cada venta en `p_sale_ids`.
create or replace function public.set_route_order(p_date date, p_vehicle uuid, p_sale_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  perform public.assert_route_actor(p_vehicle, p_date);
  update public.sales s
  set delivery_stop_order = o.ord
  from unnest(coalesce(p_sale_ids, '{}'::uuid[])) with ordinality as o(id, ord)
  where s.id = o.id and s.vehicle_id = p_vehicle and s.delivery_kind = 'domicilio'
    and s.status = 'activa';

  select name into v_name from public.warehouses where id = p_vehicle;
  perform public.log_activity(
    'ruta.ordenada', 'delivery_route', p_vehicle::text,
    jsonb_build_object('name', v_name, 'date', p_date, 'stops', coalesce(array_length(p_sale_ids, 1), 0))
  );
end;
$$;

-- Conductor de la ruta de ese día (null = sin conductor).
create or replace function public.assign_route_driver(p_date date, p_vehicle uuid, p_driver uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route   public.delivery_routes%rowtype;
  v_driver  text;
  v_name    text;
begin
  perform public.assert_permission('entregas.despachar');
  if p_driver is not null then
    select full_name into v_driver from public.profiles where id = p_driver and is_active;
    if v_driver is null then
      raise exception 'driver_not_found' using errcode = 'P0001';
    end if;
  end if;
  v_route := public.ensure_delivery_route(p_vehicle, p_date);
  update public.delivery_routes set driver_id = p_driver where id = v_route.id;

  select name into v_name from public.warehouses where id = p_vehicle;
  perform public.log_activity(
    'ruta.conductor', 'delivery_route', v_route.id::text,
    jsonb_build_object('name', v_name, 'date', p_date, 'driver', v_driver)
  );
end;
$$;

-- Salida: la carga se revisó y la camioneta sale (solo hoy).
create or replace function public.start_delivery_route(p_date date, p_vehicle uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route  public.delivery_routes%rowtype;
  v_name   text;
begin
  perform public.assert_route_actor(p_vehicle, p_date);
  if p_date <> public.business_today() then
    raise exception 'route_not_today' using errcode = 'P0001';
  end if;
  v_route := public.ensure_delivery_route(p_vehicle, p_date);
  if v_route.status = 'terminada' then
    raise exception 'route_finished' using errcode = 'P0001';
  end if;

  update public.delivery_routes
  set status = 'en_ruta', loaded_at = coalesce(loaded_at, now()),
      started_at = coalesce(started_at, now())
  where id = v_route.id;

  select name into v_name from public.warehouses where id = p_vehicle;
  perform public.log_activity(
    'ruta.iniciada', 'delivery_route', v_route.id::text,
    jsonb_build_object('name', v_name, 'date', p_date)
  );
end;
$$;

-- Regreso: termina la ruta. Lo que no se entregó queda como estaba.
create or replace function public.finish_delivery_route(p_date date, p_vehicle uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route  public.delivery_routes%rowtype;
  v_name   text;
begin
  perform public.assert_route_actor(p_vehicle, p_date);
  select * into v_route
  from public.delivery_routes
  where vehicle_id = p_vehicle and date = p_date
  for update;
  if v_route.id is null or v_route.status <> 'en_ruta' then
    raise exception 'route_not_started' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.sales
    where vehicle_id = p_vehicle and delivery_kind = 'domicilio' and status = 'activa'
      and delivery_status = 'en_camino'
  ) then
    raise exception 'route_stop_in_progress' using errcode = 'P0001';
  end if;

  update public.delivery_routes
  set status = 'terminada', finished_at = now()
  where id = v_route.id;

  select name into v_name from public.warehouses where id = p_vehicle;
  perform public.log_activity(
    'ruta.terminada', 'delivery_route', v_route.id::text,
    jsonb_build_object('name', v_name, 'date', p_date)
  );
end;
$$;

-- Liquidación: el efectivo que cobró la ruta contra el que entregó el conductor.
create or replace function public.settle_delivery_route(
  p_date date,
  p_vehicle uuid,
  p_counted numeric,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_route     public.delivery_routes%rowtype;
  v_expected  numeric(14, 2);
  v_counted   numeric(14, 2) := round(p_counted, 2);
  v_name      text;
begin
  perform public.assert_permission('entregas.despachar');
  select * into v_route
  from public.delivery_routes
  where vehicle_id = p_vehicle and date = p_date
  for update;
  if v_route.id is null or v_route.status <> 'terminada' then
    raise exception 'route_not_finished' using errcode = 'P0001';
  end if;
  if v_route.settled_at is not null then
    raise exception 'route_already_settled' using errcode = 'P0001';
  end if;
  if v_counted is null or v_counted < 0 then
    raise exception 'invalid_counted_cash' using errcode = 'P0001';
  end if;

  select coalesce(sum(p.amount), 0) into v_expected
  from public.payments p
  where p.delivery_route_id = v_route.id and p.method = 'efectivo'
    and p.voided_at is null and p.kind <> 'devolucion';

  update public.delivery_routes
  set cash_expected = v_expected, cash_counted = v_counted, settled_at = now(),
      settled_by = auth.uid(), settlement_notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = v_route.id;

  select name into v_name from public.warehouses where id = p_vehicle;
  perform public.log_activity(
    'ruta.liquidada', 'delivery_route', v_route.id::text,
    jsonb_build_object('name', v_name, 'date', p_date, 'expected', v_expected,
                       'counted', v_counted, 'difference', v_counted - v_expected)
  );
  return jsonb_build_object(
    'expected', v_expected, 'counted', v_counted, 'difference', v_counted - v_expected
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 9. Camionetas y reglas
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

  perform public.log_activity(
    case when v_current.id is null then 'vehiculo.creado' else 'vehiculo.editado' end,
    'warehouse', v_id::text,
    jsonb_build_object('name', v_name, 'brand', v_brand, 'model', v_model, 'plates', v_plates,
                       'driver_id', v_driver, 'is_active', v_active)
  );
  return v_id;
end;
$$;

-- payload: { photo_required, signature_required }.
create or replace function public.save_delivery_settings(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_value jsonb;
begin
  perform public.assert_permission('configuracion.entregas');
  v_value := jsonb_build_object(
    'photo_required', coalesce((payload ->> 'photo_required')::boolean, false),
    'signature_required', coalesce((payload ->> 'signature_required')::boolean, false)
  );
  insert into public.app_settings (key, value, updated_at, updated_by)
  values ('entregas', v_value, now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_at = now(), updated_by = auth.uid();

  perform public.log_activity('configuracion.entregas', 'app_settings', 'entregas', v_value);
  return v_value;
end;
$$;

-- ----------------------------------------------------------------------------
-- 10. Lectura: tablero del día y comprobante
-- ----------------------------------------------------------------------------

-- Una parada es del día `p_date` si:
--   · se entregó ese día;
--   · es «no entregada» y se marcó ese día (hoy también las de antes: están
--     por reprogramar);
--   · sigue por entregar o en camino y es para ese día (hoy también las
--     atrasadas).
-- Con `entregas.ver` o `entregas.despachar` llegan todas las camionetas; con
-- `entregas.marcar` solo la que maneja el usuario ese día.
create or replace function public.delivery_board(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date := public.business_today();
  v_all    boolean;
  v_routes jsonb;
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
                     else jsonb_build_object('id', dp.id, 'name', dp.full_name) end,
      'route', case when r.id is null then null else jsonb_build_object(
        'id', r.id, 'status', r.status, 'loaded_at', r.loaded_at, 'started_at', r.started_at,
        'finished_at', r.finished_at, 'cash_expected', r.cash_expected,
        'cash_counted', r.cash_counted, 'cash_difference', r.cash_difference,
        'settled_at', r.settled_at, 'settled_by', sp.full_name, 'settlement_notes', r.settlement_notes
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
            'customer_location', c.maps_url,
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
  where v_all or v.eff_driver = v_uid;

  return jsonb_build_object(
    'date', p_date, 'today', v_today, 'settings', public.delivery_settings(), 'routes', v_routes
  );
end;
$$;

-- Datos del comprobante de entrega (PDF). Lo ve quien ve entregas o ventas, y
-- el conductor que la entregó o que la lleva hoy.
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
    'customer', jsonb_build_object('name', c.name, 'business_name', c.business_name, 'phone', c.phone),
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
