-- ============================================================================
-- 0030 · Cada foto es de quien es (pedido de Alex, 03/11/2026)
-- ----------------------------------------------------------------------------
-- El producto base tiene su foto y cada presentación la suya (0019): una
-- presentación sin foto se ve sin foto, nunca con la del producto. La app ya
-- no las mezcla; lo único que las mezclaba en SQL eran los renglones de
-- `portal_order` (0027), que tomaban la del producto cuando la presentación no
-- tenía. La función queda igual salvo esas dos líneas.
-- ============================================================================

-- Un pedido completo para el portal: el renglón de `orders`, sus productos
-- (los de la venta si ya se confirmó; si no, los de la cotización), la
-- entrega y lo cobrado. Acepta el id del pedido, de la cotización o de la
-- venta, como `?ver=` en Pedidos. La foto de cada renglón es la de su
-- presentación.
create or replace function public.portal_order(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_quote  public.quotes%rowtype;
  v_sale   public.sales%rowtype;
  v_lines  jsonb;
begin
  perform public.assert_permission('portal.pedidos');

  select * into v_order
  from public.orders o
  where o.id = p_id or o.quote_id = p_id or o.sale_id = p_id
  order by (o.id = p_id) desc
  limit 1;
  if v_order.id is null then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  if v_order.quote_id is not null then
    select * into v_quote from public.quotes where id = v_order.quote_id;
  end if;
  if v_order.sale_id is not null then
    select * into v_sale from public.sales where id = v_order.sale_id;
  end if;

  if v_sale.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'presentation_id', pp.id,
      'product_name', pr.name,
      'presentation_name', pp.name,
      'base_unit', pr.base_unit,
      'factor', sl.factor,
      'qty', sl.qty,
      'unit_price', sl.unit_price,
      'line_discount_pct', sl.line_discount_pct,
      'subtotal', sl.subtotal,
      'image_path', pp.image_path
    ) order by sl.sort_order), '[]'::jsonb)
    into v_lines
    from public.sale_lines sl
    join public.product_presentations pp on pp.id = sl.presentation_id
    join public.products pr on pr.id = sl.product_id
    where sl.sale_id = v_sale.id;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'presentation_id', pp.id,
      'product_name', pr.name,
      'presentation_name', pp.name,
      'base_unit', pr.base_unit,
      'factor', pp.factor,
      'qty', ql.qty,
      'unit_price', ql.unit_price,
      'line_discount_pct', ql.line_discount_pct,
      'subtotal', ql.subtotal,
      'image_path', pp.image_path
    ) order by ql.sort_order), '[]'::jsonb)
    into v_lines
    from public.quote_lines ql
    join public.product_presentations pp on pp.id = ql.presentation_id
    join public.products pr on pr.id = ql.product_id
    where ql.quote_id = v_quote.id;
  end if;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'lines', coalesce(v_lines, '[]'::jsonb),
    'quote', case when v_quote.id is null then null else jsonb_build_object(
      'id', v_quote.id,
      'folio', v_quote.folio,
      'status', v_quote.status,
      'date', v_quote.date,
      'valid_until', v_quote.valid_until,
      'public_token', v_quote.public_token,
      'notes', v_quote.notes,
      'proposed_payment', v_quote.proposed_payment,
      'subtotal', v_quote.subtotal,
      'global_discount', v_quote.global_discount,
      'total', v_quote.total,
      'delivery_kind', v_quote.delivery_kind,
      'delivery_date', v_quote.delivery_date,
      'delivery_address_id', v_quote.delivery_address_id,
      'delivery_zone_id', v_quote.delivery_zone_id,
      'address', v_quote.address,
      'delivery_references', v_quote.delivery_references,
      'location', v_quote.location,
      'ordered_at', v_quote.ordered_at,
      'mine', coalesce(v_quote.user_id = auth.uid(), false),
      'editable', coalesce(
        v_quote.user_id = auth.uid()
        and v_quote.sale_id is null
        and v_quote.status::text in ('borrador', 'enviada'),
        false
      )
    ) end,
    'sale', case when v_sale.id is null then null else jsonb_build_object(
      'id', v_sale.id,
      'folio', v_sale.folio,
      'date', v_sale.date,
      'status', v_sale.status,
      'subtotal', v_sale.subtotal,
      'global_discount', v_sale.global_discount,
      'total', v_sale.total,
      'paid_amount', v_sale.paid_amount,
      'payment_method', v_sale.payment_method,
      'pending_payment', v_sale.pending_payment,
      'due_date', v_sale.due_date,
      'delivery_kind', v_sale.delivery_kind,
      'delivery_status', v_sale.delivery_status,
      'delivery_date', v_sale.delivery_date,
      'delivered_at', v_sale.delivered_at,
      'delivery_received_by', v_sale.delivery_received_by,
      'delivery_address', v_sale.delivery_address,
      'delivery_references', v_sale.delivery_references,
      'delivery_location', v_sale.delivery_location,
      'notes', v_sale.notes
    ) end
  );
end;
$$;

