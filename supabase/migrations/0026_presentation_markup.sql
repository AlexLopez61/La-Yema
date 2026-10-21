-- ============================================================================
-- LA YEMA · 0026 · Porcentaje de ganancia por presentación (09/10/2026)
-- ============================================================================
-- Pedido de Alex: poder ponerle a cada presentación su porcentaje de ganancia.
--
--   · `product_presentations.markup_pct` (opcional): el % de ganancia SOBRE EL
--     COSTO que quiere el precio de lista (la Reja cuesta $360 y con 40 % se
--     vende en $504). Sin él, el precio se pone a mano, como hasta ahora.
--   · Es una meta, no una regla automática (decisión de Alex): cuando el costo
--     cambia, el precio de lista NO se mueve solo; «Ajustar precios» lo
--     propone con este % y se aplica con un clic. Por eso `adjust_prices` no
--     lo toca.
--   · El precio sigue siendo el dato que manda: la pantalla lo calcula del %
--     al capturar. `create_product` y `save_presentation` reciben el % y lo
--     guardan; si una presentación llega sin precio pero con %, lo calculan.
-- ============================================================================

alter table public.product_presentations
  add column markup_pct numeric(7, 2),
  add constraint product_presentations_markup_pct
    check (markup_pct is null or (markup_pct >= 0 and markup_pct <= 10000));

comment on column public.product_presentations.markup_pct is
  'Ganancia objetivo del precio de lista, en % sobre el costo; null = precio a mano.';

-- ----------------------------------------------------------------------------
-- create_product con % de ganancia por presentación
-- ----------------------------------------------------------------------------
-- Igual que en la 0025, salvo `markup_pct` en cada presentación:
-- p_presentations: [{name, factor, general_price?, markup_pct?, is_default,
-- image_path}]. Sin `general_price`, el precio sale del costo y el %.

create or replace function public.create_product(
  p_name text,
  p_base_unit text,
  p_min_stock numeric,
  p_presentations jsonb,
  p_notes text default null,
  p_image_path text default null,
  p_unit_cost numeric default null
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
  v_unit      numeric := p_unit_cost;
  v_factor    numeric;
  v_markup    numeric;
  v_price     numeric;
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

  if v_unit is null then
    begin
      select (t.e ->> 'purchase_price')::numeric / nullif((t.e ->> 'factor')::numeric, 0)
      into v_unit
      from jsonb_array_elements(p_presentations) with ordinality as t(e, n)
      order by coalesce((t.e ->> 'is_default')::boolean, false) desc, t.n
      limit 1;
    exception when others then
      raise exception 'invalid_price' using errcode = 'P0001';
    end;
  end if;
  v_unit := round(coalesce(v_unit, 0), 6);
  if v_unit < 0 then
    raise exception 'invalid_price' using errcode = 'P0001';
  end if;

  begin
    insert into public.products (name, base_unit, min_stock, notes, image_path, unit_cost)
    values (
      trim(p_name),
      coalesce(nullif(trim(p_base_unit), ''), 'pieza'),
      coalesce(p_min_stock, 0),
      nullif(trim(coalesce(p_notes, '')), ''),
      nullif(trim(coalesce(p_image_path, '')), ''),
      v_unit
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'product_name_taken' using errcode = 'P0001';
  end;

  -- El costo de cada presentación lo pone el trigger derive_presentation_cost.
  for v_item in select * from jsonb_array_elements(p_presentations) loop
    begin
      v_factor := (v_item ->> 'factor')::numeric;
      v_markup := round(nullif(v_item ->> 'markup_pct', '')::numeric, 2);
      v_price := nullif(v_item ->> 'general_price', '')::numeric;
    exception when others then
      raise exception 'invalid_price' using errcode = 'P0001';
    end;
    if v_markup is not null and (v_markup < 0 or v_markup > 10000) then
      raise exception 'invalid_markup' using errcode = 'P0001';
    end if;
    if v_price is null and v_markup is not null then
      v_price := round(round(v_unit * v_factor, 2) * (1 + v_markup / 100), 2);
    end if;
    begin
      insert into public.product_presentations (
        product_id, name, factor, general_price, markup_pct, is_default, image_path
      ) values (
        v_id,
        trim(v_item ->> 'name'),
        v_factor,
        coalesce(v_price, 0),
        v_markup,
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
    jsonb_build_object('name', trim(p_name), 'presentations', v_count, 'unit_cost', v_unit)
  );
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- save_presentation con % de ganancia
-- ----------------------------------------------------------------------------
-- Igual que en la 0025, más `p_markup_pct` (null = precio a mano). Cambia la
-- firma, así que primero se retira la anterior. Sin precio pero con %, el
-- precio sale del costo de la presentación y el %.

drop function if exists public.save_presentation(uuid, text, numeric, numeric, boolean, uuid, text, boolean);

create or replace function public.save_presentation(
  p_product_id uuid,
  p_name text,
  p_factor numeric,
  p_general_price numeric,
  p_is_default boolean default false,
  p_id uuid default null,
  p_image_path text default null,
  p_set_image boolean default false,
  p_markup_pct numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid;
  v_current  public.product_presentations%rowtype;
  v_product  public.products%rowtype;
  v_image    text := nullif(trim(coalesce(p_image_path, '')), '');
  v_markup   numeric := round(p_markup_pct, 2);
  v_price    numeric := p_general_price;
begin
  perform public.assert_permission('productos.editar');

  select * into v_product from public.products where id = p_product_id;
  if v_product.id is null then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  if p_name is null or char_length(trim(p_name)) < 1 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_factor is null or p_factor <= 0 then
    raise exception 'invalid_factor' using errcode = 'P0001';
  end if;
  if v_markup is not null and (v_markup < 0 or v_markup > 10000) then
    raise exception 'invalid_markup' using errcode = 'P0001';
  end if;
  if v_price is null and v_markup is not null then
    v_price := round(round(v_product.unit_cost * p_factor, 2) * (1 + v_markup / 100), 2);
  end if;

  if p_id is not null then
    select * into v_current from public.product_presentations
    where id = p_id and product_id = p_product_id and deleted_at is null;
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
        product_id, name, factor, general_price, markup_pct, is_default, image_path
      ) values (
        p_product_id, trim(p_name), p_factor,
        coalesce(v_price, 0), v_markup, coalesce(p_is_default, false),
        case when coalesce(p_set_image, false) then v_image else null end
      )
      returning id into v_id;
    else
      update public.product_presentations
      set name = trim(p_name),
          factor = p_factor,
          general_price = coalesce(v_price, 0),
          markup_pct = v_markup,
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
    jsonb_build_object(
      'name', v_product.name, 'presentation', trim(p_name), 'presentation_id', v_id,
      'markup_pct', v_markup
    )
  );
  return v_id;
end;
$$;
