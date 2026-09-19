-- ============================================================================
-- 0005 · Inventario (Fase 2)
--
--   warehouses           — Bodega + un almacén por vehículo de reparto. Se
--                          editan en Configuración › Catálogos. Un almacén con
--                          existencia no se desactiva.
--   inventory_movements  — libro de movimientos en unidad base, con signo.
--                          Inmutable: nadie actualiza ni borra; las
--                          correcciones son otro movimiento.
--   expenses             — egresos (esquema definitivo de la fase 6). Aquí
--                          solo los crea `register_shrinkage`; el alta manual
--                          y la pantalla llegan con Caja.
--   stock_balances       — vista (warehouse_id, product_id, qty).
--   stock_totals         — vista (product_id, qty, is_low).
--
-- RPCs SECURITY DEFINER: adjust_stock, transfer_stock, register_shrinkage.
-- La app nunca inserta movimientos ni egresos directamente. Cada RPC deja
-- rastro en activity_log.
-- ============================================================================

create type public.warehouse_kind as enum ('bodega', 'vehiculo');

create type public.inventory_movement_kind as enum (
  'compra', 'venta', 'ajuste', 'merma', 'traslado_salida', 'traslado_entrada', 'cancelacion'
);

-- Cómo se mueve el dinero. El crédito no es un método de pago: vive en la
-- venta (fase 5).
create type public.money_method as enum ('efectivo', 'transferencia', 'tarjeta');

-- ----------------------------------------------------------------------------
-- 1. Helpers
-- ----------------------------------------------------------------------------

-- «Hoy» del negocio. El servidor corre en UTC; de noche en México ya sería
-- mañana.
create or replace function public.business_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'America/Mexico_City')::date;
$$;

-- Plural sencillo de la unidad base (espejo de `unitLabel` en
-- lib/products/model.ts): 1 pieza · 12 piezas · 2 kg.
create or replace function public.unit_label(p_unit text, p_n numeric)
returns text
language sql
immutable
as $$
  select case
    when p_n = 1 or char_length(trim(p_unit)) <= 3 then trim(p_unit)
    when trim(p_unit) ~* '[sx]$' then trim(p_unit)
    when trim(p_unit) ~* '[aeiouáéíóú]$' then trim(p_unit) || 's'
    else trim(p_unit) || 'es'
  end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Almacenes
-- ----------------------------------------------------------------------------

create table public.warehouses (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        public.warehouse_kind not null default 'vehiculo',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint warehouses_name_length check (char_length(trim(name)) >= 2)
);

create unique index warehouses_name_unique on public.warehouses (lower(name));

create trigger warehouses_set_updated_at
  before update on public.warehouses
  for each row execute function public.set_updated_at();

-- profiles.default_warehouse_id existe desde la fase 0 sin FK.
update public.profiles set default_warehouse_id = null where default_warehouse_id is not null;
alter table public.profiles
  add constraint profiles_default_warehouse_fk
  foreign key (default_warehouse_id) references public.warehouses (id) on delete set null;

-- ----------------------------------------------------------------------------
-- 3. Movimientos de inventario
-- ----------------------------------------------------------------------------

create table public.inventory_movements (
  id            uuid primary key default gen_random_uuid(),
  warehouse_id  uuid not null references public.warehouses (id) on delete restrict,
  product_id    uuid not null references public.products (id) on delete restrict,
  -- Unidad base del producto, con signo: entradas > 0, salidas < 0.
  qty_base      numeric(14, 3) not null,
  kind          public.inventory_movement_kind not null,
  reason        text,
  -- Origen: 'transfer' (las dos patas comparten ref_id), 'purchase', 'sale'…
  ref_type      text,
  ref_id        uuid,
  user_id       uuid references public.profiles (id) on delete set null,
  notes         text,
  created_at    timestamptz not null default now(),
  constraint inventory_movements_qty_nonzero check (qty_base <> 0),
  constraint inventory_movements_sign check (
    case kind
      when 'compra' then qty_base > 0
      when 'traslado_entrada' then qty_base > 0
      when 'merma' then qty_base < 0
      when 'traslado_salida' then qty_base < 0
      else true
    end
  )
);

create index inventory_movements_stock_idx
  on public.inventory_movements (warehouse_id, product_id);
create index inventory_movements_product_idx on public.inventory_movements (product_id);
create index inventory_movements_created_at_idx on public.inventory_movements (created_at desc);
create index inventory_movements_ref_idx on public.inventory_movements (ref_type, ref_id);

-- Un almacén con existencia no se desactiva (primero se traslada o se ajusta).
create or replace function public.protect_warehouse_with_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.is_active and not new.is_active and exists (
    select 1
    from public.inventory_movements m
    where m.warehouse_id = old.id
    group by m.product_id
    having sum(m.qty_base) <> 0
  ) then
    raise exception 'warehouse_has_stock' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger warehouses_protect_with_stock
  before update on public.warehouses
  for each row execute function public.protect_warehouse_with_stock();

-- ----------------------------------------------------------------------------
-- 4. Vistas de existencias (security_invoker: aplican las RLS de quien consulta)
-- ----------------------------------------------------------------------------

create view public.stock_balances
with (security_invoker = true) as
select
  m.warehouse_id,
  m.product_id,
  sum(m.qty_base)::numeric(14, 3) as qty
from public.inventory_movements m
group by m.warehouse_id, m.product_id;

-- Bajo inventario: hay mínimo configurado y el total ya lo alcanzó.
create view public.stock_totals
with (security_invoker = true) as
select
  p.id as product_id,
  coalesce(sum(m.qty_base), 0)::numeric(14, 3) as qty,
  (p.min_stock > 0 and coalesce(sum(m.qty_base), 0) <= p.min_stock) as is_low
from public.products p
left join public.inventory_movements m on m.product_id = p.id
group by p.id, p.min_stock;

-- ----------------------------------------------------------------------------
-- 5. Egresos
-- ----------------------------------------------------------------------------

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  date         date not null default public.business_today(),
  concept      text not null,
  category_id  uuid not null references public.expense_categories (id) on delete restrict,
  amount       public.money_amount not null,
  -- null = no salió dinero (merma): cuenta para la utilidad, no para la caja.
  method       public.money_method,
  supplier_id  uuid references public.suppliers (id) on delete set null,
  ref_type     text,
  ref_id       uuid,
  notes        text,
  user_id      uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint expenses_concept_length check (char_length(trim(concept)) >= 2),
  constraint expenses_amount_positive check (amount > 0)
);

create index expenses_date_idx on public.expenses (date desc);
create index expenses_category_idx on public.expenses (category_id);
create index expenses_created_at_idx on public.expenses (created_at desc);
create index expenses_ref_idx on public.expenses (ref_type, ref_id);

-- ----------------------------------------------------------------------------
-- 6. RPCs de inventario
-- ----------------------------------------------------------------------------

-- Existencia de un producto en un almacén. Toma un candado transaccional por
-- (almacén, producto) para que dos salidas simultáneas no pasen ambas la
-- validación de existencia.
create or replace function public.lock_stock(p_warehouse_id uuid, p_product_id uuid)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qty numeric;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_warehouse_id::text || ':' || p_product_id::text, 0));
  select coalesce(sum(qty_base), 0) into v_qty
  from public.inventory_movements
  where warehouse_id = p_warehouse_id and product_id = p_product_id;
  return v_qty;
end;
$$;

revoke execute on function public.lock_stock(uuid, uuid) from public, anon, authenticated;

-- Ajuste de existencias: p_qty_base con signo (+ entrada, − salida). Una
-- salida no puede dejar la existencia en negativo.
create or replace function public.adjust_stock(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_qty_base numeric,
  p_reason text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse  public.warehouses%rowtype;
  v_product    public.products%rowtype;
  v_available  numeric;
  v_id         uuid;
begin
  perform public.assert_permission('inventario.ajustar');

  select * into v_warehouse from public.warehouses where id = p_warehouse_id;
  if not found or not v_warehouse.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  select * into v_product from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  if p_qty_base is null or round(p_qty_base, 3) = 0 then
    raise exception 'invalid_qty' using errcode = 'P0001';
  end if;
  if p_qty_base > 0 and not v_product.is_active then
    raise exception 'product_inactive' using errcode = 'P0001';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 2 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;

  v_available := public.lock_stock(p_warehouse_id, p_product_id);
  if v_available + round(p_qty_base, 3) < 0 then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = trim_scale(v_available)::text;
  end if;

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, user_id, notes
  ) values (
    p_warehouse_id, p_product_id, round(p_qty_base, 3), 'ajuste', trim(p_reason), auth.uid(),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_id;

  perform public.log_activity(
    'inventario.ajuste', 'inventory_movement', v_id::text,
    jsonb_build_object(
      'name', v_product.name,
      'warehouse', v_warehouse.name,
      'qty_base', round(p_qty_base, 3),
      'unit', v_product.base_unit,
      'reason', trim(p_reason)
    )
  );
  return v_id;
end;
$$;

-- Traslado entre almacenes: dos movimientos con el mismo ref_id. Falla si el
-- origen no tiene existencia suficiente. Devuelve el id del traslado.
create or replace function public.transfer_stock(
  p_from_warehouse_id uuid,
  p_to_warehouse_id uuid,
  p_product_id uuid,
  p_qty_base numeric,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from       public.warehouses%rowtype;
  v_to         public.warehouses%rowtype;
  v_product    public.products%rowtype;
  v_available  numeric;
  v_qty        numeric;
  v_notes      text;
  v_ref        uuid := gen_random_uuid();
begin
  perform public.assert_permission('inventario.trasladar');

  select * into v_from from public.warehouses where id = p_from_warehouse_id;
  if not found or not v_from.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  select * into v_to from public.warehouses where id = p_to_warehouse_id;
  if not found or not v_to.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  if p_from_warehouse_id = p_to_warehouse_id then
    raise exception 'same_warehouse' using errcode = 'P0001';
  end if;
  select * into v_product from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  v_qty := round(p_qty_base, 3);
  if v_qty is null or v_qty <= 0 then
    raise exception 'invalid_qty' using errcode = 'P0001';
  end if;

  v_available := public.lock_stock(p_from_warehouse_id, p_product_id);
  if v_available < v_qty then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = trim_scale(v_available)::text;
  end if;

  v_notes := nullif(trim(coalesce(p_notes, '')), '');
  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, ref_type, ref_id, user_id, notes
  ) values
    (p_from_warehouse_id, p_product_id, -v_qty, 'traslado_salida', 'transfer', v_ref, auth.uid(), v_notes),
    (p_to_warehouse_id, p_product_id, v_qty, 'traslado_entrada', 'transfer', v_ref, auth.uid(), v_notes);

  perform public.log_activity(
    'inventario.traslado', 'inventory_movement', v_ref::text,
    jsonb_build_object(
      'name', v_product.name,
      'from', v_from.name,
      'to', v_to.name,
      'qty_base', v_qty,
      'unit', v_product.base_unit
    )
  );
  return v_ref;
end;
$$;

-- Merma: movimiento `merma` + egreso automático en la categoría de sistema
-- «Merma» por qty_base × precio de compra de la presentación predeterminada /
-- su factor. Sin precio de compra no hay egreso (amount = 0).
-- Devuelve {movement_id, expense_id, amount}.
create or replace function public.register_shrinkage(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_qty_base numeric,
  p_notes text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse   public.warehouses%rowtype;
  v_product     public.products%rowtype;
  v_available   numeric;
  v_qty         numeric;
  v_unit_cost   numeric;
  v_amount      numeric(14, 2);
  v_category    uuid;
  v_reason      text;
  v_notes       text;
  v_movement    uuid;
  v_expense     uuid;
begin
  perform public.assert_permission('inventario.merma');

  select * into v_warehouse from public.warehouses where id = p_warehouse_id;
  if not found or not v_warehouse.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  select * into v_product from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  v_qty := round(p_qty_base, 3);
  if v_qty is null or v_qty <= 0 then
    raise exception 'invalid_qty' using errcode = 'P0001';
  end if;

  v_available := public.lock_stock(p_warehouse_id, p_product_id);
  if v_available < v_qty then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = trim_scale(v_available)::text;
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  v_notes := nullif(trim(coalesce(p_notes, '')), '');

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, user_id, notes
  ) values (
    p_warehouse_id, p_product_id, -v_qty, 'merma', v_reason, auth.uid(), v_notes
  )
  returning id into v_movement;

  select pp.purchase_price / pp.factor into v_unit_cost
  from public.product_presentations pp
  where pp.product_id = p_product_id and pp.is_default;
  v_amount := round(v_qty * coalesce(v_unit_cost, 0), 2);

  if v_amount > 0 then
    select id into v_category from public.expense_categories where code = 'merma';
    if v_category is null then
      raise exception 'shrinkage_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      concept, category_id, amount, method, ref_type, ref_id, notes, user_id
    ) values (
      'Merma · ' || v_product.name || ' · ' || trim_scale(v_qty)::text || ' '
        || public.unit_label(v_product.base_unit, v_qty),
      v_category, v_amount, null, 'inventory_movement', v_movement,
      coalesce(v_reason || coalesce(' · ' || v_notes, ''), v_notes),
      auth.uid()
    )
    returning id into v_expense;
  end if;

  perform public.log_activity(
    'inventario.merma', 'inventory_movement', v_movement::text,
    jsonb_build_object(
      'name', v_product.name,
      'warehouse', v_warehouse.name,
      'qty_base', v_qty,
      'unit', v_product.base_unit,
      'reason', v_reason,
      'amount', v_amount,
      'expense_id', v_expense
    )
  );

  return jsonb_build_object('movement_id', v_movement, 'expense_id', v_expense, 'amount', v_amount);
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Usuarios: el almacén por defecto debe existir y estar activo
-- ----------------------------------------------------------------------------

create or replace function public.admin_update_user(
  p_user_id uuid,
  p_full_name text,
  p_role_id uuid,
  p_default_warehouse_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target         public.profiles%rowtype;
  v_current_level  integer;
  v_new_level      integer;
begin
  perform public.assert_permission('configuracion.usuarios');

  if p_user_id = auth.uid() then
    raise exception 'self_edit' using errcode = 'P0001';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;

  select level into v_current_level from public.roles where id = v_target.role_id;
  perform public.assert_manageable_level(v_current_level);

  select level into v_new_level from public.roles where id = p_role_id and is_active;
  if v_new_level is null then
    raise exception 'role_not_found' using errcode = 'P0001';
  end if;
  perform public.assert_manageable_level(v_new_level);

  if p_full_name is null or char_length(trim(p_full_name)) < 2 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;

  -- Conservar el almacén que ya tenía aunque se haya desactivado después.
  if p_default_warehouse_id is not null
     and p_default_warehouse_id is distinct from v_target.default_warehouse_id
     and not exists (
       select 1 from public.warehouses where id = p_default_warehouse_id and is_active
     ) then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  update public.profiles
  set full_name = trim(p_full_name),
      role_id = p_role_id,
      default_warehouse_id = p_default_warehouse_id
  where id = p_user_id;

  perform public.log_activity(
    'usuario.editado',
    'profile',
    p_user_id::text,
    jsonb_build_object(
      'full_name', trim(p_full_name),
      'role_id', p_role_id,
      'default_warehouse_id', p_default_warehouse_id
    )
  );
end;
$$;

-- Alta desde auth.users: un default_warehouse_id que no existe se ignora en
-- vez de tumbar la creación de la cuenta (ahora hay FK).
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role_id    uuid;
  v_warehouse  uuid;
  v_name       text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Usuario'
  );
  if char_length(v_name) < 2 then
    v_name := 'Usuario';
  end if;

  begin
    v_role_id := nullif(new.raw_user_meta_data ->> 'role_id', '')::uuid;
  exception when others then
    v_role_id := null;
  end;

  if v_role_id is null
     or not exists (select 1 from public.roles where id = v_role_id and is_active) then
    if not exists (select 1 from public.profiles) then
      select id into v_role_id from public.roles where code = 'admin';
    else
      select id into v_role_id from public.roles where code = 'empleado';
    end if;
  end if;

  begin
    v_warehouse := nullif(new.raw_user_meta_data ->> 'default_warehouse_id', '')::uuid;
  exception when others then
    v_warehouse := null;
  end;
  if v_warehouse is not null
     and not exists (select 1 from public.warehouses where id = v_warehouse and is_active) then
    v_warehouse := null;
  end if;

  insert into public.profiles (id, full_name, email, role_id, default_warehouse_id)
  values (new.id, v_name, coalesce(new.email, ''), v_role_id, v_warehouse);

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. RLS
-- ----------------------------------------------------------------------------

alter table public.warehouses          enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.expenses            enable row level security;

-- Los almacenes los leen todos (selectores de usuarios, ventas, compras).
create policy warehouses_select on public.warehouses
  for select to authenticated using (public.is_active_user());
create policy warehouses_insert on public.warehouses
  for insert to authenticated with check (public.has_permission('configuracion.catalogos'));
create policy warehouses_update on public.warehouses
  for update to authenticated
  using (public.has_permission('configuracion.catalogos'))
  with check (public.has_permission('configuracion.catalogos'));

create policy inventory_movements_select on public.inventory_movements
  for select to authenticated using (public.has_permission('inventario.ver'));
-- Escrituras solo por RPC (adjust_stock, transfer_stock, register_shrinkage…).

create policy expenses_select on public.expenses
  for select to authenticated using (public.has_permission('egresos.ver'));
-- Escrituras solo por RPC; el alta manual llega en la fase 6.

-- Quien ve existencias necesita el nombre y la unidad del producto.
drop policy products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (public.has_permission('productos.ver') or public.has_permission('inventario.ver'));

drop policy product_presentations_select on public.product_presentations;
create policy product_presentations_select on public.product_presentations
  for select to authenticated
  using (public.has_permission('productos.ver') or public.has_permission('inventario.ver'));

-- ----------------------------------------------------------------------------
-- 9. Semilla
-- ----------------------------------------------------------------------------

insert into public.warehouses (name, kind) values ('Bodega', 'bodega');
