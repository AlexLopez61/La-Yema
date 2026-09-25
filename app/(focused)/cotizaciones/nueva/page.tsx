import type { Metadata } from 'next';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadNewNote } from '@/lib/quotes/formData';

export const metadata: Metadata = { title: 'Nueva nota' };

/**
 * Nueva nota desde Cotizaciones · M7 con `cotizaciones.crear` o
 * `ventas.crear`. Es la misma nota de `/ventas/nueva`. `?desde=<id>` duplica
 * una cotización (con fecha de hoy y precios automáticos) y `?cliente=<id>`
 * llega prellenado desde la ficha del cliente.
 */
export default async function NuevaCotizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; cliente?: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.crear', 'ventas.crear');
  const note = await loadNewNote(profile, await searchParams);

  return (
    <QuoteForm
      quote={null}
      back={profile.permissions.includes('cotizaciones.ver') ? '/cotizaciones' : '/'}
      {...note}
    />
  );
}
