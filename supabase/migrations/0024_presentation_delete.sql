-- ============================================================================
-- LA YEMA · 0024 · Eliminar presentaciones sin tocar las notas (08/10/2026)
-- ============================================================================
-- Pedido de Alex: borrar una presentación desde la ficha del producto. Las
-- ventas, cotizaciones y compras que ya la llevan se quedan como están.
--
--   · `delete_presentation(id)` decide sola, como la devolución híbrida. Si
--     ningún documento la nombra, la BORRA, y con ella sus precios por cliente
--     y sus historiales de costo y de proveedor, que caen en cascada. Si alguno
--     la nombra, las FK `restrict` de las líneas detienen el borrado y la
--     ARCHIVA: `deleted_at` y `deleted_by`, inactiva y sin cambios de costo
--     pendientes. Archivada sale del catálogo, pero el renglón sigue ahí para
--     que cada línea conserve su nombre; sus precios por cliente también se
--     quedan, porque los usa la edición de una nota que ya la llevaba.
--   · `presentation_usage(id)` dice qué la lleva, para avisar antes.
--   · Una archivada no se edita ni se reactiva, y su nombre queda libre: el
--     índice único ya no la cuenta.
--   · Al editar un documento se conserva lo que ya llevaba. `price_document_lines`
--     (editar una venta) y `save_quote_internal` (editar o confirmar una
--     cotización guardada) aceptan una presentación fuera del catálogo
--     —archivada, desactivada o de un producto desactivado— si ese mismo
--     documento ya la traía. Antes, editar la venta fallaba con «La
--     presentación no existe» y la nota soltaba el renglón sin avisar. Un
--     documento nuevo sigue sin poder usarla.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Archivada
-- ----------------------------------------------------------------------------

alter table public.product_presentations
  add column deleted_at  timestamptz,
  add column deleted_by  uuid references public.profiles (id) on delete set null,
  add constraint product_presentations_deleted_inactive
    check (deleted_at is null or (not is_active and not is_default));

comment on column public.product_presentations.deleted_at is
  'Eliminada con documentos que la nombran: fuera del catálogo, viva para sus líneas.';

-- El nombre de una eliminada queda libre para una presentación nueva.
drop index public.product_presentations_name_unique;
create unique index product_presentations_name_unique
  on public.product_presentations (product_id, lower(name))
  where deleted_at is null;

-- ----------------------------------------------------------------------------
-- 2. Qué la lleva
-- ----------------------------------------------------------------------------

-- Para el aviso antes de eliminar. Cada documento cuenta una vez: una
-- cotización confirmada cuenta como su venta, salvo que la venta ya no lleve
-- la presentación. Las ventas canceladas cuentan (siguen mostrando su línea).
-- Devuelve { sales, quotes, purchases, open_quotes: [folio], customer_prices,
-- archive }; `archive` dice si delete_presentation archivará o borrará.
create or replace function public.presentation_usage(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sales      integer;
  v_quotes     integer;
  v_purchases  integer;
begin
  perform public.assert_permission('productos.editar');
  if not exists (
    select 1 from public.product_presentations where id = p_id and deleted_at is null
  ) then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;

  select count(distinct sl.sale_id) into v_sales
  from public.sale_lines sl
  where sl.presentation_id = p_id;

  select count(distinct q.id) into v_quotes
  from public.quote_lines ql
  join public.quotes q on q.id = ql.quote_id
  where ql.presentation_id = p_id
    and not exists (
      select 1 from public.sale_lines sl
      where sl.sale_id = q.sale_id and sl.presentation_id = p_id
    );

  select count(distinct pl.purchase_id) into v_purchases
  from public.purchase_lines pl
  where pl.presentation_id = p_id;

  return jsonb_build_object(
    'sales', v_sales,
    'quotes', v_quotes,
    'purchases', v_purchases,
    'open_quotes', coalesce((
      select jsonb_agg(t.folio order by t.folio)
      from (
        select distinct q.folio
        from public.quote_lines ql
        join public.quotes q on q.id = ql.quote_id
        where ql.presentation_id = p_id
          and q.status::text in ('borrador', 'enviada')
          and q.valid_until >= public.business_today()
      ) t
    ), '[]'::jsonb),
    'customer_prices', (
      select count(*) from public.customer_prices cp where cp.presentation_id = p_id
    ),
    'archive', exists (select 1 from public.sale_lines where presentation_id = p_id)
      or exists (select 1 from public.quote_lines where presentation_id = p_id)
      or exists (select 1 from public.purchase_lines where presentation_id = p_id)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Eliminar
-- ----------------------------------------------------------------------------

-- Devuelve { mode: 'borrada' | 'archivada', image_path }. Con `borrada` trae la
-- foto que hay que quitar de Storage (la acción lo hace: la base solo guarda la
-- ruta). La predeterminada no se elimina: primero se elige otra.
create or replace function public.delete_presentation(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row      public.product_presentations%rowtype;
  v_product  text;
  v_mode     text;
begin
  perform public.assert_permission('productos.editar');

  select * into v_row
  from public.product_presentations
  where id = p_id and deleted_at is null
  for update;
  if not found then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;
  if v_row.is_default then
    raise exception 'default_presentation_delete' using errcode = 'P0001';
  end if;

  -- Si una línea la nombra, la FK detiene el borrado y se archiva. `restrict`
  -- lanza restrict_violation; foreign_key_violation cubre una FK sin acción.
  begin
    delete from public.product_presentations where id = p_id;
    v_mode := 'borrada';
  exception when restrict_violation or foreign_key_violation then
    update public.product_presentations
    set deleted_at = now(), deleted_by = auth.uid(), is_active = false
    where id = p_id;
    -- No queda precio que mover por el costo de algo que ya no se vende.
    update public.presentation_cost_changes
    set pending = false
    where presentation_id = p_id and pending;
    v_mode := 'archivada';
  end;

  select name into v_product from public.products where id = v_row.product_id;
  perform public.log_activity(
    'presentacion.eliminada', 'product', v_row.product_id::text,
    jsonb_build_object(
      'name', v_product, 'presentation', v_row.name, 'presentation_id', p_id, 'mode', v_mode
    )
  );
  return jsonb_build_object(
    'mode', v_mode,
    'image_path', case when v_mode = 'borrada' then v_row.image_path end
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Una eliminada no se edita ni se reactiva
-- ----------------------------------------------------------------------------

-- Igual que en la 0004, salvo que no encuentra a una eliminada.
create or replace function public.set_presentation_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row      public.product_presentations%rowtype;
  v_product  text;
begin
  perform public.assert_permission('productos.editar');

  select * into v_row from public.product_presentations where id = p_id and deleted_at is null;
  if not found then
    raise exception 'presentation_not_found' using errcode = 'P0001';
  end if;
  if v_row.is_default and not p_active then
    raise exception 'default_presentation' using errcode = 'P0001';
  end if;
  if v_row.is_active = p_active then
    return;
  end if;

  update public.product_presentations set is_active = p_active where id = p_id;

  select name into v_product from public.products where id = v_row.product_id;
  perform public.log_activity(
    case when p_active then 'presentacion.reactivada' else 'presentacion.desactivada' end,
    'product', v_row.product_id::text,
    jsonb_build_object('name', v_product, 'presentation', v_row.name, 'presentation_id', p_id)
  );
end;
$$;

-- Igual que en la 0019, salvo que no encuentra a una eliminada.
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

-- ----------------------------------------------------------------------------
-- 5. Un documento conserva lo que ya llevaba
-- ----------------------------------------------------------------------------

-- Igual que en la 0008, salvo que acepta una presentación fuera del catálogo
-- (o de un producto desactivado) cuando la venta que se edita ya la llevaba
-- (`p_old_lines`).
create or replace function public.price_document_lines(
  p_customer_id uuid,
  p_lines jsonb,
  p_old_lines jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line       jsonb;
  v_result     jsonb := '[]'::jsonb;
  v_pres       public.product_presentations%rowtype;
  v_product    public.products%rowtype;
  v_qty        numeric;
  v_pct        numeric;
  v_given      numeric;
  v_price      numeric;
  v_source     public.price_source;
  v_old        jsonb;
  v_can_price  boolean := public.has_permission('ventas.cambiar_precio');
  v_seen       uuid[] := '{}';
  v_kept       boolean;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_line ->> 'presentation_id')::uuid;
    exception when others then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end;
    if v_pres.id is null then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    -- Fuera del catálogo solo entra si la venta que se edita ya la llevaba.
    v_kept := (coalesce(p_old_lines, '{}'::jsonb) -> v_pres.id::text) is not null;
    if not v_pres.is_active and not v_kept then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_pres.id = any (v_seen) then
      raise exception 'duplicate_line' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_seen := v_seen || v_pres.id;

    select * into v_product from public.products where id = v_pres.product_id;
    if not v_product.is_active and not v_kept then
      raise exception 'product_inactive' using errcode = 'P0001', detail = v_product.name;
    end if;

    begin
      v_qty := round((v_line ->> 'qty')::numeric, 3);
      v_pct := round(coalesce(nullif(v_line ->> 'line_discount_pct', '')::numeric, 0), 2);
      v_given := round(nullif(v_line ->> 'unit_price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_pct < 0 or v_pct > 100 then
      raise exception 'invalid_discount' using errcode = 'P0001';
    end if;

    select r.price, r.source into v_price, v_source
    from public.resolve_price(p_customer_id, v_pres.id, v_qty) r;

    if v_given is not null and v_given <> v_price then
      if v_given < 0 then
        raise exception 'invalid_price' using errcode = 'P0001';
      end if;
      v_old := coalesce(p_old_lines, '{}'::jsonb) -> v_pres.id::text;
      if v_old is not null and (v_old ->> 'unit_price')::numeric = v_given then
        v_price := v_given;
        v_source := (v_old ->> 'price_source')::public.price_source;
      elsif v_can_price then
        v_price := v_given;
        v_source := 'manual';
      end if;
    end if;

    v_result := v_result || jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'base_unit', v_product.base_unit,
      'presentation_id', v_pres.id,
      'qty', v_qty,
      'factor', v_pres.factor,
      'unit_price', v_price,
      'price_source', v_source,
      'line_discount_pct', v_pct
    );
  end loop;
  return v_result;
end;
$$;

revoke execute on function public.price_document_lines(uuid, jsonb, jsonb) from public, anon, authenticated;

-- Igual que en la 0015, salvo que acepta una presentación fuera del catálogo
-- (o de un producto desactivado) cuando la cotización que se edita ya la
-- llevaba.
create or replace function public.save_quote_internal(payload jsonb, p_log boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id          uuid;
  v_existing    public.quotes%rowtype;
  v_customer    public.customers%rowtype;
  v_date        date;
  v_valid       date;
  v_payment     public.sale_payment_method;
  v_discount    numeric(14, 2);
  v_lines       jsonb;
  v_line        jsonb;
  v_old_lines   jsonb := '{}'::jsonb;
  v_pres        public.product_presentations%rowtype;
  v_product     public.products%rowtype;
  v_qty         numeric;
  v_pct         numeric;
  v_given       numeric;
  v_price       numeric;
  v_source      public.price_source;
  v_can_price   boolean;
  v_seen        uuid[] := '{}';
  v_kept        boolean;
  v_index       integer := 0;
  v_folio       text;
  v_subtotal    numeric(14, 2);
  v_total       numeric(14, 2);
  v_kind        public.delivery_kind;
  v_vehicle     uuid;
  v_ddate       date;
  v_addr        public.customer_addresses%rowtype;
  v_addr_id     uuid;
  v_zone        uuid;
  v_label       text := nullif(trim(coalesce(payload ->> 'save_address_label', '')), '');
  v_address     text := nullif(trim(coalesce(payload ->> 'address', '')), '');
  v_refs        text := nullif(trim(coalesce(payload ->> 'delivery_references', '')), '');
  v_location    text := nullif(trim(coalesce(payload ->> 'location', '')), '');
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    v_id := nullif(payload ->> 'id', '')::uuid;
  exception when others then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end;

  if v_id is not null then
    select * into v_existing from public.quotes where id = v_id for update;
    if not found then
      raise exception 'quote_not_found' using errcode = 'P0001';
    end if;
    if v_existing.status = 'convertida' then
      raise exception 'quote_converted' using errcode = 'P0001';
    end if;
    select coalesce(jsonb_object_agg(
      ql.presentation_id::text,
      jsonb_build_object('unit_price', ql.unit_price, 'price_source', ql.price_source)
    ), '{}'::jsonb)
    into v_old_lines
    from public.quote_lines ql where ql.quote_id = v_id;
  end if;

  begin
    select * into v_customer from public.customers where id = (payload ->> 'customer_id')::uuid;
  exception when others then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end;
  if v_customer.id is null then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;
  if not v_customer.is_active then
    raise exception 'customer_inactive' using errcode = 'P0001';
  end if;

  begin
    v_date := coalesce(nullif(payload ->> 'date', '')::date, public.business_today());
    v_valid := coalesce(nullif(payload ->> 'valid_until', '')::date, v_date + 15);
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_valid < v_date then
    raise exception 'invalid_valid_until' using errcode = 'P0001';
  end if;

  begin
    v_payment := nullif(payload ->> 'proposed_payment', '')::public.sale_payment_method;
  exception when others then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end;

  begin
    v_discount := round(coalesce(nullif(payload ->> 'global_discount', '')::numeric, 0), 2);
  exception when others then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end;
  if v_discount < 0 then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end if;

  v_lines := payload -> 'lines';
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  -- Entrega: opcional mientras sea cotización; se valida lo que llega.
  begin
    v_kind := nullif(payload ->> 'delivery_kind', '')::public.delivery_kind;
  exception when others then
    raise exception 'invalid_delivery_kind' using errcode = 'P0001';
  end;

  if v_kind = 'domicilio' then
    begin
      v_vehicle := nullif(payload ->> 'vehicle_id', '')::uuid;
    exception when others then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end;
    if v_vehicle is not null and not exists (
      select 1 from public.warehouses w
      where w.id = v_vehicle and w.kind = 'vehiculo' and w.is_active
    ) then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end if;

    begin
      v_ddate := nullif(payload ->> 'delivery_date', '')::date;
    exception when others then
      raise exception 'invalid_delivery_date' using errcode = 'P0001';
    end;
    if v_ddate is not null and v_ddate < v_date then
      raise exception 'invalid_delivery_date' using errcode = 'P0001';
    end if;

    begin
      v_addr_id := nullif(payload ->> 'delivery_address_id', '')::uuid;
    exception when others then
      raise exception 'address_not_found' using errcode = 'P0001';
    end;

    if v_addr_id is not null then
      select * into v_addr
      from public.customer_addresses
      where id = v_addr_id and customer_id = v_customer.id and is_active;
      if v_addr.id is null then
        raise exception 'address_not_found' using errcode = 'P0001';
      end if;
    else
      begin
        v_zone := nullif(payload ->> 'delivery_zone_id', '')::uuid;
      exception when others then
        raise exception 'zone_not_found' using errcode = 'P0001';
      end;
      if v_zone is not null and not exists (select 1 from public.zones where id = v_zone) then
        raise exception 'zone_not_found' using errcode = 'P0001';
      end if;

      if v_label is not null and (v_address is not null or v_location is not null) then
        if char_length(v_label) > 60 then
          raise exception 'invalid_address_label' using errcode = 'P0001';
        end if;
        insert into public.customer_addresses (
          customer_id, label, address, delivery_references, location, zone_id, is_default
        ) values (
          v_customer.id, v_label, v_address, v_refs, v_location, v_zone,
          not exists (
            select 1 from public.customer_addresses
            where customer_id = v_customer.id and is_default and is_active
          )
        )
        returning * into v_addr;
      end if;
    end if;

    -- Una dirección guardada manda: la cotización imprime sus datos.
    if v_addr.id is not null then
      v_addr_id := v_addr.id;
      v_address := v_addr.address;
      v_refs := v_addr.delivery_references;
      v_location := v_addr.location;
      v_zone := v_addr.zone_id;
    end if;
  elsif v_kind = 'mostrador' then
    v_address := null;
    v_refs := null;
    v_location := null;
  end if;

  v_can_price := public.has_permission('ventas.cambiar_precio');

  if v_id is null then
    insert into public.quotes (
      customer_id, date, valid_until, proposed_payment, global_discount,
      location, address, delivery_references, notes, user_id,
      delivery_kind, vehicle_id, delivery_date, delivery_address_id, delivery_zone_id
    ) values (
      v_customer.id, v_date, v_valid, v_payment, v_discount,
      v_location, v_address, v_refs,
      nullif(trim(coalesce(payload ->> 'notes', '')), ''),
      auth.uid(),
      v_kind, v_vehicle, v_ddate, v_addr_id, v_zone
    )
    returning id, folio into v_id, v_folio;
  else
    update public.quotes
    set customer_id = v_customer.id,
        date = v_date,
        valid_until = v_valid,
        proposed_payment = v_payment,
        global_discount = v_discount,
        location = v_location,
        address = v_address,
        delivery_references = v_refs,
        notes = nullif(trim(coalesce(payload ->> 'notes', '')), ''),
        delivery_kind = v_kind,
        vehicle_id = v_vehicle,
        delivery_date = v_ddate,
        delivery_address_id = v_addr_id,
        delivery_zone_id = v_zone
    where id = v_id
    returning folio into v_folio;
    delete from public.quote_lines where quote_id = v_id;
  end if;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_line ->> 'presentation_id')::uuid;
    exception when others then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end;
    if v_pres.id is null then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    -- Fuera del catálogo solo entra si la cotización que se edita ya la llevaba.
    v_kept := (v_old_lines -> v_pres.id::text) is not null;
    if not v_pres.is_active and not v_kept then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_pres.id = any (v_seen) then
      raise exception 'duplicate_line' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_seen := v_seen || v_pres.id;

    select * into v_product from public.products where id = v_pres.product_id;
    if not v_product.is_active and not v_kept then
      raise exception 'product_inactive' using errcode = 'P0001', detail = v_product.name;
    end if;

    begin
      v_qty := round((v_line ->> 'qty')::numeric, 3);
      v_pct := round(coalesce(nullif(v_line ->> 'line_discount_pct', '')::numeric, 0), 2);
      v_given := round(nullif(v_line ->> 'unit_price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_pct < 0 or v_pct > 100 then
      raise exception 'invalid_discount' using errcode = 'P0001';
    end if;

    select r.price, r.source into v_price, v_source
    from public.resolve_price(v_customer.id, v_pres.id, v_qty) r;

    if v_given is not null and v_given <> v_price then
      if v_given < 0 then
        raise exception 'invalid_price' using errcode = 'P0001';
      end if;
      if v_can_price or (
        v_old_lines -> v_pres.id::text ->> 'price_source' = 'manual'
        and (v_old_lines -> v_pres.id::text ->> 'unit_price')::numeric = v_given
      ) then
        v_price := v_given;
        v_source := 'manual';
      end if;
    end if;

    insert into public.quote_lines (
      quote_id, product_id, presentation_id, qty, unit_price, price_source,
      line_discount_pct, sort_order
    ) values (
      v_id, v_product.id, v_pres.id, v_qty, v_price, v_source, v_pct, v_index
    );
    v_index := v_index + 1;
  end loop;

  select coalesce(sum(subtotal), 0) into v_subtotal from public.quote_lines where quote_id = v_id;
  if v_discount > v_subtotal then
    raise exception 'discount_exceeds_subtotal' using errcode = 'P0001';
  end if;
  v_total := v_subtotal - v_discount;
  update public.quotes set subtotal = v_subtotal, total = v_total where id = v_id;

  if p_log then
    perform public.log_activity(
      case when v_existing.id is null then 'cotizacion.creada' else 'cotizacion.editada' end,
      'quote', v_id::text,
      jsonb_build_object('folio', v_folio, 'name', v_customer.name, 'lines', v_index, 'total', v_total)
    );
  end if;

  return jsonb_build_object(
    'quote_id', v_id, 'folio', v_folio, 'subtotal', v_subtotal, 'total', v_total
  );
end;
$$;

revoke execute on function public.save_quote_internal(jsonb, boolean)
  from public, anon, authenticated;
