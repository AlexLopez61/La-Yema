-- ============================================================================
-- 0031 · Materiales: el envase también cuesta (pedido de Alex, 03/11/2026)
-- ----------------------------------------------------------------------------
-- «Hay que agregar costos de materiales como las botellas de la miel, los
-- cartones, etc. Debemos poder relacionarlos con cada presentación: una
-- Botella de miel de abeja, el costo por kilo de miel más el costo del
-- envase.»
--
--   · `materials`: catálogo de materiales (botella, tapa, etiqueta, cartón,
--     caja…) con su unidad y su costo por unidad. Lo captura quien edita
--     productos; por ahora sin existencia ni compras.
--   · `presentation_materials`: qué materiales lleva cada presentación y
--     cuántos (la Botella de 1 L: 1 botella, 1 tapa y 1 etiqueta).
--   · El costo de la presentación (`purchase_price`, el que leen todos) =
--     costo por unidad × lo que trae (el contenido, 0025) + sus materiales
--     (costo × cantidad), al centavo. Se recalcula si cambia cualquiera de
--     las partes: el costo por unidad, el factor, los materiales de la
--     presentación o el costo de un material. Cada cambio queda en
--     `presentation_cost_changes` (origen nuevo 'material' cuando lo movió un
--     material) y los precios NO se mueven solos: los propone «Ajustar
--     precios», como desde la 0017.
--   · Compras: si se compra una presentación que ya trae su envase, lo pagado
--     incluye sus materiales; el costo por unidad del producto es (lo pagado
--     − los materiales) ÷ las unidades base, nunca negativo. Así la
--     presentación comprada vuelve a costar lo que se pagó.
--   · `save_presentation` recibe `p_materials` (null = no los toques; un
--     arreglo los reemplaza). `save_material` y `set_material_active` con
--     `productos.editar` / `productos.desactivar`. Un material que lleva
--     alguna presentación no se desactiva (`material_in_use`).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

create table public.materials (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  unit        text not null default 'pieza',
  cost        numeric(14, 4) not null default 0,
  notes       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint materials_name_length check (char_length(trim(name)) >= 2),
  constraint materials_unit_length check (char_length(trim(unit)) >= 1),
  constraint materials_cost_nonneg check (cost >= 0)
);

comment on table public.materials is
  'Materiales que lleva una presentación (envase, tapa, etiqueta, cartón); su costo se suma al de la presentación.';
comment on column public.materials.cost is
  'Costo de una unidad del material (una botella, un cartón), con cuatro decimales.';

create unique index materials_name_unique on public.materials (lower(trim(name)));

create trigger materials_set_updated_at
  before update on public.materials
  for each row execute function public.set_updated_at();

create table public.presentation_materials (
  presentation_id  uuid not null references public.product_presentations (id) on delete cascade,
  material_id      uuid not null references public.materials (id) on delete restrict,
  qty              numeric(12, 4) not null,
  created_at       timestamptz not null default now(),
  primary key (presentation_id, material_id),
  constraint presentation_materials_qty_positive check (qty > 0)
);

comment on table public.presentation_materials is
  'Qué materiales lleva cada presentación y cuántos; solo lo escribe save_presentation.';

create index presentation_materials_material_idx on public.presentation_materials (material_id);

alter table public.presentation_cost_changes
  drop constraint presentation_cost_changes_source,
  add constraint presentation_cost_changes_source
    check (source in ('compra', 'manual', 'ajuste', 'unidad', 'material'));

-- Se leen con `productos.ver` (son el costo del catálogo); se escriben por RPC.
alter table public.materials enable row level security;
alter table public.presentation_materials enable row level security;

create policy materials_select on public.materials
  for select to authenticated using (public.has_permission('productos.ver'));

create policy presentation_materials_select on public.presentation_materials
  for select to authenticated using (public.has_permission('productos.ver'));

-- ----------------------------------------------------------------------------
-- 2. El costo de la presentación suma sus materiales
-- ----------------------------------------------------------------------------

-- Lo que cuestan los materiales de una presentación, sin redondear (el costo
-- de la presentación se redondea al centavo una sola vez). Es interno: los
-- costos no se exponen como RPC.
create or replace function public.presentation_materials_cost(p_presentation_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(m.cost * pm.qty), 0)
  from public.presentation_materials pm
  join public.materials m on m.id = pm.material_id
  where pm.presentation_id = p_presentation_id;
$$;

revoke execute on function public.presentation_materials_cost(uuid) from public, anon, authenticated;

-- Igual que en la 0025, más los materiales. Una eliminada (0024) se queda con
-- el costo que tenía.
create or replace function public.derive_presentation_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit numeric;
begin
  if tg_op = 'UPDATE' and new.deleted_at is not null then
    return new;
  end if;
  select unit_cost into v_unit from public.products where id = new.product_id;
  new.purchase_price := round(
    coalesce(v_unit, 0) * new.factor + public.presentation_materials_cost(new.id),
    2
  );
  return new;
end;
$$;

-- Cuando cambia el costo por unidad se recalculan todas las del producto
-- (el trigger de arriba vuelve a sumar los materiales de cada una).
create or replace function public.cascade_unit_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.product_presentations
  set purchase_price = round(new.unit_cost * factor + public.presentation_materials_cost(id), 2)
  where product_id = new.id
    and deleted_at is null
    and purchase_price is distinct from
      round(new.unit_cost * factor + public.presentation_materials_cost(id), 2);
  return null;
end;
$$;

-- Cuando cambia el costo de un material se recalculan las presentaciones que
-- lo llevan. El origen del cambio lo marca quien lo mueve (`save_material`).
create or replace function public.cascade_material_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.product_presentations pp
  set purchase_price = purchase_price
  where pp.deleted_at is null
    and exists (
      select 1
      from public.presentation_materials pm
      where pm.presentation_id = pp.id and pm.material_id = new.id
    );
  return null;
end;
$$;

create trigger materials_cascade_cost
  after update of cost on public.materials
  for each row when (new.cost is distinct from old.cost)
  execute function public.cascade_material_cost();

-- ----------------------------------------------------------------------------
-- 3. Catálogo de materiales
-- ----------------------------------------------------------------------------

-- Alta o edición. payload: {id?, name, unit?, cost, notes?}. Si cambia el
-- costo, las presentaciones que lo llevan cambian el suyo con origen
-- 'material' y quedan pendientes para «Ajustar precios».
create or replace function public.save_material(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid;
  v_current  public.materials%rowtype;
  v_name     text;
  v_unit     text;
  v_notes    text;
  v_cost     numeric;
  v_used     integer;
begin
  perform public.assert_permission('productos.editar');

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  v_name := nullif(trim(coalesce(payload ->> 'name', '')), '');
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  v_unit := coalesce(nullif(trim(coalesce(payload ->> 'unit', '')), ''), 'pieza');
  v_notes := nullif(trim(coalesce(payload ->> 'notes', '')), '');
  begin
    v_cost := round((payload ->> 'cost')::numeric, 4);
  exception when others then
    raise exception 'invalid_cost' using errcode = 'P0001';
  end;
  if v_cost is null or v_cost < 0 then
    raise exception 'invalid_cost' using errcode = 'P0001';
  end if;

  if nullif(payload ->> 'id', '') is not null then
    begin
      select * into v_current from public.materials where id = (payload ->> 'id')::uuid;
    exception when others then
      raise exception 'material_not_found' using errcode = 'P0001';
    end;
    if v_current.id is null then
      raise exception 'material_not_found' using errcode = 'P0001';
    end if;
  end if;

  perform set_config('app.cost_source', 'material', true);
  begin
    if v_current.id is null then
      insert into public.materials (name, unit, cost, notes)
      values (v_name, v_unit, v_cost, v_notes)
      returning id into v_id;
    else
      update public.materials
      set name = v_name, unit = v_unit, cost = v_cost, notes = v_notes
      where id = v_current.id;
      v_id := v_current.id;
    end if;
  exception when unique_violation then
    raise exception 'material_name_taken' using errcode = 'P0001';
  end;
  perform set_config('app.cost_source', '', true);

  select count(*) into v_used from public.presentation_materials where material_id = v_id;

  perform public.log_activity(
    case when v_current.id is null then 'material.creado' else 'material.editado' end,
    'material', v_id::text,
    jsonb_build_object(
      'name', v_name,
      'unit', v_unit,
      'cost', v_cost,
      'cost_from', v_current.cost,
      'presentations', v_used
    )
  );
  return v_id;
end;
$$;

-- Desactivar o reactivar. Uno que lleva alguna presentación no se desactiva:
-- primero se le quita (si no, su costo seguiría sumando sin verse).
create or replace function public.set_material_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_material  public.materials%rowtype;
  v_used      integer;
begin
  perform public.assert_permission('productos.desactivar');

  select * into v_material from public.materials where id = p_id;
  if v_material.id is null then
    raise exception 'material_not_found' using errcode = 'P0001';
  end if;
  if v_material.is_active = p_active then
    return;
  end if;

  if not p_active then
    select count(*) into v_used
    from public.presentation_materials pm
    join public.product_presentations pp on pp.id = pm.presentation_id
    where pm.material_id = p_id and pp.deleted_at is null;
    if v_used > 0 then
      raise exception 'material_in_use' using errcode = 'P0001', detail = v_used::text;
    end if;
  end if;

  update public.materials set is_active = p_active where id = p_id;

  perform public.log_activity(
    case when p_active then 'material.reactivado' else 'material.desactivado' end,
    'material', p_id::text,
    jsonb_build_object('name', v_material.name)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. save_presentation con materiales
-- ----------------------------------------------------------------------------
-- Igual que en la 0026, más `p_materials` [{material_id, qty}]: null = no los
-- toques; un arreglo (también vacío) los reemplaza. Se validan antes de tocar
-- nada. Una presentación nueva arranca su historial de costo ya con sus
-- materiales; en una que ya existía, el cambio de costo queda pendiente como
-- cualquier edición (los precios de sus clientes no lo siguen solos).

drop function if exists public.save_presentation(uuid, text, numeric, numeric, boolean, uuid, text, boolean, numeric);

create or replace function public.save_presentation(
  p_product_id uuid,
  p_name text,
  p_factor numeric,
  p_general_price numeric,
  p_is_default boolean default false,
  p_id uuid default null,
  p_image_path text default null,
  p_set_image boolean default false,
  p_markup_pct numeric default null,
  p_materials jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id              uuid;
  v_current         public.product_presentations%rowtype;
  v_product         public.products%rowtype;
  v_image           text := nullif(trim(coalesce(p_image_path, '')), '');
  v_markup          numeric := round(p_markup_pct, 2);
  v_price           numeric := p_general_price;
  v_item            jsonb;
  v_material        public.materials%rowtype;
  v_qty             numeric;
  v_seen            uuid[] := '{}';
  v_materials_cost  numeric := 0;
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

  -- Materiales: activos (o ya puestos en esta presentación), sin repetir y
  -- con cantidad.
  if p_materials is not null then
    if jsonb_typeof(p_materials) <> 'array' then
      raise exception 'invalid_payload' using errcode = 'P0001';
    end if;
    for v_item in select * from jsonb_array_elements(p_materials) loop
      v_material := null;
      begin
        select * into v_material from public.materials where id = (v_item ->> 'material_id')::uuid;
      exception when others then
        raise exception 'material_not_found' using errcode = 'P0001';
      end;
      if v_material.id is null or (
        not v_material.is_active and not exists (
          select 1 from public.presentation_materials
          where presentation_id = p_id and material_id = v_material.id
        )
      ) then
        raise exception 'material_not_found' using errcode = 'P0001';
      end if;
      if v_material.id = any (v_seen) then
        raise exception 'duplicate_material' using errcode = 'P0001', detail = v_material.name;
      end if;
      v_seen := v_seen || v_material.id;
      begin
        v_qty := round((v_item ->> 'qty')::numeric, 4);
      exception when others then
        raise exception 'invalid_qty' using errcode = 'P0001';
      end;
      if v_qty is null or v_qty <= 0 then
        raise exception 'invalid_qty' using errcode = 'P0001';
      end if;
      v_materials_cost := v_materials_cost + v_material.cost * v_qty;
    end loop;
  elsif p_id is not null then
    v_materials_cost := public.presentation_materials_cost(p_id);
  end if;

  if v_price is null and v_markup is not null then
    v_price := round(
      round(v_product.unit_cost * p_factor + v_materials_cost, 2) * (1 + v_markup / 100), 2
    );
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

  if p_materials is not null then
    delete from public.presentation_materials where presentation_id = v_id;
    insert into public.presentation_materials (presentation_id, material_id, qty)
    select v_id, (x ->> 'material_id')::uuid, round((x ->> 'qty')::numeric, 4)
    from jsonb_array_elements(p_materials) x;
    -- El trigger vuelve a calcular el costo, ya con los materiales.
    update public.product_presentations set purchase_price = purchase_price where id = v_id;
    if p_id is null then
      -- Recién nacida: su historial de costo empieza con el costo completo.
      delete from public.presentation_cost_changes where presentation_id = v_id;
    end if;
  end if;
  perform set_config('app.cost_source', '', true);

  perform public.log_activity(
    case when p_id is null then 'presentacion.creada' else 'presentacion.editada' end,
    'product', p_product_id::text,
    jsonb_build_object(
      'name', v_product.name, 'presentation', trim(p_name), 'presentation_id', v_id,
      'markup_pct', v_markup,
      'materials', case when p_materials is null then null else jsonb_array_length(p_materials) end
    )
  );
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. adjust_prices cuenta bien los costos que cambian
-- ----------------------------------------------------------------------------
-- Igual que en la 0025, salvo que el costo esperado de cada presentación suma
-- sus materiales (solo cambia el conteo que queda en la actividad).

create or replace function public.adjust_prices(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product   public.products%rowtype;
  v_pres      public.product_presentations%rowtype;
  v_item      jsonb;
  v_ids       uuid[] := '{}';
  v_unit      numeric;
  v_list      numeric;
  v_customer  uuid;
  v_pres_id   uuid;
  v_price     numeric;
  v_rows      integer;
  v_costs     integer := 0;
  v_lists     integer := 0;
  v_prices    integer := 0;
  v_mode      text := coalesce(payload ->> 'mode', 'monto');
  v_meta      jsonb;
begin
  perform public.assert_permission('precios.editar');

  begin
    select * into v_product from public.products where id = (payload ->> 'product_id')::uuid;
  exception when others then
    raise exception 'product_not_found' using errcode = 'P0001';
  end;
  if v_product.id is null then
    raise exception 'product_not_found' using errcode = 'P0001';
  end if;
  if v_mode not in ('monto', 'porcentaje') then
    raise exception 'invalid_adjust_mode' using errcode = 'P0001';
  end if;

  begin
    v_unit := round(nullif(payload ->> 'unit_cost', '')::numeric, 6);
  exception when others then
    raise exception 'invalid_price' using errcode = 'P0001';
  end;
  if v_unit is not null and v_unit < 0 then
    raise exception 'invalid_price' using errcode = 'P0001';
  end if;

  perform set_config('app.cost_source', 'ajuste', true);

  if v_unit is not null and v_unit <> v_product.unit_cost then
    perform public.assert_permission('productos.editar');
    select count(*) into v_costs
    from public.product_presentations
    where product_id = v_product.id
      and deleted_at is null
      and purchase_price <> round(v_unit * factor + public.presentation_materials_cost(id), 2);
    update public.products set unit_cost = v_unit where id = v_product.id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(payload -> 'presentations', '[]'::jsonb)) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_item ->> 'presentation_id')::uuid and product_id = v_product.id;
      v_list := round(nullif(v_item ->> 'list_price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_price' using errcode = 'P0001';
    end;
    if v_pres.id is null then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_list is not null and v_list < 0 then
      raise exception 'invalid_price' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_ids := v_ids || v_pres.id;

    if v_list is not null and v_list <> v_pres.general_price then
      perform public.assert_permission('productos.editar');
      update public.product_presentations set general_price = v_list where id = v_pres.id;
      v_lists := v_lists + 1;
    end if;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(payload -> 'prices', '[]'::jsonb)) loop
    begin
      v_customer := (v_item ->> 'customer_id')::uuid;
      v_pres_id := (v_item ->> 'presentation_id')::uuid;
      v_price := round(nullif(v_item ->> 'price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_price' using errcode = 'P0001';
    end;
    if v_price is null or v_price <= 0 then
      raise exception 'invalid_price' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.product_presentations
      where id = v_pres_id and product_id = v_product.id
    ) then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.customers where id = v_customer) then
      raise exception 'customer_not_found' using errcode = 'P0001';
    end if;

    insert into public.customer_prices (customer_id, presentation_id, price, user_id)
    values (v_customer, v_pres_id, v_price, auth.uid())
    on conflict (customer_id, presentation_id)
    do update set price = excluded.price, user_id = excluded.user_id
    where public.customer_prices.price is distinct from excluded.price;
    get diagnostics v_rows = row_count;
    v_prices := v_prices + v_rows;
    v_ids := v_ids || v_pres_id;
  end loop;

  perform set_config('app.cost_source', '', true);

  update public.presentation_cost_changes
  set pending = false
  where pending and presentation_id = any (v_ids);

  v_meta := jsonb_build_object(
    'name', v_product.name,
    'mode', v_mode,
    'costs', v_costs,
    'list_prices', v_lists,
    'customer_prices', v_prices
  );
  if v_unit is not null and v_unit <> v_product.unit_cost then
    v_meta := v_meta || jsonb_build_object(
      'base_unit', v_product.base_unit,
      'unit_cost_from', v_product.unit_cost,
      'unit_cost_to', v_unit
    );
  end if;
  perform public.log_activity('precios.ajustados', 'product', v_product.id::text, v_meta);
  return jsonb_build_object('costs', v_costs, 'list_prices', v_lists, 'customer_prices', v_prices);
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. receive_purchase: el envase de lo comprado no es contenido
-- ----------------------------------------------------------------------------
-- Igual que en la 0025, salvo el costo por unidad: a lo pagado por cada línea
-- se le resta lo que cuestan los materiales de su presentación (nunca menos
-- de cero), así la miel comprada ya embotellada no suma la botella dos veces.

create or replace function public.receive_purchase(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_supplier    public.suppliers%rowtype;
  v_warehouse   public.warehouses%rowtype;
  v_method      public.money_method;
  v_date        date;
  v_notes       text;
  v_lines       jsonb;
  v_line        jsonb;
  v_pres        public.product_presentations%rowtype;
  v_product     public.products%rowtype;
  v_qty         numeric;
  v_price       numeric;
  v_index       integer := 0;
  v_seen        uuid[] := '{}';
  v_purchase    uuid;
  v_folio       text;
  v_total       numeric(14, 2);
  v_qty_base    numeric := 0;
  v_category    uuid;
begin
  perform public.assert_permission('compras.registrar');

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    select * into v_supplier from public.suppliers where id = (payload ->> 'supplier_id')::uuid;
  exception when others then
    raise exception 'supplier_not_found' using errcode = 'P0001';
  end;
  if v_supplier.id is null then
    raise exception 'supplier_not_found' using errcode = 'P0001';
  end if;
  if not v_supplier.is_active then
    raise exception 'supplier_inactive' using errcode = 'P0001';
  end if;

  begin
    select * into v_warehouse from public.warehouses where id = (payload ->> 'warehouse_id')::uuid;
  exception when others then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end;
  if v_warehouse.id is null or not v_warehouse.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  begin
    v_method := (payload ->> 'payment_method')::public.money_method;
  exception when others then
    v_method := null;
  end;
  if v_method is null then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;

  begin
    v_date := coalesce(nullif(payload ->> 'date', '')::date, public.business_today());
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_date > public.business_today() then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;

  v_lines := payload -> 'lines';
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  v_notes := nullif(trim(coalesce(payload ->> 'notes', '')), '');

  insert into public.purchases (supplier_id, date, warehouse_id, payment_method, notes, user_id)
  values (v_supplier.id, v_date, v_warehouse.id, v_method, v_notes, auth.uid())
  returning id, folio into v_purchase, v_folio;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_line ->> 'presentation_id')::uuid;
    exception when others then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end;
    if v_pres.id is null or not v_pres.is_active then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_pres.id = any (v_seen) then
      raise exception 'duplicate_line' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_seen := v_seen || v_pres.id;

    select * into v_product from public.products where id = v_pres.product_id;
    if not v_product.is_active then
      raise exception 'product_inactive' using errcode = 'P0001', detail = v_product.name;
    end if;

    begin
      v_qty := round((v_line ->> 'qty')::numeric, 3);
      v_price := round((v_line ->> 'unit_price')::numeric, 2);
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'invalid_price' using errcode = 'P0001';
    end if;

    insert into public.purchase_lines (
      purchase_id, product_id, presentation_id, qty, factor, unit_price, sort_order
    ) values (
      v_purchase, v_product.id, v_pres.id, v_qty, v_pres.factor, v_price, v_index
    );

    insert into public.inventory_movements (
      warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id
    ) values (
      v_warehouse.id, v_product.id, round(v_qty * v_pres.factor, 3), 'compra', v_folio,
      'purchase', v_purchase, auth.uid()
    );
    v_qty_base := v_qty_base + round(v_qty * v_pres.factor, 3);

    if v_price > 0 then
      insert into public.supplier_price_history (supplier_id, presentation_id, price, purchase_id, date)
      values (v_supplier.id, v_pres.id, v_price, v_purchase, v_date);
    end if;

    -- Lo que se le compra a un proveedor queda entre los productos que surte.
    insert into public.supplier_products (supplier_id, product_id)
    values (v_supplier.id, v_product.id)
    on conflict do nothing;

    v_index := v_index + 1;
  end loop;

  -- Costo por unidad de cada producto comprado con precio, sin el envase
  -- que ya traía cada presentación comprada (0031). Una compra capturada con
  -- fecha atrasada no pisa uno más reciente.
  perform set_config('app.cost_source', 'compra', true);
  update public.products p
  set unit_cost = c.unit_cost
  from (
    select pl.product_id,
           round(
             sum(pl.qty * greatest(pl.unit_price - public.presentation_materials_cost(pl.presentation_id), 0))
               / sum(pl.qty * pl.factor),
             6
           ) as unit_cost
    from public.purchase_lines pl
    where pl.purchase_id = v_purchase and pl.unit_price > 0
    group by pl.product_id
  ) c
  where p.id = c.product_id
    and p.unit_cost is distinct from c.unit_cost
    and not exists (
      select 1
      from public.supplier_price_history h
      join public.product_presentations pp on pp.id = h.presentation_id
      where pp.product_id = p.id and h.date > v_date
    );
  perform set_config('app.cost_source', '', true);

  select coalesce(sum(subtotal), 0) into v_total
  from public.purchase_lines where purchase_id = v_purchase;
  update public.purchases set subtotal = v_total, total = v_total where id = v_purchase;

  if v_total > 0 then
    select id into v_category from public.expense_categories where code = 'compra';
    if v_category is null then
      raise exception 'purchase_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      date, concept, category_id, amount, method, supplier_id, ref_type, ref_id, notes, user_id
    ) values (
      v_date, 'Compra ' || v_folio || ' · ' || v_supplier.name, v_category, v_total, v_method,
      v_supplier.id, 'purchase', v_purchase, v_notes, auth.uid()
    );
  end if;

  perform public.log_activity(
    'compra.registrada', 'purchase', v_purchase::text,
    jsonb_build_object(
      'folio', v_folio,
      'name', v_supplier.name,
      'warehouse', v_warehouse.name,
      'lines', v_index,
      'total', v_total
    )
  );

  return jsonb_build_object(
    'purchase_id', v_purchase, 'folio', v_folio, 'total', v_total, 'qty_base', v_qty_base
  );
end;
$$;
