-- ============================================================================
-- 0002 · Acceso: roles, permisos, perfiles y bitácora
--
--   roles              — roles con nivel jerárquico (1 = más alto). `is_system`
--                        (Administrador, Empleado) no se borran ni cambian de
--                        nivel; `code` los identifica aunque cambie el nombre.
--   permissions        — catálogo cerrado `modulo.accion` (semilla aquí; no se
--                        edita desde la app).
--   role_permissions   — matriz rol × permiso.
--   profiles           — espejo de auth.users con rol, almacén por defecto y
--                        estado. Lo crea un trigger al insertar en auth.users.
--   activity_log       — bitácora que alimenta toda RPC de escritura.
--
-- Helpers de RLS: is_active_user(), current_role_level(), has_permission(key),
-- my_permissions(). Escrituras solo por RPC SECURITY DEFINER (admin_update_user,
-- admin_set_user_active, save_role, set_role_active, log_activity).
--
-- Jerarquía (también en la UI):
--   - Solo se crean/editan/desactivan usuarios cuyo rol tenga nivel MAYOR
--     (más bajo) que el propio.
--   - Solo se asignan a un rol permisos que el que asigna ya tiene.
--   - No se puede desactivar al último Administrador activo.
--
-- Los errores de negocio se lanzan como `raise exception '<codigo>'` con
-- errcode P0001; la app traduce el código a un mensaje en español.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------

create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,
  name        text not null,
  level       integer not null,
  is_system   boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint roles_level_min check (level >= 1),
  constraint roles_name_length check (char_length(trim(name)) >= 2)
);

create unique index roles_name_unique on public.roles (lower(name));

create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

create table public.permissions (
  key         text primary key,
  module      text not null,
  action      text not null,
  label       text not null,
  description text,
  sort_order  integer not null default 0,
  constraint permissions_key_format check (key = module || '.' || action)
);

create index permissions_module_idx on public.permissions (module, sort_order);

create table public.role_permissions (
  role_id         uuid not null references public.roles (id) on delete cascade,
  permission_key  text not null references public.permissions (key) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (role_id, permission_key)
);

create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  full_name             text not null,
  email                 text not null,
  role_id               uuid not null references public.roles (id) on delete restrict,
  -- FK a warehouses se agrega en la fase 2 (Inventario).
  default_warehouse_id  uuid,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint profiles_full_name_length check (char_length(trim(full_name)) >= 2)
);

create unique index profiles_email_unique on public.profiles (lower(email));
create index profiles_role_id_idx on public.profiles (role_id);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.activity_log (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles (id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index activity_log_created_at_idx on public.activity_log (created_at desc);
create index activity_log_user_id_idx on public.activity_log (user_id, created_at desc);
create index activity_log_entity_idx on public.activity_log (entity, entity_id);

-- ----------------------------------------------------------------------------
-- 2. Helpers de sesión y permisos
-- ----------------------------------------------------------------------------

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active
  );
$$;

create or replace function public.current_role_level()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select r.level
  from public.profiles p
  join public.roles r on r.id = p.role_id
  where p.id = auth.uid()
    and p.is_active
    and r.is_active;
$$;

create or replace function public.has_permission(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.id = p.role_id
    join public.role_permissions rp on rp.role_id = p.role_id
    where p.id = auth.uid()
      and p.is_active
      and r.is_active
      and rp.permission_key = p_key
  );
$$;

create or replace function public.my_permissions()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select rp.permission_key
  from public.profiles p
  join public.roles r on r.id = p.role_id
  join public.role_permissions rp on rp.role_id = p.role_id
  where p.id = auth.uid()
    and p.is_active
    and r.is_active
  order by rp.permission_key;
$$;

-- Lanza `not_authenticated` o `permission_denied` (detail = clave).
create or replace function public.assert_permission(p_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if not public.has_permission(p_key) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = p_key;
  end if;
end;
$$;

-- Lanza `hierarchy_violation` si el nivel dado no es MAYOR (más bajo) que el
-- del usuario actual. Se usa tanto para el rol de un usuario objetivo como
-- para el nivel de un rol que se crea o edita.
create or replace function public.assert_manageable_level(p_level integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mine integer;
begin
  v_mine := public.current_role_level();
  if v_mine is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_level is null or p_level <= v_mine then
    raise exception 'hierarchy_violation' using errcode = 'P0001';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Bitácora
-- ----------------------------------------------------------------------------

create or replace function public.log_activity(
  p_action text,
  p_entity text,
  p_entity_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  insert into public.activity_log (user_id, action, entity, entity_id, metadata)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Perfiles: alta automática desde auth.users y protección del último admin
-- ----------------------------------------------------------------------------

-- Al insertar en auth.users (Admin API o dashboard de Supabase) se crea el
-- perfil. `raw_user_meta_data` puede traer full_name, role_id y
-- default_warehouse_id; sin role_id válido, el PRIMER usuario del sistema es
-- Administrador y los siguientes son Empleado.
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

  insert into public.profiles (id, full_name, email, role_id, default_warehouse_id)
  values (new.id, v_name, coalesce(new.email, ''), v_role_id, v_warehouse);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Mantiene profiles.email sincronizado si el correo cambia en auth.
create or replace function public.handle_auth_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_auth_user_email_change();

-- Nunca se queda el sistema sin un Administrador activo, ni siquiera vía
-- service_role.
create or replace function public.protect_last_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_role uuid;
begin
  select id into v_admin_role from public.roles where code = 'admin';
  if old.is_active
     and old.role_id = v_admin_role
     and (not new.is_active or new.role_id <> v_admin_role) then
    if not exists (
      select 1 from public.profiles
      where role_id = v_admin_role and is_active and id <> old.id
    ) then
      raise exception 'last_admin' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_protect_last_admin
  before update on public.profiles
  for each row execute function public.protect_last_admin();

-- ----------------------------------------------------------------------------
-- 5. RPCs de usuarios
-- ----------------------------------------------------------------------------

-- Edita nombre, rol y almacén por defecto de un usuario de nivel inferior.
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

  update public.profiles
  set full_name = trim(p_full_name),
      role_id = p_role_id,
      default_warehouse_id = p_default_warehouse_id
  where id = p_user_id;

  perform public.log_activity(
    'usuario.editado',
    'profile',
    p_user_id::text,
    jsonb_build_object('full_name', trim(p_full_name), 'role_id', p_role_id)
  );
end;
$$;

-- Desactiva o reactiva un usuario de nivel inferior.
create or replace function public.admin_set_user_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target  public.profiles%rowtype;
  v_level   integer;
begin
  perform public.assert_permission('configuracion.usuarios');

  if p_user_id = auth.uid() then
    raise exception 'self_edit' using errcode = 'P0001';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;

  select level into v_level from public.roles where id = v_target.role_id;
  perform public.assert_manageable_level(v_level);

  if v_target.is_active = p_active then
    return;
  end if;

  update public.profiles set is_active = p_active where id = p_user_id;

  perform public.log_activity(
    case when p_active then 'usuario.reactivado' else 'usuario.desactivado' end,
    'profile',
    p_user_id::text,
    jsonb_build_object('full_name', v_target.full_name)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPCs de roles
-- ----------------------------------------------------------------------------

-- Crea (p_id null) o edita un rol y reemplaza su matriz de permisos.
--   - Nivel: siempre mayor que el del usuario actual; los roles de sistema no
--     cambian de nivel ni de nombre.
--   - Permisos: solo claves que el usuario actual ya tiene.
create or replace function public.save_role(
  p_name text,
  p_level integer,
  p_permission_keys text[],
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role   public.roles%rowtype;
  v_id     uuid;
  v_key    text;
  v_keys   text[];
begin
  perform public.assert_permission('configuracion.roles');

  select coalesce(array_agg(distinct k), '{}')
  into v_keys
  from unnest(coalesce(p_permission_keys, '{}')) as k;

  foreach v_key in array v_keys loop
    if not exists (select 1 from public.permissions where key = v_key) then
      raise exception 'permission_unknown' using errcode = 'P0001', detail = v_key;
    end if;
    if not public.has_permission(v_key) then
      raise exception 'permission_not_owned' using errcode = 'P0001', detail = v_key;
    end if;
  end loop;

  if p_id is null then
    if p_name is null or char_length(trim(p_name)) < 2 then
      raise exception 'invalid_name' using errcode = 'P0001';
    end if;
    perform public.assert_manageable_level(p_level);

    begin
      insert into public.roles (name, level) values (trim(p_name), p_level) returning id into v_id;
    exception when unique_violation then
      raise exception 'role_name_taken' using errcode = 'P0001';
    end;

    perform public.log_activity(
      'rol.creado', 'role', v_id::text,
      jsonb_build_object('name', trim(p_name), 'level', p_level, 'permissions', to_jsonb(v_keys))
    );
  else
    select * into v_role from public.roles where id = p_id;
    if not found then
      raise exception 'role_not_found' using errcode = 'P0001';
    end if;
    perform public.assert_manageable_level(v_role.level);

    if not v_role.is_system then
      if p_name is null or char_length(trim(p_name)) < 2 then
        raise exception 'invalid_name' using errcode = 'P0001';
      end if;
      perform public.assert_manageable_level(p_level);
      begin
        update public.roles set name = trim(p_name), level = p_level where id = p_id;
      exception when unique_violation then
        raise exception 'role_name_taken' using errcode = 'P0001';
      end;
    end if;

    v_id := p_id;
    perform public.log_activity(
      'rol.editado', 'role', v_id::text,
      jsonb_build_object(
        'name', case when v_role.is_system then v_role.name else trim(p_name) end,
        'level', case when v_role.is_system then v_role.level else p_level end,
        'permissions', to_jsonb(v_keys)
      )
    );
  end if;

  delete from public.role_permissions where role_id = v_id;
  insert into public.role_permissions (role_id, permission_key)
  select v_id, k from unnest(v_keys) as k;

  return v_id;
end;
$$;

-- Desactiva (si no tiene usuarios activos) o reactiva un rol no de sistema.
create or replace function public.set_role_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.roles%rowtype;
begin
  perform public.assert_permission('configuracion.roles');

  select * into v_role from public.roles where id = p_id;
  if not found then
    raise exception 'role_not_found' using errcode = 'P0001';
  end if;
  if v_role.is_system then
    raise exception 'system_role' using errcode = 'P0001';
  end if;
  perform public.assert_manageable_level(v_role.level);

  if not p_active and exists (
    select 1 from public.profiles where role_id = p_id and is_active
  ) then
    raise exception 'role_in_use' using errcode = 'P0001';
  end if;

  if v_role.is_active = p_active then
    return;
  end if;

  update public.roles set is_active = p_active where id = p_id;

  perform public.log_activity(
    case when p_active then 'rol.reactivado' else 'rol.desactivado' end,
    'role', p_id::text, jsonb_build_object('name', v_role.name)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. RLS — lecturas para usuarios activos; escrituras solo por RPC
-- ----------------------------------------------------------------------------

alter table public.roles            enable row level security;
alter table public.permissions      enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles         enable row level security;
alter table public.activity_log     enable row level security;

create policy roles_select on public.roles
  for select to authenticated using (public.is_active_user());

create policy permissions_select on public.permissions
  for select to authenticated using (public.is_active_user());

create policy role_permissions_select on public.role_permissions
  for select to authenticated using (public.is_active_user());

create policy profiles_select on public.profiles
  for select to authenticated using (public.is_active_user());

create policy activity_log_select on public.activity_log
  for select to authenticated using (public.has_permission('configuracion.actividad'));

-- Las funciones internas no se exponen como RPC.
revoke execute on function public.assert_permission(text) from public, anon, authenticated;
revoke execute on function public.assert_manageable_level(integer) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. Semillas: permisos y roles
-- ----------------------------------------------------------------------------

insert into public.permissions (key, module, action, label, sort_order) values
  ('clientes.ver',            'clientes',      'ver',             'Ver clientes',                        10),
  ('clientes.crear',          'clientes',      'crear',           'Crear clientes',                      11),
  ('clientes.editar',         'clientes',      'editar',          'Editar clientes',                     12),
  ('clientes.desactivar',     'clientes',      'desactivar',      'Desactivar clientes',                 13),

  ('productos.ver',           'productos',     'ver',             'Ver productos',                       20),
  ('productos.crear',         'productos',     'crear',           'Crear productos',                     21),
  ('productos.editar',        'productos',     'editar',          'Editar productos',                    22),
  ('productos.desactivar',    'productos',     'desactivar',      'Desactivar productos',                23),

  ('proveedores.ver',         'proveedores',   'ver',             'Ver proveedores',                     30),
  ('proveedores.crear',       'proveedores',   'crear',           'Crear proveedores',                   31),
  ('proveedores.editar',      'proveedores',   'editar',          'Editar proveedores',                  32),
  ('proveedores.desactivar',  'proveedores',   'desactivar',      'Desactivar proveedores',              33),

  ('inventario.ver',          'inventario',    'ver',             'Ver existencias y movimientos',       40),
  ('inventario.ajustar',      'inventario',    'ajustar',         'Ajustar existencias',                 41),
  ('inventario.trasladar',    'inventario',    'trasladar',       'Trasladar entre almacenes',           42),
  ('inventario.merma',        'inventario',    'merma',           'Registrar merma',                     43),

  ('compras.ver',             'compras',       'ver',             'Ver compras',                         50),
  ('compras.registrar',       'compras',       'registrar',       'Registrar compras',                   51),

  ('precios.ver',             'precios',       'ver',             'Ver precios especiales',              60),
  ('precios.editar',          'precios',       'editar',          'Editar precios especiales',           61),

  ('cotizaciones.ver',        'cotizaciones',  'ver',             'Ver cotizaciones',                    70),
  ('cotizaciones.crear',      'cotizaciones',  'crear',           'Crear cotizaciones',                  71),
  ('cotizaciones.editar',     'cotizaciones',  'editar',          'Editar cotizaciones',                 72),
  ('cotizaciones.convertir',  'cotizaciones',  'convertir',       'Convertir cotización en venta',       73),

  ('ventas.ver',              'ventas',        'ver',             'Ver ventas',                          80),
  ('ventas.crear',            'ventas',        'crear',           'Registrar ventas',                    81),
  ('ventas.modificar',        'ventas',        'modificar',       'Modificar ventas',                    82),
  ('ventas.cancelar',         'ventas',        'cancelar',        'Cancelar ventas',                     83),
  ('ventas.cambiar_precio',   'ventas',        'cambiar_precio',  'Cambiar el precio de una línea',      84),
  ('ventas.exceder_credito',  'ventas',        'exceder_credito', 'Vender por encima del límite de crédito', 85),

  ('cobranza.ver',            'cobranza',      'ver',             'Ver cuentas por cobrar',              90),
  ('cobranza.registrar_abono','cobranza',      'registrar_abono', 'Registrar abonos',                    91),

  ('ingresos.ver',            'ingresos',      'ver',             'Ver ingresos',                        100),
  ('ingresos.registrar',      'ingresos',      'registrar',       'Registrar ingresos manuales',         101),

  ('egresos.ver',             'egresos',       'ver',             'Ver egresos',                         110),
  ('egresos.registrar',       'egresos',       'registrar',       'Registrar egresos',                   111),

  ('caja.ver',                'caja',          'ver',             'Ver caja y cortes',                   120),
  ('caja.corte',              'caja',          'corte',           'Cerrar el corte del día',             121),

  ('reportes.ver',            'reportes',      'ver',             'Ver reportes',                        130),
  ('reportes.ver_finanzas',   'reportes',      'ver_finanzas',    'Ver utilidad, egresos y cuentas por cobrar', 131),
  ('reportes.exportar',       'reportes',      'exportar',        'Exportar CSV',                        132),

  ('configuracion.catalogos', 'configuracion', 'catalogos',       'Administrar catálogos',               140),
  ('configuracion.usuarios',  'configuracion', 'usuarios',        'Administrar usuarios',                141),
  ('configuracion.roles',     'configuracion', 'roles',           'Administrar roles y permisos',        142),
  ('configuracion.actividad', 'configuracion', 'actividad',       'Ver la actividad del sistema',        143);

insert into public.roles (code, name, level, is_system) values
  ('admin',    'Administrador', 1,  true),
  ('empleado', 'Empleado',      10, true);

-- Administrador: todos los permisos.
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key
from public.roles r
cross join public.permissions p
where r.code = 'admin';

-- Empleado: operación diaria sin configuración ni finanzas.
insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array[
  'clientes.ver', 'clientes.crear', 'clientes.editar',
  'productos.ver',
  'inventario.ver',
  'cotizaciones.ver', 'cotizaciones.crear', 'cotizaciones.editar',
  'ventas.ver', 'ventas.crear',
  'cobranza.ver', 'cobranza.registrar_abono',
  'reportes.ver'
]) as k
where r.code = 'empleado';
