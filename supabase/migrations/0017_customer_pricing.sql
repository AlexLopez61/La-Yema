-- ============================================================================
-- 0017 · Precio por cliente y ajuste de precios por costo (25/09/2026)
--
-- Cada cliente tiene su propio precio por presentación; el mayoreo desaparece.
--
--   customer_prices            — un precio por cliente y presentación, sin
--                                vigencias (se quitan starts_at, ends_at,
--                                is_active y notes). Sin fila, el cliente paga
--                                el precio de lista.
--   product_presentations      — sin wholesale_price ni wholesale_min_qty.
--                                `general_price` es el «precio de lista» y
--                                `purchase_price` el costo.
--   customer_types             — solo nombre: sin `default_price_tier`.
--                                «General» pasa a «Público en general» y
--                                «Mayorista» a «Distribuidor». A los clientes
--                                de un tipo con tarifa de mayoreo se les copia
--                                ese precio como propio: nadie cambia de precio
--                                el día del cambio.
--   presentation_cost_changes  — historial de cambios de costo (compra, manual
--                                o ajuste). `pending` = todavía no se trasladó a
--                                los precios; la pantalla «Ajustar precios» lo
--                                propone y al aplicar queda trasladado.
--   resolve_price()            — precio del cliente → precio de lista. La
--                                fuente sigue siendo 'especial' (del cliente) o
--                                'general' (de lista); 'mayoreo' queda solo en
--                                documentos anteriores.
--
-- RPCs: save_customer_prices (lote de la ficha del cliente), adjust_prices
-- (costo, lista y precios de los clientes elegidos en una transacción) y
-- report_sales_by_customer_type. save_presentation y create_product pierden
-- los campos de mayoreo.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Precios por cliente: uno por presentación, sin vigencias
-- ----------------------------------------------------------------------------

-- Se queda el precio que resolve_price usaba hoy (vigente, el de inicio más
-- reciente); los vencidos, programados e inactivos se borran.
delete from public.customer_prices cp
where not cp.is_active
   or (cp.starts_at is not null and cp.starts_at > public.business_today())
   or (cp.ends_at is not null and cp.ends_at < public.business_today());

delete from public.customer_prices cp
using (
  select id, row_number() over (
    partition by customer_id, presentation_id
    order by starts_at desc nulls last, created_at desc
  ) as rn
  from public.customer_prices
) ranked
where ranked.id = cp.id and ranked.rn > 1;

-- Los clientes de un tipo con tarifa de mayoreo conservan ese precio como propio.
insert into public.customer_prices (customer_id, presentation_id, price)
select c.id, pp.id, pp.wholesale_price
from public.customers c
join public.customer_types ct
  on ct.id = c.customer_type_id and ct.default_price_tier = 'mayoreo'
join public.product_presentations pp
  on pp.is_active and pp.wholesale_price > 0
where not exists (
  select 1 from public.customer_prices cp
  where cp.customer_id = c.id and cp.presentation_id = pp.id
);

drop view public.customer_prices_status;
drop index public.customer_prices_lookup_idx;
drop index public.customer_prices_customer_idx;
alter table public.customer_prices
  drop constraint customer_prices_range,
  drop column starts_at,
  drop column ends_at,
  drop column is_active,
  drop column notes;

create unique index customer_prices_unique
  on public.customer_prices (customer_id, presentation_id);
create index customer_prices_presentation_idx on public.customer_prices (presentation_id);

drop function public.save_customer_price(uuid, uuid, numeric, date, date, text, uuid);
drop function public.set_customer_price_active(uuid, boolean);

-- ----------------------------------------------------------------------------
-- 2. Presentaciones sin mayoreo
-- ----------------------------------------------------------------------------

alter table public.product_presentations
  drop constraint product_presentations_prices_nonneg,
  drop constraint product_presentations_min_qty_positive,
  drop column wholesale_price,
  drop column wholesale_min_qty;
alter table public.product_presentations
  add constraint product_presentations_prices_nonneg
    check (purchase_price >= 0 and general_price >= 0);

-- ----------------------------------------------------------------------------
-- 3. Tipos de cliente: solo nombre
-- ----------------------------------------------------------------------------

alter table public.customer_types drop column default_price_tier;
drop type public.price_tier;

do $$
declare
  v_general       uuid;
  v_mayorista     uuid;
  v_distribuidor  uuid;
begin
  select id into v_general from public.customer_types where lower(name) = 'general';
  if v_general is not null
     and not exists (select 1 from public.customer_types where lower(name) = 'público en general') then
    update public.customer_types set name = 'Público en general' where id = v_general;
  end if;

  select id into v_mayorista from public.customer_types where lower(name) = 'mayorista';
  select id into v_distribuidor from public.customer_types where lower(name) = 'distribuidor';
  if v_mayorista is not null then
    if v_distribuidor is null then
      update public.customer_types set name = 'Distribuidor' where id = v_mayorista;
    else
      -- Ya existía «Distribuidor»: sus clientes pasan a él y «Mayorista» se desactiva.
      update public.customers set customer_type_id = v_distribuidor
      where customer_type_id = v_mayorista;
      update public.customer_types set is_active = false where id = v_mayorista;
    end if;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Historial de costos
-- ----------------------------------------------------------------------------

create table public.presentation_cost_changes (
  id               uuid primary key default gen_random_uuid(),
  presentation_id  uuid not null references public.product_presentations (id) on delete cascade,
  old_cost         public.money_amount not null,
  new_cost         public.money_amount not null,
  -- compra (receive_purchase) | manual (editar la presentación) | ajuste (adjust_prices)
  source           text not null,
  -- Todavía no se trasladó a los precios.
  pending          boolean not null default true,
  user_id          uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint presentation_cost_changes_source check (source in ('compra', 'manual', 'ajuste'))
);

create index presentation_cost_changes_presentation_idx
  on public.presentation_cost_changes (presentation_id, created_at desc);
create index presentation_cost_changes_pending_idx
  on public.presentation_cost_changes (presentation_id) where pending;

-- Quien cambia el costo marca el origen con `app.cost_source` (local a la
-- transacción); sin marca es una compra, lo único que lo cambia además de
-- save_presentation y adjust_prices. Un costo que estaba en 0 (nunca
-- capturado) no deja nada por trasladar.
create or replace function public.track_cost_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source text := coalesce(nullif(current_setting('app.cost_source', true), ''), 'compra');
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

create trigger product_presentations_track_cost
  after update of purchase_price on public.product_presentations
  for each row execute function public.track_cost_change();

alter table public.presentation_cost_changes enable row level security;
create policy presentation_cost_changes_select on public.presentation_cost_changes
  for select to authenticated
  using (public.has_any_permission(array['precios.ver', 'productos.ver', 'compras.ver']));
-- Escrituras solo por el trigger y adjust_prices.

-- ----------------------------------------------------------------------------
-- 5. resolve_price: precio del cliente → precio de lista
-- ----------------------------------------------------------------------------

-- La cantidad ya no cambia el precio; se conserva en la firma para
-- resolve_prices, price_document_lines y save_quote_internal.
create or replace function public.resolve_price(
  p_customer_id uuid,
  p_presentation_id uuid,
  p_qty numeric
)
returns table (price numeric, source public.price_source)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pres  public.product_presentations%rowtype;
  v_own   numeric;
begin
  if not public.is_active_user() then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select * into v_pres from public.product_presentations where id = p_presentation_id;
  if not found then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;

  if p_customer_id is not null then
    select cp.price into v_own
    from public.customer_prices cp
    where cp.customer_id = p_customer_id and cp.presentation_id = p_presentation_id;
    if v_own is not null then
      return query select v_own, 'especial'::public.price_source;
      return;
    end if;
  end if;

  return query select v_pres.general_price::numeric, 'general'::public.price_source;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Productos y presentaciones sin mayoreo
-- ----------------------------------------------------------------------------

-- p_presentations: [{name, factor, purchase_price, general_price, is_default}]
create or replace function public.create_product(
  p_name text,
  p_base_unit text,
  p_min_stock numeric,
  p_presentations jsonb,
  p_notes text default null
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
    insert into public.products (name, base_unit, min_stock, notes)
    values (
      trim(p_name),
      coalesce(nullif(trim(p_base_unit), ''), 'pieza'),
      coalesce(p_min_stock, 0),
      nullif(trim(coalesce(p_notes, '')), '')
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'product_name_taken' using errcode = 'P0001';
  end;

  for v_item in select * from jsonb_array_elements(p_presentations) loop
    begin
      insert into public.product_presentations (
        product_id, name, factor, purchase_price, general_price, is_default
      ) values (
        v_id,
        trim(v_item ->> 'name'),
        (v_item ->> 'factor')::numeric,
        coalesce((v_item ->> 'purchase_price')::numeric, 0),
        coalesce((v_item ->> 'general_price')::numeric, 0),
        -- Sin ninguna marcada, la primera es la presentación por defecto.
        case when v_defaults = 0 then v_index = 0
             else coalesce((v_item ->> 'is_default')::boolean, false) end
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

drop function public.save_presentation(uuid, text, numeric, numeric, numeric, numeric, numeric, boolean, uuid);

-- Alta (p_id null) o edición de una presentación. Marcarla por defecto
-- desmarca a la anterior en la misma transacción. Un cambio de costo queda en
-- el historial como «manual», pendiente de trasladar a los precios.
create or replace function public.save_presentation(
  p_product_id uuid,
  p_name text,
  p_factor numeric,
  p_purchase_price numeric,
  p_general_price numeric,
  p_is_default boolean default false,
  p_id uuid default null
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
        product_id, name, factor, purchase_price, general_price, is_default
      ) values (
        p_product_id, trim(p_name), p_factor,
        coalesce(p_purchase_price, 0), coalesce(p_general_price, 0), coalesce(p_is_default, false)
      )
      returning id into v_id;
    else
      update public.product_presentations
      set name = trim(p_name),
          factor = p_factor,
          purchase_price = coalesce(p_purchase_price, 0),
          general_price = coalesce(p_general_price, 0),
          is_default = coalesce(p_is_default, false),
          is_active = case when coalesce(p_is_default, false) then true else is_active end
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
-- 7. Precios de un cliente (ficha del cliente)
-- ----------------------------------------------------------------------------

-- Lote: [{ presentation_id, price }]; price null = quitar el precio propio
-- (el cliente vuelve al precio de lista). Deja un solo renglón de actividad
-- con lo que cambió y devuelve cuántos precios cambiaron.
create or replace function public.save_customer_prices(p_customer_id uuid, p_prices jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer  text;
  v_item      jsonb;
  v_pres      uuid;
  v_label     text;
  v_price     numeric;
  v_old       numeric;
  v_changes   jsonb := '[]'::jsonb;
begin
  perform public.assert_permission('precios.editar');

  select name into v_customer from public.customers where id = p_customer_id;
  if v_customer is null then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;
  if p_prices is null or jsonb_typeof(p_prices) <> 'array' then
    raise exception 'invalid_price' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_prices) loop
    begin
      v_pres := (v_item ->> 'presentation_id')::uuid;
      v_price := round(nullif(v_item ->> 'price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_price' using errcode = 'P0001';
    end;
    select p.name || ' · ' || pp.name into v_label
    from public.product_presentations pp
    join public.products p on p.id = pp.product_id
    where pp.id = v_pres;
    if v_label is null then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_price is not null and v_price <= 0 then
      raise exception 'invalid_price' using errcode = 'P0001', detail = v_label;
    end if;

    select cp.price into v_old
    from public.customer_prices cp
    where cp.customer_id = p_customer_id and cp.presentation_id = v_pres;

    if v_price is null then
      if v_old is not null then
        delete from public.customer_prices
        where customer_id = p_customer_id and presentation_id = v_pres;
        v_changes := v_changes || jsonb_build_object('presentation', v_label, 'from', v_old, 'to', null);
      end if;
    elsif v_old is distinct from v_price then
      insert into public.customer_prices (customer_id, presentation_id, price, user_id)
      values (p_customer_id, v_pres, v_price, auth.uid())
      on conflict (customer_id, presentation_id)
      do update set price = excluded.price, user_id = excluded.user_id;
      v_changes := v_changes || jsonb_build_object('presentation', v_label, 'from', v_old, 'to', v_price);
    end if;
  end loop;

  if jsonb_array_length(v_changes) > 0 then
    perform public.log_activity(
      'precios.cliente', 'customer', p_customer_id::text,
      jsonb_build_object(
        'name', v_customer, 'count', jsonb_array_length(v_changes), 'changes', v_changes
      )
    );
  end if;
  return jsonb_array_length(v_changes);
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Ajuste de precios por costo
-- ----------------------------------------------------------------------------

-- Pantalla «Ajustar precios» de un producto. payload:
--   { product_id, mode: 'monto' | 'porcentaje',
--     presentations: [{ presentation_id, cost?, list_price? }],
--     prices: [{ customer_id, presentation_id, price }] }
-- Los precios llegan calculados (la pantalla los propone y el usuario elige a
-- quién y los corrige); aquí se validan y se aplican juntos. Cambiar el costo
-- o el precio de lista pide además `productos.editar`. Los cambios de costo
-- pendientes de las presentaciones incluidas quedan trasladados, aunque no se
-- haya movido ningún precio (el usuario ya lo revisó).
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
  v_cost      numeric;
  v_list      numeric;
  v_customer  uuid;
  v_pres_id   uuid;
  v_price     numeric;
  v_rows      integer;
  v_costs     integer := 0;
  v_lists     integer := 0;
  v_prices    integer := 0;
  v_mode      text := coalesce(payload ->> 'mode', 'monto');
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

  perform set_config('app.cost_source', 'ajuste', true);

  for v_item in select * from jsonb_array_elements(coalesce(payload -> 'presentations', '[]'::jsonb)) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_item ->> 'presentation_id')::uuid and product_id = v_product.id;
      v_cost := round(nullif(v_item ->> 'cost', '')::numeric, 2);
      v_list := round(nullif(v_item ->> 'list_price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_price' using errcode = 'P0001';
    end;
    if v_pres.id is null then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if (v_cost is not null and v_cost < 0) or (v_list is not null and v_list < 0) then
      raise exception 'invalid_price' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_ids := v_ids || v_pres.id;

    if (v_cost is not null and v_cost <> v_pres.purchase_price)
       or (v_list is not null and v_list <> v_pres.general_price) then
      perform public.assert_permission('productos.editar');
      update public.product_presentations
      set purchase_price = coalesce(v_cost, purchase_price),
          general_price = coalesce(v_list, general_price)
      where id = v_pres.id;
      if v_cost is not null and v_cost <> v_pres.purchase_price then
        v_costs := v_costs + 1;
      end if;
      if v_list is not null and v_list <> v_pres.general_price then
        v_lists := v_lists + 1;
      end if;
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

  perform public.log_activity(
    'precios.ajustados', 'product', v_product.id::text,
    jsonb_build_object(
      'name', v_product.name,
      'mode', v_mode,
      'costs', v_costs,
      'list_prices', v_lists,
      'customer_prices', v_prices
    )
  );
  return jsonb_build_object('costs', v_costs, 'list_prices', v_lists, 'customer_prices', v_prices);
end;
$$;

-- ----------------------------------------------------------------------------
-- 9. Reporte: ventas por tipo de cliente
-- ----------------------------------------------------------------------------

-- La venta no guarda el tipo: se agrupa por el tipo que el cliente tiene hoy.
create or replace function public.report_sales_by_customer_type(p_from date, p_to date)
returns table (
  customer_type_id uuid,
  customer_type text,
  total numeric,
  sales integer,
  customers integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver');

  return query
  select
    c.customer_type_id,
    ct.name,
    sum(s.total)::numeric,
    count(*)::integer,
    count(distinct s.customer_id)::integer
  from public.sales s
  join public.customers c on c.id = s.customer_id
  join public.customer_types ct on ct.id = c.customer_type_id
  where s.status = 'activa' and s.date between p_from and p_to
  group by c.customer_type_id, ct.name
  order by sum(s.total) desc, ct.name;
end;
$$;

-- ----------------------------------------------------------------------------
-- 10. Etiquetas de permisos
-- ----------------------------------------------------------------------------

update public.permissions set label = 'Ver precios por cliente'
where key = 'precios.ver';
update public.permissions set label = 'Editar precios por cliente y ajustar precios'
where key = 'precios.editar';
