-- ============================================================================
-- LA YEMA · 0025 · Costo por unidad base (09/10/2026)
-- ============================================================================
-- Pedido de Alex: el costo se captura una sola vez, por unidad base (1 huevo,
-- 1 litro), y cada presentación lo calcula: costo de la presentación = costo
-- por unidad × lo que trae, al centavo. Si el huevo sube 5 %, se cambia el de
-- la unidad y se mueven todas las presentaciones; los precios de venta los
-- propone «Ajustar precios», como ya hacía cuando una compra movía el costo.
--
--   · `products.unit_cost` numeric(14, 6): seis decimales para que una caja de
--     360 comprada en $700 vuelva a dar $700.00 ($1.944444 × 360).
--   · `product_presentations.purchase_price` sigue siendo el costo que leen
--     todos (la nota, la ganancia, «Ajustar precios», los reportes), pero ya
--     no se captura: un trigger lo calcula al crear la presentación o cambiar
--     su factor, y otro lo recalcula en todas cuando cambia el costo por
--     unidad. Cada cambio sigue quedando en `presentation_cost_changes`.
--   · Las compras actualizan el costo por unidad: lo pagado por el producto ÷
--     las unidades base que trajo, sumando sus líneas con precio. Una compra
--     con fecha atrasada sigue sin pisar un costo más reciente. El Encargado
--     de compras no tiene `productos.editar`: el trigger de permisos deja
--     pasar el costo cuando lo mueve una compra.
--   · `create_product` recibe `p_unit_cost`; `save_presentation` pierde
--     `p_purchase_price`; `adjust_prices` recibe `unit_cost` en lugar del
--     costo por presentación.
--   · La merma se valúa con el costo por unidad (antes, con el de la
--     presentación predeterminada ÷ su factor).
--   · Sin marca de origen, un cambio de costo es 'manual': la edición del
--     producto va por tabla y no puede marcarlo. Las compras se marcan solas.
--   · Productos que ya existían: el costo por unidad sale de la predeterminada
--     (o de la primera presentación con costo) y las demás se recalculan. Si
--     alguna cambia, queda pendiente con origen 'unidad', para revisar sus
--     precios desde el aviso de la ficha.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

alter table public.products
  add column unit_cost numeric(14, 6) not null default 0,
  add constraint products_unit_cost_nonneg check (unit_cost >= 0);

comment on column public.products.unit_cost is
  'Costo de una unidad base; el de cada presentación es este × su factor, al centavo.';

alter table public.presentation_cost_changes
  drop constraint presentation_cost_changes_source,
  add constraint presentation_cost_changes_source
    check (source in ('compra', 'manual', 'ajuste', 'unidad'));

-- ----------------------------------------------------------------------------
-- 2. El costo de la presentación se calcula
-- ----------------------------------------------------------------------------

-- Al crearla o editarla (factor incluido) toma el costo por unidad del
-- producto. Una eliminada (0024) se queda con el que tenía.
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
  new.purchase_price := round(coalesce(v_unit, 0) * new.factor, 2);
  return new;
end;
$$;

create trigger product_presentations_derive_cost
  before insert or update on public.product_presentations
  for each row execute function public.derive_presentation_cost();

-- Cuando cambia el costo por unidad, se recalculan todas las del catálogo.
create or replace function public.cascade_unit_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.product_presentations
  set purchase_price = round(new.unit_cost * factor, 2)
  where product_id = new.id
    and deleted_at is null
    and purchase_price is distinct from round(new.unit_cost * factor, 2);
  return null;
end;
$$;

create trigger products_cascade_unit_cost
  after update of unit_cost on public.products
  for each row when (new.unit_cost is distinct from old.unit_cost)
  execute function public.cascade_unit_cost();

-- El historial ya no se dispara solo con `update of purchase_price`: el costo
-- ahora lo cambia el trigger de arriba (un cambio de factor no nombra la
-- columna). Sin marca de origen, el cambio es 'manual'.
create or replace function public.track_cost_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source text := coalesce(nullif(current_setting('app.cost_source', true), ''), 'manual');
begin
  if new.purchase_price is distinct from old.purchase_price then
    insert into public.presentation_cost_changes (
      presentation_id, old_cost, new_cost, source, pending, user_id
    ) values (
      new.id, old.purchase_price, new.purchase_price, v_source,
      v_source <> 'ajuste' and old.purchase_price > 0, auth.uid()
    );
  end if;
  return new;
end;
$$;

drop trigger product_presentations_track_cost on public.product_presentations;
create trigger product_presentations_track_cost
  after update on public.product_presentations
  for each row execute function public.track_cost_change();

-- Igual que en la 0004, salvo que una compra puede mover el costo por unidad
-- aunque quien compra no edite productos. Solo receive_purchase pone esa marca.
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
  if tg_table_name = 'products' and current_setting('app.cost_source', true) = 'compra' then
    v_old := v_old - 'unit_cost';
    v_new := v_new - 'unit_cost';
  end if;
  if v_old <> v_new and not public.has_permission(tg_argv[0]) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = tg_argv[0];
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. create_product con costo por unidad
-- ----------------------------------------------------------------------------
-- p_presentations: [{name, factor, general_price, is_default, image_path}].
-- Sin `p_unit_cost` se toma el `purchase_price` de la predeterminada (o de la
-- primera) ÷ su factor, como lo mandaban antes.

drop function if exists public.create_product(text, text, numeric, jsonb, text, text);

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
      insert into public.product_presentations (
        product_id, name, factor, general_price, is_default, image_path
      ) values (
        v_id,
        trim(v_item ->> 'name'),
        (v_item ->> 'factor')::numeric,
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
    jsonb_build_object('name', trim(p_name), 'presentations', v_count, 'unit_cost', v_unit)
  );
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. save_presentation sin costo
-- ----------------------------------------------------------------------------
-- Igual que en la 0024, sin `p_purchase_price`: el costo sale del producto.
-- Cambiar el factor cambia el costo y queda como cambio 'manual'.

drop function if exists public.save_presentation(uuid, text, numeric, numeric, numeric, boolean, uuid, text, boolean);

create or replace function public.save_presentation(
  p_product_id uuid,
  p_name text,
  p_factor numeric,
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
        product_id, name, factor, general_price, is_default, image_path
      ) values (
        p_product_id, trim(p_name), p_factor,
        coalesce(p_general_price, 0), coalesce(p_is_default, false),
        case when coalesce(p_set_image, false) then v_image else null end
      )
      returning id into v_id;
    else
      update public.product_presentations
      set name = trim(p_name),
          factor = p_factor,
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

-- ----------------------------------------------------------------------------
-- 5. adjust_prices con costo por unidad
-- ----------------------------------------------------------------------------
-- payload: { product_id, mode, unit_cost?, presentations: [{presentation_id,
-- list_price?}], prices: [{customer_id, presentation_id, price}] }.
-- `unit_cost` cambia el costo de todas las presentaciones (pide además
-- `productos.editar`, igual que el precio de lista). Las presentaciones que
-- llegan quedan revisadas: sus cambios de costo pendientes se dan por
-- trasladados aunque ningún precio se mueva.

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
      and purchase_price <> round(v_unit * factor, 2);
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
-- 6. receive_purchase: la compra mueve el costo por unidad
-- ----------------------------------------------------------------------------
-- Igual que en la 0006, salvo el costo: en lugar de pisar el de cada
-- presentación comprada, al final calcula el costo por unidad de cada
-- producto (lo pagado ÷ las unidades base de sus líneas con precio) y lo deja
-- en el producto, que recalcula todas sus presentaciones.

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

  -- Costo por unidad de cada producto comprado con precio. Una compra
  -- capturada con fecha atrasada no pisa uno más reciente.
  perform set_config('app.cost_source', 'compra', true);
  update public.products p
  set unit_cost = c.unit_cost
  from (
    select pl.product_id,
           round(sum(pl.qty * pl.unit_price) / sum(pl.qty * pl.factor), 6) as unit_cost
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

-- ----------------------------------------------------------------------------
-- 7. La merma se valúa con el costo por unidad
-- ----------------------------------------------------------------------------
-- Igual que en la 0009, salvo el costo: `products.unit_cost` en lugar del de
-- la predeterminada ÷ su factor.

create or replace function public.shrinkage_internal(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_qty numeric,
  p_reason text,
  p_notes text,
  p_ref_type text default null,
  p_ref_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product    public.products%rowtype;
  v_available  numeric;
  v_amount     numeric(14, 2);
  v_category   uuid;
  v_movement   uuid;
  v_expense    uuid;
begin
  select * into v_product from public.products where id = p_product_id;

  v_available := public.lock_stock(p_warehouse_id, p_product_id);
  if v_available < p_qty then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = trim_scale(v_available)::text;
  end if;

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id, notes
  ) values (
    p_warehouse_id, p_product_id, -p_qty, 'merma', p_reason, p_ref_type, p_ref_id, auth.uid(), p_notes
  )
  returning id into v_movement;

  v_amount := round(p_qty * coalesce(v_product.unit_cost, 0), 2);

  if v_amount > 0 then
    select id into v_category from public.expense_categories where code = 'merma';
    if v_category is null then
      raise exception 'shrinkage_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      concept, category_id, amount, method, ref_type, ref_id, notes, user_id
    ) values (
      'Merma · ' || v_product.name || ' · ' || trim_scale(p_qty)::text || ' '
        || public.unit_label(v_product.base_unit, p_qty),
      v_category, v_amount, null, 'inventory_movement', v_movement,
      coalesce(p_reason || coalesce(' · ' || p_notes, ''), p_notes),
      auth.uid()
    )
    returning id into v_expense;
  end if;

  return jsonb_build_object('movement_id', v_movement, 'expense_id', v_expense, 'amount', v_amount);
end;
$$;

revoke execute on function public.shrinkage_internal(uuid, uuid, numeric, text, text, text, uuid)
  from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. Productos que ya existían
-- ----------------------------------------------------------------------------
-- El costo por unidad sale de la predeterminada; si no tiene costo, de la
-- primera presentación que sí (activas y más grandes primero). Las demás se
-- recalculan con él y lo que cambie queda pendiente con origen 'unidad'. No es
-- una edición: la «última edición» de cada producto no se mueve.

alter table public.products disable trigger products_set_updated_at;

do $$
begin
  perform set_config('app.cost_source', 'unidad', true);
  update public.products p
  set unit_cost = c.unit_cost
  from (
    select distinct on (pp.product_id)
           pp.product_id, round(pp.purchase_price / pp.factor, 6) as unit_cost
    from public.product_presentations pp
    where pp.deleted_at is null and pp.purchase_price > 0
    order by pp.product_id, pp.is_default desc, pp.is_active desc, pp.factor desc
  ) c
  where p.id = c.product_id;
  perform set_config('app.cost_source', '', true);
end;
$$;

alter table public.products enable trigger products_set_updated_at;
