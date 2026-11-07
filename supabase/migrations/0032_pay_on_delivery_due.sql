-- ============================================================================
-- LA YEMA · 0032 · El cobro al entregar vence el día de la entrega (04/11/2026)
-- ============================================================================
-- «Generar pedido» a domicilio llega marcado «Al entregar» (Alex 04/11/2026:
-- casi siempre el repartidor cobra en efectivo cuando entrega). Ese cobro es
-- el pago pendiente de la 0011 (`sales.pending_payment`: un solo pago por el
-- total), que vencía el día de la VENTA: un pedido para mañana amanecía
-- atrasado y, con `customer_overdue`, frenaba los siguientes pedidos del
-- cliente.
--
-- Ahora vence el día de la ENTREGA y la sigue cuando se reprograma o se cambia
-- (`reschedule_delivery`, `update_sale_delivery`, `apply_sale_delivery`): lo
-- hace un trigger sobre `sales`, así ninguna RPC cambia. Si se entrega y no se
-- cobra, queda vencido desde el día siguiente a la fecha de entrega, como
-- cualquier saldo. Un pago pendiente de mostrador (las ventas de antes del
-- 14/10/2026) conserva la fecha de la venta.
-- ============================================================================

create or replace function public.sync_pending_payment_due()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_due date;
begin
  if not new.pending_payment or new.payment_method <> 'credito' then
    return new;
  end if;

  v_due := case
    when new.delivery_kind = 'domicilio' and new.delivery_date is not null
      then greatest(new.delivery_date, new.date)
    else new.date
  end;

  new.due_date := v_due;
  update public.sale_installments
  set due_date = v_due
  where sale_id = new.id and due_date <> v_due;
  return new;
end;
$$;

revoke execute on function public.sync_pending_payment_due() from public, anon, authenticated;

-- `apply_sale_delivery` escribe la entrega DESPUÉS de crear la venta y su plan
-- (`create_sale_internal`), así que basta con escuchar los cambios.
create trigger sales_pending_payment_due
  before update of delivery_kind, delivery_date, pending_payment on public.sales
  for each row execute function public.sync_pending_payment_due();

-- Lo que ya existe: las ventas al entregar activas pasan a vencer el día de su
-- entrega.
update public.sale_installments i
set due_date = greatest(s.delivery_date, s.date)
from public.sales s
where i.sale_id = s.id
  and s.status = 'activa' and s.pending_payment and s.payment_method = 'credito'
  and s.delivery_kind = 'domicilio' and s.delivery_date is not null
  and i.due_date <> greatest(s.delivery_date, s.date);

update public.sales s
set due_date = greatest(s.delivery_date, s.date)
where s.status = 'activa' and s.pending_payment and s.payment_method = 'credito'
  and s.delivery_kind = 'domicilio' and s.delivery_date is not null
  and s.due_date is distinct from greatest(s.delivery_date, s.date);
