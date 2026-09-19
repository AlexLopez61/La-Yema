import * as React from 'react';
import type { Metadata } from 'next';

import { QuotesView } from '@/components/quotes/QuotesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listQuotes } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Cotizaciones' };

/**
 * Cotizaciones · M2 lista + ficha en panel (`?ver=`) con `cotizaciones.ver`.
 * Alta, edición y duplicado en la página enfocada M7 (`/cotizaciones/nueva`).
 */
export default async function CotizacionesPage() {
  await requirePagePermission('cotizaciones.ver');
  const quotes = await listQuotes();

  return (
    <React.Suspense fallback={null}>
      <QuotesView quotes={quotes} />
    </React.Suspense>
  );
}
