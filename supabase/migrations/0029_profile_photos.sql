-- ============================================================================
-- 0029 · Foto de perfil de los usuarios (pedido de Alex, 03/11/2026)
-- ----------------------------------------------------------------------------
-- Igual que las fotos de clientes (0020): la foto vive en un bucket privado y
-- en la base solo se guarda su RUTA.
--
--   usuario/<id>/foto-<uuid>.jpg
--
-- `profiles` solo se escribe por RPC (0002), así que la foto también:
-- `set_profile_photo` la pone, la cambia o la quita. Cada quien cambia la suya;
-- la de otra persona, quien administra usuarios y solo si su rol es de nivel
-- inferior, la misma regla de `admin_update_user`.
-- ============================================================================

alter table public.profiles
  add column if not exists avatar_path text;

comment on column public.profiles.avatar_path is
  'Ruta de la foto en el bucket `usuarios` de Storage; null = sin foto (se ven las iniciales).';

-- ----------------------------------------------------------------------------
-- ¿Puede el usuario actual cambiar la foto de este perfil?
-- ----------------------------------------------------------------------------
-- La suya, siempre; la de otro, con `configuracion.usuarios` y solo si el rol
-- de esa persona es de nivel inferior. Recibe texto porque Storage nombra la
-- carpeta, y un id que no existe simplemente no se puede editar.

create or replace function public.can_edit_profile_photo(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.is_active_user()
      and (
        p_user_id = auth.uid()::text
        or (
          public.has_permission('configuracion.usuarios')
          and exists (
            select 1
            from public.profiles p
            join public.roles r on r.id = p.role_id
            where p.id::text = p_user_id
              and r.level > public.current_role_level()
          )
        )
      ),
    false
  );
$$;

-- ----------------------------------------------------------------------------
-- set_profile_photo: pone, cambia o quita (p_path null) la foto
-- ----------------------------------------------------------------------------
-- Devuelve la ruta anterior para que la app borre ese archivo de Storage; si
-- no cambió nada, devuelve la misma. La ruta tiene que vivir en la carpeta de
-- ESE usuario: nadie apunta su perfil a la foto de otra persona.

create or replace function public.set_profile_photo(p_user_id uuid, p_path text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target  public.profiles%rowtype;
  v_level   integer;
  v_path    text := nullif(btrim(p_path), '');
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;

  if p_user_id <> auth.uid() then
    perform public.assert_permission('configuracion.usuarios');
    select level into v_level from public.roles where id = v_target.role_id;
    perform public.assert_manageable_level(v_level);
  end if;

  if v_path is not null
     and (v_path not like ('usuario/' || p_user_id::text || '/%') or v_path like '%..%') then
    raise exception 'invalid_photo_path' using errcode = 'P0001';
  end if;

  if v_target.avatar_path is not distinct from v_path then
    return v_target.avatar_path;
  end if;

  update public.profiles set avatar_path = v_path where id = p_user_id;

  perform public.log_activity(
    case when v_path is null then 'usuario.foto_quitada' else 'usuario.foto' end,
    'profile',
    p_user_id::text,
    jsonb_build_object('full_name', v_target.full_name)
  );

  return v_target.avatar_path;
end;
$$;

-- ----------------------------------------------------------------------------
-- Storage: bucket privado `usuarios`
-- ----------------------------------------------------------------------------
-- Leer: cualquier usuario activo (la foto acompaña a la persona en el menú, en
-- Usuarios, en la actividad y en las fichas). Escribir y borrar: quien puede
-- cambiar la foto de ESE perfil. Al reemplazar una foto la app borra la
-- anterior.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('usuarios', 'usuarios', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy usuarios_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'usuarios' and public.is_active_user());

create policy usuarios_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'usuarios'
    and (storage.foldername(name))[1] = 'usuario'
    and public.can_edit_profile_photo((storage.foldername(name))[2])
  );

create policy usuarios_objects_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'usuarios'
    and (storage.foldername(name))[1] = 'usuario'
    and public.can_edit_profile_photo((storage.foldername(name))[2])
  );
