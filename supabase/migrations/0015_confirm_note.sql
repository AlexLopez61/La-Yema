-- ============================================================================
-- 0015 · Nota única: toda venta nace de una cotización confirmada
--
-- La nota se captura una sola vez. Sin elegir cómo paga se guarda como
-- cotización; al elegirlo se confirma como venta en el mismo paso
-- (`confirm_note`), que guarda la cotización y la convierte en una sola
-- transacción: si el servidor pide confirmar el crédito o no alcanza la
-- existencia, no queda nada a medias.
--
--   quotes.delivery_*        — la entrega que se capturó en la nota (cómo,
--                              camioneta, fecha, dirección guardada y zona),
--                              para confirmarla después sin volver a pedirla.
--   save_quote_internal()    — el cuerpo de save_quote sin revisar permisos;
--                              guarda la entrega y, con `save_address_label`,
--                              la dirección nueva en el cliente.
--   save_quote()             — permisos (crear | editar) + save_quote_internal.
--   convert_quote_to_sale()  — ahora con `ventas.crear`; la entrega que no
--                              llega en el pago sale de la cotización.
--   confirm_note()           — guarda la nota y la convierte en venta.
--
-- `cotizaciones.convertir` desaparece: confirmar una venta es vender.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Entrega capturada en la cotización
-- ----------------------------------------------------------------------------

alter table public.quotes
  add column delivery_kind        public.delivery_kind,
  add column vehicle_id           uuid references public.warehouses (id) on delete set null,
  add column delivery_date        date,
  add column delivery_address_id  uuid references public.customer_addresses (id) on delete set null,
  add column delivery_zone_id     uuid references public.zones (id) on delete set null;

-- ----------------------------------------------------------------------------
-- 2. Guardar la cotización
-- ----------------------------------------------------------------------------

-- payload: el de save_quote (0007) más la entrega opcional:
--   delivery_kind? (mostrador | domicilio), vehicle_id?, delivery_date?,
--   delivery_address_id? (dirección guardada del cliente; copia sus datos) o
--   address / delivery_references / location escritos con delivery_zone_id? y
--   save_address_label? (con nombre, la dirección se guarda en el cliente).
-- Con `p_log` en false no deja rastro (lo deja confirm_note como venta).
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

-- Alta (`cotizaciones.crear`) o edición (`cotizaciones.editar`) de una
-- cotización. Devuelve { quote_id, folio, subtotal, total }.
create or replace function public.save_quote(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  begin
    v_id := nullif(payload ->> 'id', '')::uuid;
  exception when others then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end;
  if v_id is null then
    perform public.assert_permission('cotizaciones.crear');
  else
    perform public.assert_permission('cotizaciones.editar');
  end if;
  return public.save_quote_internal(payload);
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Convertir en venta
-- ----------------------------------------------------------------------------

-- Igual que en la 0012, salvo el permiso (`ventas.crear`) y la entrega: si el
-- pago no trae `delivery_kind`, se usa la que se capturó en la cotización (con
-- la fecha movida a hoy si ya pasó y la dirección guardada solo si sigue
-- activa); si no trae nada, la dirección escrita en la cotización.
create or replace function public.convert_quote_to_sale(
  p_quote_id uuid,
  p_warehouse_id uuid,
  p_payment jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote    public.quotes%rowtype;
  v_lines    jsonb;
  v_result   jsonb;
  v_payment  jsonb := coalesce(p_payment, '{}'::jsonb);
  v_delivery jsonb;
begin
  perform public.assert_permission('ventas.crear');

  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end if;
  if v_quote.status = 'convertida' then
    raise exception 'quote_converted' using errcode = 'P0001';
  end if;
  if v_quote.valid_until < public.business_today() then
    raise exception 'quote_expired' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object(
    'product_id', ql.product_id,
    'presentation_id', ql.presentation_id,
    'qty', ql.qty,
    'factor', pp.factor,
    'unit_price', ql.unit_price,
    'price_source', ql.price_source,
    'line_discount_pct', ql.line_discount_pct
  ) order by ql.sort_order)
  into v_lines
  from public.quote_lines ql
  join public.product_presentations pp on pp.id = ql.presentation_id
  where ql.quote_id = p_quote_id;
  if v_lines is null then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  v_result := public.create_sale_internal(
    v_payment - 'date' || jsonb_build_object(
      'customer_id', v_quote.customer_id,
      'warehouse_id', p_warehouse_id,
      'global_discount', v_quote.global_discount,
      'quote_id', v_quote.id,
      'notes', coalesce(nullif(trim(coalesce(v_payment ->> 'notes', '')), ''), v_quote.notes)
    ),
    v_lines
  );

  if nullif(v_payment ->> 'delivery_kind', '') is null and v_quote.delivery_kind is not null then
    v_delivery := jsonb_build_object(
      'delivery_kind', v_quote.delivery_kind,
      'vehicle_id', v_quote.vehicle_id,
      'delivery_date', greatest(v_quote.delivery_date, public.business_today()),
      'delivery_address_id', (
        select a.id from public.customer_addresses a
        where a.id = v_quote.delivery_address_id
          and a.customer_id = v_quote.customer_id
          and a.is_active
      ),
      'delivery_address', v_quote.address,
      'delivery_references', v_quote.delivery_references,
      'delivery_location', v_quote.location,
      'delivery_zone_id', v_quote.delivery_zone_id
    );
  else
    v_delivery := v_payment || jsonb_build_object(
      'delivery_address', coalesce(nullif(v_payment ->> 'delivery_address', ''), v_quote.address),
      'delivery_references',
        coalesce(nullif(v_payment ->> 'delivery_references', ''), v_quote.delivery_references),
      'delivery_location', coalesce(nullif(v_payment ->> 'delivery_location', ''), v_quote.location)
    );
  end if;
  perform public.apply_sale_delivery((v_result ->> 'sale_id')::uuid, v_delivery);

  update public.quotes
  set status = 'convertida', sale_id = (v_result ->> 'sale_id')::uuid
  where id = p_quote_id;

  perform public.log_activity(
    'cotizacion.convertida', 'quote', p_quote_id::text,
    jsonb_build_object(
      'folio', v_quote.folio, 'name', v_result ->> 'customer',
      'sale_folio', v_result ->> 'folio', 'total', v_result -> 'total'
    )
  );
  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Confirmar la nota
-- ----------------------------------------------------------------------------

-- payload: el de save_quote_internal (con `id` si la nota ya era cotización)
-- más `warehouse_id` y el pago de la venta: payment_method, initial_payment?,
-- initial_payment_method?, pending_payment?, schedule?, allow_over_credit?.
-- Guarda la cotización con los precios de hoy y la convierte en venta en la
-- misma transacción. Devuelve lo de convert_quote_to_sale más `quote_id` y
-- `quote_folio`.
create or replace function public.confirm_note(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id        uuid;
  v_warehouse uuid;
  v_valid     date;
  v_today     date := public.business_today();
  v_saved     jsonb;
  v_pay       jsonb;
  v_result    jsonb;
begin
  perform public.assert_permission('ventas.crear');
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    v_id := nullif(payload ->> 'id', '')::uuid;
  exception when others then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end;
  -- Cambiar una cotización guardada sigue pidiendo poder editarla.
  if v_id is not null then
    perform public.assert_permission('cotizaciones.editar');
  end if;

  begin
    v_warehouse := (payload ->> 'warehouse_id')::uuid;
  exception when others then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end;
  begin
    v_valid := nullif(payload ->> 'valid_until', '')::date;
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;

  -- Se confirma hoy con los precios de hoy: la nota no puede quedar vencida.
  v_saved := public.save_quote_internal(
    payload || jsonb_build_object('valid_until', greatest(coalesce(v_valid, v_today + 15), v_today)),
    false
  );

  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  into v_pay
  from jsonb_each(payload)
  where key = any (array[
    'payment_method', 'initial_payment', 'initial_payment_method',
    'pending_payment', 'schedule', 'allow_over_credit'
  ]);

  v_result := public.convert_quote_to_sale((v_saved ->> 'quote_id')::uuid, v_warehouse, v_pay);

  perform public.log_activity(
    'venta.registrada', 'sale', v_result ->> 'sale_id',
    jsonb_build_object(
      'folio', v_result ->> 'folio', 'name', v_result ->> 'customer',
      'warehouse', v_result ->> 'warehouse', 'total', v_result -> 'total',
      'balance', v_result -> 'balance', 'payment_method', payload ->> 'payment_method',
      'delivery_kind', coalesce(nullif(payload ->> 'delivery_kind', ''), 'mostrador'),
      'quote_folio', v_saved ->> 'folio'
    )
  );

  return v_result || jsonb_build_object(
    'quote_id', v_saved ->> 'quote_id', 'quote_folio', v_saved ->> 'folio'
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Permisos: confirmar una venta es vender
-- ----------------------------------------------------------------------------

delete from public.permissions where key = 'cotizaciones.convertir';

update public.permissions
set label = 'Registrar ventas y confirmar cotizaciones'
where key = 'ventas.crear';
