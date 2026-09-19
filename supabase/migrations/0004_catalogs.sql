-- ============================================================================
-- 0004 · Catálogos: productos, clientes y proveedores (Fase 1)
--
--   products + product_presentations — producto base (la existencia vive en
--     su unidad base, fase 2) y presentaciones con factor de conversión y
--     precios de compra / general / mayoreo. Una sola presentación por
--     defecto por producto (índice parcial único).
--   customers — tipo de cliente (tarifa por defecto), zona, crédito, Maps.
--   suppliers + supplier_products — proveedores y los productos que surten.
--
-- Folios automáticos por trigger (`assign_folio`): PRD-, CLI-, PRV-.
-- RLS por permiso: lecturas con `<modulo>.ver`; altas con `.crear`; ediciones
-- con `.editar`; cambiar `is_active` exige `.desactivar` (trigger
-- `enforce_write_permissions`, porque RLS no distingue qué columna cambió).
-- Escrituras multi-tabla por RPC SECURITY DEFINER: create_product,
-- save_presentation, set_presentation_active, set_supplier_products.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Triggers genéricos
-- ----------------------------------------------------------------------------

-- Asigna el folio con el prefijo del argumento si viene vacío.
create or replace function public.assign_folio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.folio is null or new.folio = '' then
    new.folio := public.next_folio(tg_argv[0]);
  end if;
  return new;
end;
$$;

-- Argumentos: (clave_editar, clave_desactivar). Cambiar `is_active` exige la
-- segunda; cambiar cualquier otra columna exige la primera. Sin sesión
-- (service_role, migraciones) no aplica.
create or replace function public.enforce_write_permissions()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.is_active is distinct from old.is_active
     and not public.has_permission(tg_argv[1]) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = tg_argv[1];
  end if;
  v_old := to_jsonb(old) - 'is_active' - 'updated_at';
  v_new := to_jsonb(new) - 'is_active' - 'updated_at';
  if v_old <> v_new and not public.has_permission(tg_argv[0]) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = tg_argv[0];
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Productos y presentaciones
-- ----------------------------------------------------------------------------

create table public.products (
  id          uuid primary key default gen_random_uuid(),
  folio       text not null unique,
  name        text not null,
  base_unit   text not null default 'pieza',
  min_stock   numeric(14, 3) not null default 0,
  notes       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint products_name_length check (char_length(trim(name)) >= 2),
  constraint products_base_unit_length check (char_length(trim(base_unit)) >= 1),
  constraint products_min_stock_nonneg check (min_stock >= 0)
);

create unique index products_name_unique on public.products (lower(name));
create index products_is_active_idx on public.products (is_active);

create trigger products_assign_folio
  before insert on public.products
  for each row execute function public.assign_folio('PRD-');
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();
create trigger products_enforce_write_permissions
  before update on public.products
  for each row execute function public.enforce_write_permissions('productos.editar', 'productos.desactivar');

create table public.product_presentations (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references public.products (id) on delete cascade,
  name               text not null,
  factor             numeric(14, 3) not null,
  purchase_price     public.money_amount not null default 0,
  general_price      public.money_amount not null default 0,
  wholesale_price    public.money_amount not null default 0,
  wholesale_min_qty  numeric(14, 3),
  is_default         boolean not null default false,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint product_presentations_name_length check (char_length(trim(name)) >= 1),
  constraint product_presentations_factor_positive check (factor > 0),
  constraint product_presentations_prices_nonneg
    check (purchase_price >= 0 and general_price >= 0 and wholesale_price >= 0),
  constraint product_presentations_min_qty_positive
    check (wholesale_min_qty is null or wholesale_min_qty > 0)
);

create unique index product_presentations_name_unique
  on public.product_presentations (product_id, lower(name));
create unique index product_presentations_one_default
  on public.product_presentations (product_id) where is_default;
create index product_presentations_product_idx on public.product_presentations (product_id);

create trigger product_presentations_set_updated_at
  before update on public.product_presentations
  for each row execute function public.set_updated_at();

-- La presentación por defecto no se desactiva ni deja de serlo sin relevo.
create or replace function public.protect_default_presentation()
returns trigger
language plpgsql
as $$
begin
  if old.is_default and new.is_default and not new.is_active then
    raise exception 'default_presentation' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger product_presentations_protect_default
  before update on public.product_presentations
  for each row execute function public.protect_default_presentation();

-- Alta de producto con sus presentaciones (al menos una; una por defecto).
-- p_presentations: [{name, factor, purchase_price, general_price,
--   wholesale_price, wholesale_min_qty, is_default}]
create or replace function public.create_product(
  p_name text,
  p_base_unit text,
  p_min_stock numeric,
  p_presentations jsonb,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id        uuid;
  v_item      jsonb;
  v_count     integer;
  v_defaults  integer;
  v_index     integer := 0;
begin
  perform public.assert_permission('productos.crear');

  if p_name is null or char_length(trim(p_name)) < 2 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_presentations is null or jsonb_typeof(p_presentations) <> 'array' then
    raise exception 'presentation_required' using errcode = 'P0001';
  end if;
  v_count := jsonb_array_length(p_presentations);
  if v_count = 0 then
    raise exception 'presentation_required' using errcode = 'P0001';
  end if;
  select count(*) into v_defaults
  from jsonb_array_elements(p_presentations) e
  where coalesce((e ->> 'is_default')::boolean, false);
  if v_defaults > 1 then
    raise exception 'one_default_presentation' using errcode = 'P0001';
  end if;

  begin
    insert into public.products (name, base_unit, min_stock, notes)
    values (
      trim(p_name),
      coalesce(nullif(trim(p_base_unit), ''), 'pieza'),
      coalesce(p_min_stock, 0),
      nullif(trim(coalesce(p_notes, '')), '')
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'product_name_taken' using errcode = 'P0001';
  end;

  for v_item in select * from jsonb_array_elements(p_presentations) loop
    begin
      insert into public.product_presentations (
        product_id, name, factor, purchase_price, general_price, wholesale_price,
        wholesale_min_qty, is_default
      ) values (
        v_id,
        trim(v_item ->> 'name'),
        (v_item ->> 'factor')::numeric,
        coalesce((v_item ->> 'purchase_price')::numeric, 0),
        coalesce((v_item ->> 'general_price')::numeric, 0),
        coalesce((v_item ->> 'wholesale_price')::numeric, 0),
        nullif(v_item ->> 'wholesale_min_qty', '')::numeric,
        -- Sin ninguna marcada, la primera es la presentación por defecto.
        case when v_defaults = 0 then v_index = 0
             else coalesce((v_item ->> 'is_default')::boolean, false) end
      );
    exception when unique_violation then
      raise exception 'presentation_name_taken' using errcode = 'P0001';
    end;
    v_index := v_index + 1;
  end loop;

  perform public.log_activity(
    'producto.creado', 'product', v_id::text,
    jsonb_build_object('name', trim(p_name), 'presentations', v_count)
  );
  return v_id;
end;
$$;

-- Alta (p_id null) o edición de una presentación. Marcarla por defecto
-- desmarca a la anterior en la misma transacción.
create or replace function public.save_presentation(
  p_product_id uuid,
  p_name text,
  p_factor numeric,
  p_purchase_price numeric,
  p_general_price numeric,
  p_wholesale_price numeric,
  p_wholesale_min_qty numeric default null,
  p_is_default boolean default false,
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid;
  v_current  public.product_presentations%rowtype;
  v_product  text;
begin
  perform public.assert_permission('productos.editar');

  select name into v_product from public.products where id = p_product_id;
  if v_product is null then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  if p_name is null or char_length(trim(p_name)) < 1 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_factor is null or p_factor <= 0 then
    raise exception 'invalid_factor' using errcode = 'P0001';
  end if;

  if p_id is not null then
    select * into v_current from public.product_presentations where id = p_id and product_id = p_product_id;
    if not found then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_current.is_default and not coalesce(p_is_default, false) then
      raise exception 'default_required' using errcode = 'P0001';
    end if;
  end if;

  if coalesce(p_is_default, false) then
    update public.product_presentations
    set is_default = false
    where product_id = p_product_id and is_default and id is distinct from p_id;
  end if;

  begin
    if p_id is null then
      insert into public.product_presentations (
        product_id, name, factor, purchase_price, general_price, wholesale_price,
        wholesale_min_qty, is_default
      ) values (
        p_product_id, trim(p_name), p_factor,
        coalesce(p_purchase_price, 0), coalesce(p_general_price, 0), coalesce(p_wholesale_price, 0),
        p_wholesale_min_qty, coalesce(p_is_default, false)
      )
      returning id into v_id;
    else
      update public.product_presentations
      set name = trim(p_name),
          factor = p_factor,
          purchase_price = coalesce(p_purchase_price, 0),
          general_price = coalesce(p_general_price, 0),
          wholesale_price = coalesce(p_wholesale_price, 0),
          wholesale_min_qty = p_wholesale_min_qty,
          is_default = coalesce(p_is_default, false),
          is_active = case when coalesce(p_is_default, false) then true else is_active end
      where id = p_id;
      v_id := p_id;
    end if;
  exception when unique_violation then
    raise exception 'presentation_name_taken' using errcode = 'P0001';
  end;

  perform public.log_activity(
    case when p_id is null then 'presentacion.creada' else 'presentacion.editada' end,
    'product', p_product_id::text,
    jsonb_build_object('name', v_product, 'presentation', trim(p_name), 'presentation_id', v_id)
  );
  return v_id;
end;
$$;

-- Desactiva o reactiva una presentación (la por defecto no se desactiva).
create or replace function public.set_presentation_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row      public.product_presentations%rowtype;
  v_product  text;
begin
  perform public.assert_permission('productos.editar');

  select * into v_row from public.product_presentations where id = p_id;
  if not found then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;
  if v_row.is_default and not p_active then
    raise exception 'default_presentation' using errcode = 'P0001';
  end if;
  if v_row.is_active = p_active then
    return;
  end if;

  update public.product_presentations set is_active = p_active where id = p_id;

  select name into v_product from public.products where id = v_row.product_id;
  perform public.log_activity(
    case when p_active then 'presentacion.reactivada' else 'presentacion.desactivada' end,
    'product', v_row.product_id::text,
    jsonb_build_object('name', v_product, 'presentation', v_row.name, 'presentation_id', p_id)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Clientes
-- ----------------------------------------------------------------------------

create table public.customers (
  id                uuid primary key default gen_random_uuid(),
  folio             text not null unique,
  name              text not null,
  business_name     text,
  phone             text,
  email             text,
  address           text,
  rfc               text,
  customer_type_id  uuid not null references public.customer_types (id) on delete restrict,
  zone_id           uuid references public.zones (id) on delete set null,
  branch            text,
  credit_limit      public.money_amount not null default 0,
  credit_days       integer not null default 0,
  maps_url          text,
  notes             text,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint customers_name_length check (char_length(trim(name)) >= 2),
  constraint customers_credit_limit_nonneg check (credit_limit >= 0),
  constraint customers_credit_days_nonneg check (credit_days >= 0)
);

create index customers_name_idx on public.customers (lower(name));
create index customers_phone_idx on public.customers (phone);
create index customers_type_idx on public.customers (customer_type_id);
create index customers_zone_idx on public.customers (zone_id);
create index customers_is_active_idx on public.customers (is_active);

create trigger customers_assign_folio
  before insert on public.customers
  for each row execute function public.assign_folio('CLI-');
create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();
create trigger customers_enforce_write_permissions
  before update on public.customers
  for each row execute function public.enforce_write_permissions('clientes.editar', 'clientes.desactivar');

-- ----------------------------------------------------------------------------
-- 4. Proveedores
-- ----------------------------------------------------------------------------

create table public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  folio       text not null unique,
  name        text not null,
  company     text,
  phone       text,
  email       text,
  address     text,
  notes       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint suppliers_name_length check (char_length(trim(name)) >= 2)
);

create index suppliers_name_idx on public.suppliers (lower(name));
create index suppliers_is_active_idx on public.suppliers (is_active);

create trigger suppliers_assign_folio
  before insert on public.suppliers
  for each row execute function public.assign_folio('PRV-');
create trigger suppliers_set_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();
create trigger suppliers_enforce_write_permissions
  before update on public.suppliers
  for each row execute function public.enforce_write_permissions('proveedores.editar', 'proveedores.desactivar');

create table public.supplier_products (
  supplier_id  uuid not null references public.suppliers (id) on delete cascade,
  product_id   uuid not null references public.products (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (supplier_id, product_id)
);

create index supplier_products_product_idx on public.supplier_products (product_id);

-- Reemplaza la lista de productos que surte un proveedor.
create or replace function public.set_supplier_products(p_supplier_id uuid, p_product_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name  text;
  v_ids   uuid[];
begin
  perform public.assert_permission('proveedores.editar');

  select name into v_name from public.suppliers where id = p_supplier_id;
  if v_name is null then
    raise exception 'supplier_not_found' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct id), '{}')
  into v_ids
  from public.products
  where id = any (coalesce(p_product_ids, '{}'));

  delete from public.supplier_products
  where supplier_id = p_supplier_id and not (product_id = any (v_ids));

  insert into public.supplier_products (supplier_id, product_id)
  select p_supplier_id, unnest(v_ids)
  on conflict do nothing;

  perform public.log_activity(
    'proveedor.productos', 'supplier', p_supplier_id::text,
    jsonb_build_object('name', v_name, 'products', coalesce(array_length(v_ids, 1), 0))
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. RLS
-- ----------------------------------------------------------------------------

alter table public.products              enable row level security;
alter table public.product_presentations enable row level security;
alter table public.customers             enable row level security;
alter table public.suppliers             enable row level security;
alter table public.supplier_products     enable row level security;

create policy products_select on public.products
  for select to authenticated using (public.has_permission('productos.ver'));
-- Alta solo por RPC create_product (producto + presentaciones en una transacción).
create policy products_update on public.products
  for update to authenticated
  using (public.has_permission('productos.editar') or public.has_permission('productos.desactivar'))
  with check (public.has_permission('productos.editar') or public.has_permission('productos.desactivar'));

create policy product_presentations_select on public.product_presentations
  for select to authenticated using (public.has_permission('productos.ver'));
-- Escrituras solo por RPC (save_presentation, set_presentation_active).

create policy customers_select on public.customers
  for select to authenticated using (public.has_permission('clientes.ver'));
create policy customers_insert on public.customers
  for insert to authenticated with check (public.has_permission('clientes.crear'));
create policy customers_update on public.customers
  for update to authenticated
  using (public.has_permission('clientes.editar') or public.has_permission('clientes.desactivar'))
  with check (public.has_permission('clientes.editar') or public.has_permission('clientes.desactivar'));

create policy suppliers_select on public.suppliers
  for select to authenticated using (public.has_permission('proveedores.ver'));
create policy suppliers_insert on public.suppliers
  for insert to authenticated with check (public.has_permission('proveedores.crear'));
create policy suppliers_update on public.suppliers
  for update to authenticated
  using (public.has_permission('proveedores.editar') or public.has_permission('proveedores.desactivar'))
  with check (public.has_permission('proveedores.editar') or public.has_permission('proveedores.desactivar'));

create policy supplier_products_select on public.supplier_products
  for select to authenticated using (public.has_permission('proveedores.ver'));
-- Escrituras solo por RPC set_supplier_products.
