-- ============================================================================
-- LA YEMA · 0013 · Libreta de direcciones del cliente (23/09/2026)
-- ============================================================================
-- Cada cliente guarda varias direcciones de entrega (Tienda, Bodega, Casa…),
-- cada una con su calle, referencias, link de Maps y ZONA. Una es la principal.
--
--   · La principal se mantiene sincronizada con `customers.address`,
--     `maps_url` y `zone_id` en ambos sentidos (triggers), así lo que ya lee
--     esos campos (ficha, Ubicaciones, cotizaciones) sigue igual.
--   · Una venta a domicilio guarda de qué dirección se entregó
--     (`sales.delivery_address_id`) y una copia de sus datos, y toma la ZONA de
--     esa dirección (los reportes por zona dicen dónde se entregó).
--   · Desde la nota se puede usar otra dirección y, con `save_address_label`,
--     guardarla en el cliente en el mismo paso.
--   · `save_customer_address` (clientes.editar o ventas.crear) y
--     `archive_customer_address` (clientes.editar).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

create table public.customer_addresses (
  id                   uuid primary key default gen_random_uuid(),
  customer_id          uuid not null references public.customers (id) on delete cascade,
  label                text not null default 'Principal',
  address              text,
  delivery_references  text,
  location             text,
  zone_id              uuid references public.zones (id) on delete set null,
  is_default           boolean not null default false,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint customer_addresses_label_length check (char_length(trim(label)) between 1 and 60),
  constraint customer_addresses_not_empty check (
    nullif(trim(coalesce(address, '')), '') is not null
    or nullif(trim(coalesce(location, '')), '') is not null
  )
);

create index customer_addresses_customer_idx on public.customer_addresses (customer_id);
create unique index customer_addresses_one_default
  on public.customer_addresses (customer_id) where is_default and is_active;

create trigger customer_addresses_set_updated_at
  before update on public.customer_addresses
  for each row execute function public.set_updated_at();

alter table public.customer_addresses enable row level security;
create policy customer_addresses_select on public.customer_addresses
  for select to authenticated
  using (public.has_any_permission(array[
    'clientes.ver', 'cotizaciones.ver', 'ventas.ver', 'ventas.crear', 'cobranza.ver', 'entregas.ver'
  ]));
-- Escrituras solo por RPC.

alter table public.sales
  add column delivery_address_id uuid references public.customer_addresses (id) on delete set null;

-- Lo que ya existe: la dirección del cliente pasa a ser su principal.
insert into public.customer_addresses (customer_id, label, address, location, zone_id, is_default)
select c.id, 'Principal', nullif(trim(coalesce(c.address, '')), ''),
       nullif(trim(coalesce(c.maps_url, '')), ''), c.zone_id, true
from public.customers c
where nullif(trim(coalesce(c.address, '')), '') is not null
   or nullif(trim(coalesce(c.maps_url, '')), '') is not null;

-- ----------------------------------------------------------------------------
-- 2. La principal y los campos del cliente van siempre juntos
-- ----------------------------------------------------------------------------

-- Principal → cliente. La zona vacía en la dirección no borra la del cliente.
create or replace function public.sync_customer_from_default_address()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default and new.is_active then
    update public.customers c
    set address = new.address, maps_url = new.location, zone_id = coalesce(new.zone_id, c.zone_id)
    where c.id = new.customer_id
      and (c.address, c.maps_url, c.zone_id)
          is distinct from (new.address, new.location, coalesce(new.zone_id, c.zone_id));
  end if;
  return null;
end;
$$;

create trigger customer_addresses_sync_customer
  after insert or update on public.customer_addresses
  for each row execute function public.sync_customer_from_default_address();

-- Cliente → principal (alta y edición desde la ficha, Ubicaciones…). Si se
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
    insert into public.customer_addresses (customer_id, label, address, location, zone_id, is_default)
    values (new.id, 'Principal', v_address, v_location, new.zone_id, true);
  else
    update public.customer_addresses
    set address = v_address, location = v_location, zone_id = new.zone_id
    where id = v_default.id
      and (address, location, zone_id) is distinct from (v_address, v_location, new.zone_id);
  end if;
  return null;
end;
$$;

create trigger customers_sync_default_address
  after insert or update of address, maps_url, zone_id on public.customers
  for each row execute function public.sync_default_address_from_customer();

-- ----------------------------------------------------------------------------
-- 3. Guardar y archivar direcciones
-- ----------------------------------------------------------------------------

-- payload: { id?, customer_id, label, address?, references?, location?,
-- zone_id?, is_default? }. La primera dirección de un cliente es la principal.
-- Devuelve { id, is_default }.
create or replace function public.save_customer_address(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer  public.customers%rowtype;
  v_current   public.customer_addresses%rowtype;
  v_id        uuid;
  v_label     text := trim(coalesce(payload ->> 'label', ''));
  v_address   text := nullif(trim(coalesce(payload ->> 'address', '')), '');
  v_refs      text := nullif(trim(coalesce(payload ->> 'references', '')), '');
  v_location  text := nullif(trim(coalesce(payload ->> 'location', '')), '');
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

  perform public.log_activity(
    case when v_current.id is null then 'cliente.direccion_agregada' else 'cliente.direccion_editada' end,
    'customer', v_customer.id::text,
    jsonb_build_object('name', v_customer.name, 'label', v_label, 'address', v_address,
                       'is_default', v_default)
  );
  return jsonb_build_object('id', v_id, 'is_default', v_default);
end;
$$;

-- Archiva una dirección; si era la principal, pasa a serlo la más reciente de
-- las que quedan (o el cliente se queda sin dirección).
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
      update public.customers set address = null, maps_url = null where id = v_row.customer_id;
    end if;
  end if;

  select name into v_name from public.customers where id = v_row.customer_id;
  perform public.log_activity(
    'cliente.direccion_archivada', 'customer', v_row.customer_id::text,
    jsonb_build_object('name', v_name, 'label', v_row.label, 'address', v_row.address)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. La entrega usa (y guarda) direcciones del cliente
-- ----------------------------------------------------------------------------

-- Igual que en la 0012, más: `delivery_address_id` (una dirección guardada del
-- cliente: se copian sus datos y su zona), `delivery_zone_id` para una
-- dirección escrita a mano, `save_address_label` para guardarla en el cliente
-- y, si no llega ninguna dirección, la principal del cliente.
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
  v_sale      public.sales%rowtype;
  v_kind      public.delivery_kind;
  v_vehicle   public.warehouses%rowtype;
  v_date      date;
  v_addr      public.customer_addresses%rowtype;
  v_addr_id   uuid;
  v_address   text := nullif(trim(coalesce(p_header ->> 'delivery_address', '')), '');
  v_refs      text := nullif(trim(coalesce(p_header ->> 'delivery_references', '')), '');
  v_location  text := nullif(trim(coalesce(p_header ->> 'delivery_location', '')), '');
  v_zone      uuid;
  v_label     text := nullif(trim(coalesce(p_header ->> 'save_address_label', '')), '');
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
  set delivery_kind = 'domicilio', delivery_status = 'por_entregar', vehicle_id = v_vehicle.id,
      delivery_date = v_date, delivery_address_id = v_addr_id,
      delivery_address = v_address, delivery_references = v_refs, delivery_location = v_location,
      zone_id = coalesce(v_zone, zone_id),
      delivered_at = null, delivered_by = null
  where id = p_sale_id;
end;
$$;

revoke execute on function public.apply_sale_delivery(uuid, jsonb, boolean)
  from public, anon, authenticated;
