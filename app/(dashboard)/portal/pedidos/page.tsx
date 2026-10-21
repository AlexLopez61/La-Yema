import * as React from 'react';
import type { Metadata } from 'next';

import { PortalOrdersView } from '@/components/portal/PortalOrdersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { getPortalOrder, listPortalOrders } from '@/lib/portal/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Mis pedidos' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Portal de vendedores · Mis pedidos (M2, `portal.pedidos`). Lo que levantó el
 * vendedor: lo abierto de cualquier fecha y lo demás del periodo (mes en curso
 * por omisión, `?desde&hasta&preset`). `?ver=` abre la ficha aunque el pedido
 * no sea suyo o no esté en la lista (llega desde la ficha de un cliente).
 */
export default async function PortalOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; preset?: string; ver?: string }>;
}) {
  await requirePagePermission('portal.pedidos');
  const params = await searchParams;
  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);

  const orders = await listPortalOrders({ from: dateWindow.from, to: dateWindow.to });
  const ver = params.ver && UUID.test(params.ver) ? params.ver : undefined;
  const inList = ver
    ? orders.some((o) => o.id === ver || o.sale?.id === ver || o.quote?.id === ver)
    : true;
  const outside = ver && !inList ? await getPortalOrder(ver) : null;

  return (
    <React.Suspense fallback={null}>
      <PortalOrdersView
        orders={orders}
        outsideOrder={outside?.order ?? null}
        range={{ from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset }}
        today={todayIsoEnMexico()}
      />
    </React.Suspense>
  );
}
