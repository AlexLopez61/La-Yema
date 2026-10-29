import * as React from 'react';
import type { Metadata, Route } from 'next';
import { redirect } from 'next/navigation';

import { OrdersView } from '@/components/orders/OrdersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { listWarehouses } from '@/lib/inventory/queries';
import { isQuoteOnly } from '@/lib/orders/model';
import { getOrder, listOrders } from '@/lib/orders/queries';
import { listActiveZones, loadNoteSaleData } from '@/lib/quotes/formData';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Pedidos' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Pedidos · M2 con `ventas.ver` o `cotizaciones.ver`. Trae los pedidos
 * abiertos de cualquier fecha más los del periodo (mes en curso por defecto,
 * `?desde&hasta&preset`), sin las cotizaciones que esperan respuesta (esas
 * viven en Cotizaciones); `?ver=` acepta el id del pedido, de su cotización o
 * de su venta y abre la ficha aunque quede fuera de la lista, y una cotización
 * sin aprobar se abre en Cotizaciones. Con `ventas.crear` carga almacenes,
 * crédito y zonas para confirmar los pedidos que el cliente ya aceptó.
 */
export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; preset?: string; ver?: string }>;
}) {
  const profile = await requirePagePermission('ventas.ver', 'cotizaciones.ver');
  const params = await searchParams;
  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);
  const canSell = profile.permissions.includes('ventas.crear');

  const [orders, warehouses, sale, zones] = await Promise.all([
    listOrders({ from: dateWindow.from, to: dateWindow.to }),
    canSell ? listWarehouses() : Promise.resolve([]),
    canSell ? loadNoteSaleData({ canSeeStock: false }) : Promise.resolve({ credit: {} }),
    canSell ? listActiveZones() : Promise.resolve([]),
  ]);

  const ver = params.ver && UUID.test(params.ver) ? params.ver : undefined;
  const inList = ver
    ? orders.some((o) => o.id === ver || o.sale?.id === ver || o.quote?.id === ver)
    : true;
  const outsideOrder = ver && !inList ? await getOrder(ver) : null;
  // Lo que el cliente todavía no aprueba se ve en Cotizaciones (enlaces de antes incluidos).
  if (outsideOrder && isQuoteOnly(outsideOrder)) {
    redirect(`/cotizaciones?ver=${outsideOrder.id}` as Route);
  }

  return (
    <React.Suspense fallback={null}>
      <OrdersView
        orders={orders}
        outsideOrder={outsideOrder}
        warehouses={warehouses.filter((w) => w.isActive)}
        defaultWarehouseId={profile.defaultWarehouseId}
        credit={sale.credit}
        zones={zones}
        range={{ from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset }}
        today={todayIsoEnMexico()}
      />
    </React.Suspense>
  );
}
