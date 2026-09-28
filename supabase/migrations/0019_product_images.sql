-- ============================================================================
-- 0019 · Fotos de productos y presentaciones (pedido de Alex, 27/09/2026)
-- ----------------------------------------------------------------------------
-- Un producto y cada una de sus presentaciones pueden llevar una imagen. Se
-- guarda en el bucket privado `productos` de Storage (igual que las fotos de
-- camionetas en `entregas`): se sube con la sesión del usuario y se lee con
-- URLs firmadas. La columna guarda la RUTA, nunca la URL.
--
--   producto/<id>/imagen-<uuid>.jpg
--   presentacion/<id>/imagen-<uuid>.jpg
--
-- Quien no tiene su propia imagen se muestra con la del producto (eso lo
-- resuelve la app al leer, no la base).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Columnas
-- ----------------------------------------------------------------------------

alter table public.products
  add column if not exists image_path text;

alter table public.product_presentations
  add column if not exists image_path text;

comment on column public.products.image_path is
  'Ruta de la foto en el bucket `productos` de Storage; null = sin foto.';
comment on column public.product_presentations.image_path is
  'Ruta de la foto en el bucket `productos`; null = usa la del producto.';

-- ----------------------------------------------------------------------------
-- 2. Storage: bucket privado `productos`
-- ----------------------------------------------------------------------------
-- Leer: cualquier usuario activo (la foto acompaña al catálogo en Productos,
-- Existencias y la nota). Escribir y borrar: quien puede crear o editar
-- productos. Al reemplazar una foto la app borra la anterior.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy productos_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'productos' and public.is_active_user());

create policy productos_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'productos'
    and (storage.foldername(name))[1] in ('producto', 'presentacion')
    and public.has_any_permission(array['productos.crear', 'productos.editar'])
  );

create policy productos_objects_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'productos'
    and public.has_any_permission(array['productos.crear', 'productos.editar'])
  );

-- ----------------------------------------------------------------------------
-- 3. create_product con foto (del producto y de cada presentación)
-- ----------------------------------------------------------------------------
-- p_presentations: [{name, factor, purchase_price, general_price, is_default,
-- image_path}]. Cambia la firma, así que primero se retira la anterior.

drop function if exists public.create_product(text, text, numeric, jsonb, text);

create or replace function public.create_product(
  p_name text,
  p_base_unit text,
  p_min_stock numeric,
  p_presentations jsonb,
  p_notes text default null,
  p_image_path text default null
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
    insert into public.products (name, base_unit, min_stock, notes, image_path)
    values (
      trim(p_name),
      coalesce(nullif(trim(p_base_unit), ''), 'pieza'),
      coalesce(p_min_stock, 0),
      nullif(trim(coalesce(p_notes, '')), ''),
      nullif(trim(coalesce(p_image_path, '')), '')
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'product_name_taken' using errcode = 'P0001';
  end;

  for v_item in select * from jsonb_array_elements(p_presentations) loop
    begin
      insert into public.product_presentations (
        product_id, name, factor, purchase_price, general_price, is_default, image_path
      ) values (
        v_id,
        trim(v_item ->> 'name'),
        (v_item ->> 'factor')::numeric,
        coalesce((v_item ->> 'purchase_price')::numeric, 0),
        coalesce((v_item ->> 'general_price')::numeric, 0),
        -- Sin ninguna marcada, la primera es la presentación por defecto.
        case when v_defaults = 0 then v_index = 0
             else coalesce((v_item ->> 'is_default')::boolean, false) end,
        nullif(trim(coalesce(v_item ->> 'image_path', '')), '')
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

-- ----------------------------------------------------------------------------
-- 4. save_presentation con foto
-- ----------------------------------------------------------------------------
-- `p_set_image` distingue «no la toques» (false, el caso normal de una edición
-- que no cambia la foto) de «déjala en esto» (true, con `p_image_path` null
-- para quitarla).

drop function if exists public.save_presentation(uuid, text, numeric, numeric, numeric, boolean, uuid);

create or replace function public.save_presentation(
  p_product_id uuid,
  p_name text,
  p_factor numeric,
  p_purchase_price numeric,
  p_general_price numeric,
  p_is_default boolean default false,
  p_id uuid default null,
  p_image_path text default null,
  p_set_image boolean default false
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
  v_image    text := nullif(trim(coalesce(p_image_path, '')), '');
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

  perform set_config('app.cost_source', 'manual', true);
  begin
    if p_id is null then
      insert into public.product_presentations (
        product_id, name, factor, purchase_price, general_price, is_default, image_path
      ) values (
        p_product_id, trim(p_name), p_factor,
        coalesce(p_purchase_price, 0), coalesce(p_general_price, 0), coalesce(p_is_default, false),
        case when coalesce(p_set_image, false) then v_image else null end
      )
      returning id into v_id;
    else
      update public.product_presentations
      set name = trim(p_name),
          factor = p_factor,
          purchase_price = coalesce(p_purchase_price, 0),
          general_price = coalesce(p_general_price, 0),
          is_default = coalesce(p_is_default, false),
          is_active = case when coalesce(p_is_default, false) then true else is_active end,
          image_path = case when coalesce(p_set_image, false) then v_image else image_path end
      where id = p_id;
      v_id := p_id;
    end if;
  exception when unique_violation then
    raise exception 'presentation_name_taken' using errcode = 'P0001';
  end;
  perform set_config('app.cost_source', '', true);

  perform public.log_activity(
    case when p_id is null then 'presentacion.creada' else 'presentacion.editada' end,
    'product', p_product_id::text,
    jsonb_build_object('name', v_product, 'presentation', trim(p_name), 'presentation_id', v_id)
  );
  return v_id;
end;
$$;
