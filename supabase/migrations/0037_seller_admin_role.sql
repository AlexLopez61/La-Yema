-- ============================================================================
-- LA YEMA · 0037 · Rol «Vendedor admin» (10/11/2026)
-- ============================================================================
-- Pedido de Alex: un rol que se llame «Vendedor admin» con los mismos permisos
-- que el Administrador.
--
--   · Rol de sistema `vendedor_admin`, nivel 2: justo debajo del
--     Administrador. Con el mismo nivel 1 nadie podría administrar a sus
--     usuarios (la jerarquía pide un nivel MAYOR que el propio): el
--     Administrador no podría editarlos, cambiarles el rol ni desactivarlos.
--     Con el 2, ellos administran a todos los demás roles (Empleado, Encargado
--     de compras, Repartidor, Vendedor y los que se creen del 3 en adelante),
--     pero no al Administrador ni a su propio rol.
--   · Lleva todo lo que hoy tiene el Administrador. Como él, no trae el portal
--     de vendedores (`portal.pedidos`, `portal.clientes`): con esos dos el menú
--     se duplica (Clientes y Pedidos de la oficina más los del portal).
--   · Sigue al Administrador: un permiso que una migración le dé después al
--     Administrador también le llega a este rol (trigger), así no se queda
--     atrás. Un permiso que se borra del catálogo se va de los dos por la
--     cascada de siempre.
--   · `last_admin` sigue cuidando solo al Administrador: el sistema no se
--     puede quedar sin un Administrador activo aunque haya Vendedores admin.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rol
-- ----------------------------------------------------------------------------

-- Un «Vendedor admin» creado a mano antes de esta migración se adopta (el
-- nombre de un rol es único) en lugar de chocar con él.
update public.roles
set code = 'vendedor_admin', level = 2, is_system = true, is_active = true
where code is null and lower(trim(name)) = 'vendedor admin';

insert into public.roles (code, name, level, is_system)
select 'vendedor_admin', 'Vendedor admin', 2, true
where not exists (select 1 from public.roles where code = 'vendedor_admin');

-- ----------------------------------------------------------------------------
-- 2. Los permisos del Administrador
-- ----------------------------------------------------------------------------

insert into public.role_permissions (role_id, permission_key)
select v.id, rp.permission_key
from public.roles v
join public.roles a on a.code = 'admin'
join public.role_permissions rp on rp.role_id = a.id
where v.code = 'vendedor_admin'
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 3. Lo que gane el Administrador, lo gana también el Vendedor admin
-- ----------------------------------------------------------------------------

create or replace function public.mirror_admin_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.roles where id = new.role_id and code = 'admin') then
    insert into public.role_permissions (role_id, permission_key)
    select r.id, new.permission_key
    from public.roles r
    where r.code = 'vendedor_admin'
    on conflict do nothing;
  end if;
  return null;
end;
$$;

revoke execute on function public.mirror_admin_permissions() from public, anon, authenticated;

create trigger role_permissions_mirror_admin
  after insert on public.role_permissions
  for each row execute function public.mirror_admin_permissions();
