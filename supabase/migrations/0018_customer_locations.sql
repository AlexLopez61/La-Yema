-- ============================================================================
-- LA YEMA · 0018 · Ubicaciones de clientes en el mapa (27/09/2026)
-- ============================================================================
-- El mapa de Ubicaciones salía vacío: la ubicación se guardaba como texto en
-- `customer_addresses.location` y solo se volvía punto AL LEER, con un parser
-- que rechaza los links cortos que el propio formulario invita a pegar
-- (`https://maps.app.goo.gl/…`). Aquí el punto pasa a ser un dato:
--
--   · `customer_addresses.lat/lng` (+ `located_source`, `located_at`,
--     `located_by`) DERIVADAS del link por trigger: una sola verdad, sin
--     escritura doble y sin cambiar la firma de `save_customer_address`.
--   · `parse_map_point(text)` es el espejo en SQL de `parseMapCoordinates`
--     (`lib/locations/model.ts`). La app resuelve el link corto ANTES de
--     guardar y escribe un link canónico `maps?q=lat,lng`; así Entregas, que
--     saca el punto del mismo texto, hereda el arreglo sin tocar la 0014.
--     `save_customer_address` recibe `location_source` (cómo se ubicó) y lo
--     deja en `app.location_source` para el trigger, local a la transacción
--     como `app.cost_source` de la 0017.
--   · `customer_delivery_points()`: el GPS con el que el repartidor marcó
--     «Entregada» es la coordenada más confiable del sistema; el módulo la
--     ofrece para adoptarla como ubicación del cliente.
--   · `customer_map_metrics(desde, hasta)`: venta del periodo, saldo y vencido
--     por cliente para la capa de negocio del mapa (pide `ventas.ver`).
--
-- Nada de esto cambia cómo se capturan las direcciones: `save_customer_address`
-- y `archive_customer_address` siguen igual.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. El punto, en columnas
-- ----------------------------------------------------------------------------

alter table public.customer_addresses
  add column lat            numeric(9, 6),
  add column lng            numeric(9, 6),
  add column located_source text,
  add column located_at     timestamptz,
  add column located_by     uuid references public.profiles (id) on delete set null;

alter table public.customer_addresses
  add constraint customer_addresses_point_pair check ((lat is null) = (lng is null)),
  add constraint customer_addresses_point_range check (
    lat is null or (lat between -90 and 90 and lng between -180 and 180)
  ),
  add constraint customer_addresses_located_source check (
    located_source is null
    or located_source in ('link', 'mapa', 'gps', 'entrega', 'busqueda')
  );

comment on column public.customer_addresses.lat is
  'Latitud derivada de `location` por trigger. No se escribe a mano.';
comment on column public.customer_addresses.located_source is
  'Cómo se obtuvo el punto: link | mapa | gps | entrega | busqueda.';

-- ----------------------------------------------------------------------------
-- 2. `parse_map_point`: el punto que trae un link o un par de coordenadas
-- ----------------------------------------------------------------------------
-- Espejo de `parseMapCoordinates` (TS). Solo pines explícitos: la posición de
-- cámara de un mapa (`@lat,lng,17z`) NO es la dirección de un cliente, y un
-- link corto no trae coordenadas (la app lo resuelve antes de guardar).
create or replace function public.parse_map_point(p_text text)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_text  text := coalesce(p_text, '');
  v_match text[];
  v_lat   numeric;
  v_lng   numeric;
begin
  if btrim(v_text) = '' then
    return null;
  end if;
  -- %2C (coma) y %20 (espacio) es lo único que Google encodea en estos links.
  v_text := replace(replace(replace(v_text, '%2C', ','), '%2c', ','), '%20', ' ');

  -- a) Coordenadas escritas a mano: «19.4326, -99.1332».
  v_match := regexp_match(v_text, '^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$');
  -- b) Pin de un lugar de Google: …!3d19.4326!4d-99.1332.
  if v_match is null then
    v_match := regexp_match(v_text, '!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)');
  end if;
  -- c) ?q= o ?query= con el par (el link canónico que escribe la app).
  if v_match is null then
    v_match := regexp_match(v_text, '[?&](?:q|query)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)');
  end if;
  -- d) OpenStreetMap: ?mlat=…&mlon=…
  if v_match is null then
    v_match := array[
      (regexp_match(v_text, '[?&]mlat=(-?\d+(?:\.\d+)?)'))[1],
      (regexp_match(v_text, '[?&]mlon=(-?\d+(?:\.\d+)?)'))[1]
    ];
  end if;
  if v_match is null or v_match[1] is null or v_match[2] is null then
    return null;
  end if;

  v_lat := v_match[1]::numeric;
  v_lng := v_match[2]::numeric;
  -- (0, 0) es el mar frente a África: siempre es un dato perdido, no una tienda.
  if abs(v_lat) > 90 or abs(v_lng) > 180 or (v_lat = 0 and v_lng = 0) then
    return null;
  end if;
  return jsonb_build_object('lat', round(v_lat, 6), 'lng', round(v_lng, 6));
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. El trigger que mantiene el punto al día
-- ----------------------------------------------------------------------------
-- Quien escriba `location` —`save_customer_address`, el trigger de la 0013 que
-- copia `customers.maps_url` a la principal, o un respaldo— deja el punto
-- correcto o lo deja limpio. Nunca hay lat/lng que no correspondan al link.
create or replace function public.customer_addresses_derive_point()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_point  jsonb;
  v_source text;
begin
  if tg_op = 'UPDATE' and new.location is not distinct from old.location then
    return new;
  end if;

  v_point := public.parse_map_point(new.location);
  if v_point is null then
    new.lat := null;
    new.lng := null;
    new.located_source := null;
    new.located_at := null;
    new.located_by := null;
    return new;
  end if;

  new.lat := (v_point ->> 'lat')::numeric;
  new.lng := (v_point ->> 'lng')::numeric;
  -- El mismo punto escrito de otra forma no vuelve a sellarse.
  if tg_op = 'UPDATE'
     and old.lat is not distinct from new.lat
     and old.lng is not distinct from new.lng then
    return new;
  end if;

  v_source := nullif(btrim(coalesce(current_setting('app.location_source', true), '')), '');
  new.located_source := case
    when v_source in ('link', 'mapa', 'gps', 'entrega', 'busqueda') then v_source
    else 'link'
  end;
  new.located_at := now();
  new.located_by := (select p.id from public.profiles p where p.id = auth.uid());
  return new;
end;
$$;

create trigger customer_addresses_derive_point
  before insert or update on public.customer_addresses
  for each row execute function public.customer_addresses_derive_point();

-- ----------------------------------------------------------------------------
-- 4. `save_customer_address` dice CÓMO se ubicó
-- ----------------------------------------------------------------------------
-- Igual que la 0013 y con un campo más: `location_source`. Un GUC no puede
-- viajar desde el cliente (cada RPC es su propia transacción), así que lo
-- recibe el payload y la función lo deja local para que lo lea el trigger.
-- Sigue siendo el único camino para escribir una dirección.
create or replace function public.save_customer_address(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer  public.customers%rowtype;
  v_current   public.customer_addresses%rowtype;
  v_saved     public.customer_addresses%rowtype;
  v_id        uuid;
  v_label     text := trim(coalesce(payload ->> 'label', ''));
  v_address   text := nullif(trim(coalesce(payload ->> 'address', '')), '');
  v_refs      text := nullif(trim(coalesce(payload ->> 'references', '')), '');
  v_location  text := nullif(trim(coalesce(payload ->> 'location', '')), '');
  v_source    text := nullif(btrim(coalesce(payload ->> 'location_source', '')), '');
  v_zone      uuid;
  v_default   boolean;
begin
  if not public.has_any_permission(array['clientes.editar', 'ventas.crear']) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'clientes.editar';
  end if;

  begin
    select * into v_customer from public.customers where id = (payload ->> 'customer_id')::uuid;
  exception when others then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end;
  if v_customer.id is null then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;
  if char_length(v_label) < 1 or char_length(v_label) > 60 then
    raise exception 'invalid_address_label' using errcode = 'P0001';
  end if;
  if v_address is null and v_location is null then
    raise exception 'address_required' using errcode = 'P0001';
  end if;
  if v_source is not null and v_source not in ('link', 'mapa', 'gps', 'entrega', 'busqueda') then
    raise exception 'invalid_location_source' using errcode = 'P0001';
  end if;
  begin
    v_zone := nullif(payload ->> 'zone_id', '')::uuid;
  exception when others then
    raise exception 'zone_not_found' using errcode = 'P0001';
  end;
  if v_zone is not null and not exists (select 1 from public.zones where id = v_zone) then
    raise exception 'zone_not_found' using errcode = 'P0001';
  end if;

  if nullif(payload ->> 'id', '') is not null then
    select * into v_current
    from public.customer_addresses
    where id = (payload ->> 'id')::uuid and customer_id = v_customer.id and is_active;
    if not found then
      raise exception 'address_not_found' using errcode = 'P0001';
    end if;
  end if;

  v_default := coalesce((payload ->> 'is_default')::boolean, false)
    or coalesce(v_current.is_default, false)
    or not exists (
      select 1 from public.customer_addresses
      where customer_id = v_customer.id and is_default and is_active
        and id is distinct from v_current.id
    );

  if v_default then
    update public.customer_addresses set is_default = false
    where customer_id = v_customer.id and is_default and id is distinct from v_current.id;
  end if;

  perform set_config('app.location_source', coalesce(v_source, 'link'), true);

  if v_current.id is null then
    insert into public.customer_addresses (
      customer_id, label, address, delivery_references, location, zone_id, is_default
    ) values (v_customer.id, v_label, v_address, v_refs, v_location, v_zone, v_default)
    returning id into v_id;
  else
    update public.customer_addresses
    set label = v_label, address = v_address, delivery_references = v_refs,
        location = v_location, zone_id = v_zone, is_default = v_default
    where id = v_current.id
    returning id into v_id;
  end if;

  select * into v_saved from public.customer_addresses where id = v_id;

  perform public.log_activity(
    case when v_current.id is null then 'cliente.direccion_agregada' else 'cliente.direccion_editada' end,
    'customer', v_customer.id::text,
    jsonb_build_object('name', v_customer.name, 'label', v_label, 'address', v_address,
                       'is_default', v_default, 'located', v_saved.lat is not null)
  );
  return jsonb_build_object(
    'id', v_id,
    'is_default', v_default,
    'location', v_saved.location,
    'lat', v_saved.lat,
    'lng', v_saved.lng,
    'located_source', v_saved.located_source,
    'zone_id', v_saved.zone_id
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Respaldo de lo que ya estaba registrado
-- ----------------------------------------------------------------------------
-- Los links que sí traen un punto aparecen en el mapa desde el primer día; los
-- que no (links cortos, direcciones escritas) quedan «por ubicar», que es la
-- verdad: nunca se pudieron mostrar.
update public.customer_addresses a
set lat = (p.point ->> 'lat')::numeric,
    lng = (p.point ->> 'lng')::numeric,
    located_source = 'link',
    located_at = a.updated_at
from (
  select id, public.parse_map_point(location) as point
  from public.customer_addresses
  where location is not null
) p
where p.id = a.id and p.point is not null;

-- ----------------------------------------------------------------------------
-- 6. El GPS de la entrega como ubicación propuesta
-- ----------------------------------------------------------------------------
-- El último «Entregada» con ubicación del teléfono, por cliente y dirección.
-- Sin `p_customer` devuelve el de todos: así la lista puede avisar «hay una
-- ubicación verificada sin adoptar» sin una consulta por cliente.
create or replace function public.customer_delivery_points(p_customer uuid default null)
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
    array['clientes.ver', 'clientes.editar', 'entregas.ver', 'ventas.ver']
  ) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'clientes.ver';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]'::jsonb)
  into v_result
  from (
    select distinct on (s.customer_id, s.delivery_address_id)
      s.customer_id,
      s.delivery_address_id as address_id,
      s.id as sale_id,
      s.folio,
      e.lat,
      e.lng,
      e.created_at as at
    from public.sales s
    join public.delivery_events e on e.sale_id = s.id
    where e.kind = 'entregada'
      and e.lat is not null
      and e.lng is not null
      and (p_customer is null or s.customer_id = p_customer)
    order by s.customer_id, s.delivery_address_id, e.created_at desc
  ) x;

  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. La capa de negocio del mapa
-- ----------------------------------------------------------------------------
-- Venta del periodo, última venta, saldo y vencido por cliente. Pide
-- `ventas.ver`: quien solo administra el catálogo de clientes ve el mapa, pero
-- no el dinero (la UI no renderiza la capa).
create or replace function public.customer_map_metrics(
  p_from date default null,
  p_to   date default null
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
  if not public.has_permission('ventas.ver') then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'ventas.ver';
  end if;

  with period as (
    select s.customer_id,
           sum(s.total)::numeric(14, 2) as amount,
           count(*)::integer as sales_count
    from public.sales s
    where s.status = 'activa'
      and (p_from is null or s.date >= p_from)
      and (p_to is null or s.date <= p_to)
    group by s.customer_id
  ),
  history as (
    select s.customer_id, max(s.date) as last_date
    from public.sales s
    where s.status = 'activa'
    group by s.customer_id
  ),
  owed as (
    select b.customer_id, b.balance, b.overdue_balance
    from public.customer_balances b
  ),
  keys as (
    select customer_id from period
    union select customer_id from history
    union select customer_id from owed
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'customer_id', k.customer_id,
    'amount', coalesce(p.amount, 0),
    'sales_count', coalesce(p.sales_count, 0),
    'last_date', h.last_date,
    'balance', coalesce(o.balance, 0),
    'overdue', coalesce(o.overdue_balance, 0)
  )), '[]'::jsonb)
  into v_result
  from keys k
  left join period p on p.customer_id = k.customer_id
  left join history h on h.customer_id = k.customer_id
  left join owed o on o.customer_id = k.customer_id;

  return v_result;
end;
$$;
