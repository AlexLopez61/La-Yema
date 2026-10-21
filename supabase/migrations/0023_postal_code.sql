-- ============================================================================
-- LA YEMA · 0023 · Código postal del cliente y de sus direcciones (08/10/2026)
-- ============================================================================
-- Pedido de Alex: el alta de cliente pide el código postal en «Ubicación» y la
-- ficha lo muestra junto a un mapa de Google Maps.
--
--   · `customers.postal_code` y `customer_addresses.postal_code`: cinco dígitos
--     o nada. El CP es de la dirección; el del cliente es el de su principal.
--   · Viaja con la sincronización de la 0013 (principal ↔ cliente) igual que
--     la calle, el link y la zona: el trigger de `customers` ahora también
--     escucha `postal_code`.
--   · Una principal que nace SIN código (la nota, una entrega, `Ubicaciones`)
--     hereda el del cliente en lugar de borrarlo.
--   · `save_customer_address` acepta `postal_code`; si el payload no trae la
--     llave, conserva el que había (Ubicaciones guarda solo el punto).
--   · Al archivar la última dirección, el cliente se queda sin código postal,
--     como ya se quedaba sin calle y sin link.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Las columnas
-- ----------------------------------------------------------------------------

alter table public.customers
  add column postal_code text,
  add constraint customers_postal_code_format
    check (postal_code is null or postal_code ~ '^[0-9]{5}$');

alter table public.customer_addresses
  add column postal_code text,
  add constraint customer_addresses_postal_code_format
    check (postal_code is null or postal_code ~ '^[0-9]{5}$');

comment on column public.customers.postal_code is
  'Código postal (5 dígitos) de la dirección principal; sincronizado con customer_addresses.';
comment on column public.customer_addresses.postal_code is
  'Código postal de la dirección (5 dígitos).';

-- Las principales que ya existen no tienen código: nada que respaldar.

-- ----------------------------------------------------------------------------
-- 2. La sincronización de la 0013, con el código postal
-- ----------------------------------------------------------------------------

-- Principal → cliente. La zona vacía en la dirección no borra la del cliente;
-- el código postal sí se copia tal cual (si cambia la principal, cambia el CP).
create or replace function public.sync_customer_from_default_address()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default and new.is_active then
    update public.customers c
    set address = new.address,
        maps_url = new.location,
        zone_id = coalesce(new.zone_id, c.zone_id),
        postal_code = new.postal_code
    where c.id = new.customer_id
      and (c.address, c.maps_url, c.zone_id, c.postal_code)
          is distinct from
          (new.address, new.location, coalesce(new.zone_id, c.zone_id), new.postal_code);
  end if;
  return null;
end;
$$;

-- Cliente → principal (alta y edición desde el drawer, Ubicaciones…). Si se
-- vacían calle y link, la principal se archiva.
create or replace function public.sync_default_address_from_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_address  text := nullif(trim(coalesce(new.address, '')), '');
  v_location text := nullif(trim(coalesce(new.maps_url, '')), '');
  v_default  public.customer_addresses%rowtype;
begin
  select * into v_default
  from public.customer_addresses
  where customer_id = new.id and is_default and is_active;

  if v_address is null and v_location is null then
    if v_default.id is not null then
      update public.customer_addresses set is_active = false, is_default = false
      where id = v_default.id;
    end if;
    return null;
  end if;

  if v_default.id is null then
    insert into public.customer_addresses (
      customer_id, label, address, location, zone_id, postal_code, is_default
    ) values (new.id, 'Principal', v_address, v_location, new.zone_id, new.postal_code, true);
  else
    update public.customer_addresses
    set address = v_address, location = v_location, zone_id = new.zone_id,
        postal_code = new.postal_code
    where id = v_default.id
      and (address, location, zone_id, postal_code)
          is distinct from (v_address, v_location, new.zone_id, new.postal_code);
  end if;
  return null;
end;
$$;

drop trigger customers_sync_default_address on public.customers;
create trigger customers_sync_default_address
  after insert or update of address, maps_url, zone_id, postal_code on public.customers
  for each row execute function public.sync_default_address_from_customer();

-- Una principal que nace sin código hereda el del cliente. La escriben la nota
-- (`save_quote_internal`) y las entregas directo en la tabla, sin saber del CP:
-- sin esto, la sincronización de arriba se lo borraría al cliente.
create or replace function public.customer_addresses_inherit_postal_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default and new.postal_code is null then
    select c.postal_code into new.postal_code
    from public.customers c
    where c.id = new.customer_id;
  end if;
  return new;
end;
$$;

create trigger customer_addresses_inherit_postal_code
  before insert on public.customer_addresses
  for each row execute function public.customer_addresses_inherit_postal_code();

-- ----------------------------------------------------------------------------
-- 3. `save_customer_address` con código postal
-- ----------------------------------------------------------------------------
-- Igual que la 0018 y con un campo más: `postal_code`. Sin la llave en el
-- payload, una edición conserva el código que tenía.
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
  v_has_cp    boolean := payload ? 'postal_code';
  v_cp        text := nullif(btrim(coalesce(payload ->> 'postal_code', '')), '');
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
  if v_cp is not null and v_cp !~ '^[0-9]{5}$' then
    raise exception 'invalid_postal_code' using errcode = 'P0001';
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
      customer_id, label, address, delivery_references, location, zone_id, postal_code, is_default
    ) values (v_customer.id, v_label, v_address, v_refs, v_location, v_zone, v_cp, v_default)
    returning id into v_id;
  else
    update public.customer_addresses
    set label = v_label, address = v_address, delivery_references = v_refs,
        location = v_location, zone_id = v_zone,
        postal_code = case when v_has_cp then v_cp else postal_code end,
        is_default = v_default
    where id = v_current.id
    returning id into v_id;
  end if;

  select * into v_saved from public.customer_addresses where id = v_id;

  perform public.log_activity(
    case when v_current.id is null then 'cliente.direccion_agregada' else 'cliente.direccion_editada' end,
    'customer', v_customer.id::text,
    jsonb_build_object('name', v_customer.name, 'label', v_label, 'address', v_address,
                       'postal_code', v_saved.postal_code,
                       'is_default', v_default, 'located', v_saved.lat is not null)
  );
  return jsonb_build_object(
    'id', v_id,
    'is_default', v_default,
    'location', v_saved.location,
    'lat', v_saved.lat,
    'lng', v_saved.lng,
    'located_source', v_saved.located_source,
    'zone_id', v_saved.zone_id,
    'postal_code', v_saved.postal_code
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Archivar la última dirección también quita el código postal
-- ----------------------------------------------------------------------------
create or replace function public.archive_customer_address(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row   public.customer_addresses%rowtype;
  v_next  uuid;
  v_name  text;
begin
  perform public.assert_permission('clientes.editar');

  select * into v_row from public.customer_addresses where id = p_id and is_active for update;
  if not found then
    raise exception 'address_not_found' using errcode = 'P0001';
  end if;

  update public.customer_addresses set is_active = false, is_default = false where id = p_id;

  if v_row.is_default then
    select id into v_next
    from public.customer_addresses
    where customer_id = v_row.customer_id and is_active
    order by updated_at desc
    limit 1;
    if v_next is not null then
      update public.customer_addresses set is_default = true where id = v_next;
    else
      update public.customers set address = null, maps_url = null, postal_code = null
      where id = v_row.customer_id;
    end if;
  end if;

  select name into v_name from public.customers where id = v_row.customer_id;
  perform public.log_activity(
    'cliente.direccion_archivada', 'customer', v_row.customer_id::text,
    jsonb_build_object('name', v_name, 'label', v_row.label, 'address', v_row.address)
  );
end;
$$;
