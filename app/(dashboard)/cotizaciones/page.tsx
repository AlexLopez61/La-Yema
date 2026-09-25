import * as React from 'react';
import type { Metadata } from 'next';

import { QuotesView } from '@/components/quotes/QuotesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listWarehouses } from '@/lib/inventory/queries';
import { listActiveZones, loadNoteSaleData } from '@/lib/quotes/formData';
import { getQuote, listQuotes } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Cotizaciones' };

/**
 * Cotizaciones · M2 lista + ficha en panel (`?ver=`) con `cotizaciones.ver`.
 * La nota (alta, edición y duplicado) vive en la página enfocada M7
 * (`/cotizaciones/nueva`); confirmar una cotización como venta, en modal M8
 * con `ventas.crear`.
 */
export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.ver');
  const canSell = profile.permissions.includes('ventas.crear');
  const [quotes, warehouses, sale, zones] = await Promise.all([
    listQuotes(),
    canSell ? listWarehouses() : Promise.resolve([]),
    canSell ? loadNoteSaleData({ canSeeStock: false }) : Promise.resolve({ credit: {} }),
    canSell ? listActiveZones() : Promise.resolve([]),
  ]);
  const { ver } = await searchParams;
  const validId =
    typeof ver === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ver);
  const outsideQuote =
    validId && !quotes.some((quote) => quote.id === ver) ? await getQuote(ver) : null;

  return (
    <React.Suspense fallback={null}>
      <QuotesView
        quotes={quotes}
        outsideQuote={outsideQuote}
        warehouses={warehouses.filter((w) => w.isActive)}
        defaultWarehouseId={profile.defaultWarehouseId}
        credit={sale.credit}
        zones={zones}
      />
    </React.Suspense>
  );
}
