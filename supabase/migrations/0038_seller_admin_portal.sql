-- ============================================================================
-- LA YEMA · 0038 · El Vendedor admin conserva su portal (10/11/2026)
-- ============================================================================
-- Pedido de Alex: los vendedores que pasaron a «Vendedor admin» (0037) siguen
-- usando su portal (Clientes y Mis pedidos) además de todo lo del
-- Administrador.
--
--   · `vendedor_admin` suma `portal.pedidos` y `portal.clientes`. El
--     Administrador sigue sin ellos. A quien tiene el portal y además la
--     oficina, la app le pone el portal en su propia sección del menú
--     (`lib/navigation.ts`), así no ve dos «Clientes».
--   · `save_role` solo pide tener los permisos que se AGREGAN. Antes pedía
--     tener todos los del rol, así que el Administrador, que no tiene el
--     portal, no podía guardar ningún cambio del rol Vendedor (y ahora
--     tampoco del Vendedor admin): «Solo puedes asignar permisos que tú
--     también tienes». Lo que el rol ya tenía se conserva aunque quien edita
--     no lo tenga, y quitarlo también se puede (no le da poder a nadie). Un rol
--     nuevo sigue pidiendo tener todo lo que lleva.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. El portal para el Vendedor admin
-- ----------------------------------------------------------------------------

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array['portal.pedidos', 'portal.clientes']) as k
where r.code = 'vendedor_admin'
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 2. save_role: solo se exige tener lo que se agrega
-- ----------------------------------------------------------------------------

-- Igual que en la 0002 salvo la regla de permisos:
--   - Nivel: siempre mayor que el del usuario actual; los roles de sistema no
--     cambian de nivel ni de nombre.
--   - Permisos: los que se agregan tienen que ser del usuario actual; los que
--     el rol ya tenía se pueden conservar o quitar.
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
  v_role     public.roles%rowtype;
  v_id       uuid;
  v_key      text;
  v_keys     text[];
  v_current  text[] := '{}';
begin
  perform public.assert_permission('configuracion.roles');

  select coalesce(array_agg(distinct k), '{}')
  into v_keys
  from unnest(coalesce(p_permission_keys, '{}')) as k;

  -- Lo que el rol ya tiene (al editarlo). La jerarquía se revisa más abajo:
  -- si el rol no es administrable, la llamada falla completa.
  if p_id is not null then
    select coalesce(array_agg(permission_key), '{}')
    into v_current
    from public.role_permissions
    where role_id = p_id;
  end if;

  foreach v_key in array v_keys loop
    if not exists (select 1 from public.permissions where key = v_key) then
      raise exception 'permission_unknown' using errcode = 'P0001', detail = v_key;
    end if;
    if not public.has_permission(v_key) and not (v_key = any (v_current)) then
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
