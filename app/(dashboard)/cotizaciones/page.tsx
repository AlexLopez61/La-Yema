import * as React from 'react';
import type { Metadata } from 'next';

import { QuotesView } from '@/components/quotes/QuotesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listWarehouses } from '@/lib/inventory/queries';
import { getQuote, listQuotes } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Cotizaciones' };

/**
 * Cotizaciones · M2 lista + ficha en panel (`?ver=`) con `cotizaciones.ver`.
 * Alta, edición y duplicado en la página enfocada M7 (`/cotizaciones/nueva`);
 * convertir en venta en modal M8 con `cotizaciones.convertir`.
 */
export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.ver');
  const [quotes, warehouses] = await Promise.all([
    listQuotes(),
    profile.permissions.includes('cotizaciones.convertir') ? listWarehouses() : Promise.resolve([]),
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
      />
    </React.Suspense>
  );
}
