import * as React from 'react';
import type { Metadata, Route } from 'next';
import { redirect } from 'next/navigation';

import { QuotesView } from '@/components/quotes/QuotesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { listWarehouses } from '@/lib/inventory/queries';
import { getOrder, listQuoteOrders } from '@/lib/orders/queries';
import { listActiveZones, loadNoteSaleData } from '@/lib/quotes/formData';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Cotizaciones' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Los enlaces de antes (`?estado=`) llegan a la vista equivalente. */
const LEGACY_VIEW: Record<string, string> = {
  convertida: 'aceptadas',
  vencida: 'vencidas',
  todas: 'todas',
};

/**
 * Cotizaciones · M2 con `cotizaciones.ver`. Trae las abiertas y las aceptadas
 * sin confirmar de cualquier fecha, las vencidas de los últimos 30 días y las
 * del periodo (mes en curso por defecto, `?desde&hasta&preset`); `?ver=`
 * acepta el id de la cotización o de su venta y abre la ficha aunque quede
 * fuera de la lista. Una venta que no nació de una cotización se ve en
 * Pedidos. Con `ventas.crear` carga almacenes, crédito y zonas para
 * convertirla en pedido.
 */
export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{
    desde?: string;
    hasta?: string;
    preset?: string;
    ver?: string;
    estado?: string;
  }>;
}) {
  const profile = await requirePagePermission('cotizaciones.ver');
  const params = await searchParams;
  if (params.estado && LEGACY_VIEW[params.estado]) {
    redirect(`/cotizaciones?vista=${LEGACY_VIEW[params.estado]}` as Route);
  }
  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);
  const today = todayIsoEnMexico();
  const canSell = profile.permissions.includes('ventas.crear');

  const [orders, warehouses, sale, zones] = await Promise.all([
    listQuoteOrders({ from: dateWindow.from, to: dateWindow.to }, today),
    canSell ? listWarehouses() : Promise.resolve([]),
    canSell ? loadNoteSaleData({ canSeeStock: false }) : Promise.resolve({ credit: {} }),
    canSell ? listActiveZones() : Promise.resolve([]),
  ]);

  const ver = params.ver && UUID.test(params.ver) ? params.ver : undefined;
  const inList = ver
    ? orders.some((o) => o.id === ver || o.quote?.id === ver || o.sale?.id === ver)
    : true;
  const outsideOrder = ver && !inList ? await getOrder(ver) : null;
  // Una venta directa (sin cotización) no tiene ficha aquí: es un pedido.
  if (outsideOrder && !outsideOrder.quote) {
    redirect(`/pedidos?ver=${outsideOrder.id}` as Route);
  }

  return (
    <React.Suspense fallback={null}>
      <QuotesView
        orders={orders}
        outsideOrder={outsideOrder}
        warehouses={warehouses.filter((w) => w.isActive)}
        defaultWarehouseId={profile.defaultWarehouseId}
        credit={sale.credit}
        zones={zones}
        range={{ from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset }}
        today={today}
      />
    </React.Suspense>
  );
}
