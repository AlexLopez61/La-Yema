-- ============================================================================
-- 0020 · Foto del cliente (pedido de Alex, 27/09/2026)
-- ----------------------------------------------------------------------------
-- Igual que las fotos de productos de la 0019: la foto (logotipo, fachada o
-- quien recibe) vive en un bucket privado y en la base solo se guarda su RUTA.
--
--   cliente/<id>/imagen-<uuid>.jpg
--
-- El cliente se escribe por tabla (no hay RPC), así que la foto entra y sale
-- con el resto de sus datos bajo la RLS de `clientes.crear` / `clientes.editar`.
-- ============================================================================

alter table public.customers
  add column if not exists image_path text;

comment on column public.customers.image_path is
  'Ruta de la foto en el bucket `clientes` de Storage; null = sin foto.';

-- ----------------------------------------------------------------------------
-- Storage: bucket privado `clientes`
-- ----------------------------------------------------------------------------
-- Leer: cualquier usuario activo (la foto acompaña al cliente en su lista, su
-- ficha y el buscador de la nota). Escribir y borrar: quien puede crear o
-- editar clientes. Al reemplazar una foto la app borra la anterior.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clientes', 'clientes', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy clientes_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'clientes' and public.is_active_user());

create policy clientes_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'clientes'
    and (storage.foldername(name))[1] = 'cliente'
    and public.has_any_permission(array['clientes.crear', 'clientes.editar'])
  );

create policy clientes_objects_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'clientes'
    and public.has_any_permission(array['clientes.crear', 'clientes.editar'])
  );
