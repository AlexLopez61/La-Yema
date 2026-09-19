import * as React from 'react';
import type { Metadata } from 'next';

import { QuotesView } from '@/components/quotes/QuotesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listWarehouses } from '@/lib/inventory/queries';
import { listQuotes } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Cotizaciones' };

/**
 * Cotizaciones · M2 lista + ficha en panel (`?ver=`) con `cotizaciones.ver`.
 * Alta, edición y duplicado en la página enfocada M7 (`/cotizaciones/nueva`);
 * convertir en venta en modal M8 con `cotizaciones.convertir`.
 */
export default async function CotizacionesPage() {
  const profile = await requirePagePermission('cotizaciones.ver');
  const [quotes, warehouses] = await Promise.all([
    listQuotes(),
    profile.permissions.includes('cotizaciones.convertir') ? listWarehouses() : Promise.resolve([]),
  ]);

  return (
    <React.Suspense fallback={null}>
      <QuotesView
        quotes={quotes}
        warehouses={warehouses.filter((w) => w.isActive)}
        defaultWarehouseId={profile.defaultWarehouseId}
      />
    </React.Suspense>
  );
}
