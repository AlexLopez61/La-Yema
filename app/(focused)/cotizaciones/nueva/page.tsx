import type { Metadata } from 'next';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadNewNote } from '@/lib/quotes/formData';

export const metadata: Metadata = { title: 'Nueva cotización' };

/**
 * Nueva cotización · M7 con `cotizaciones.crear`. La misma captura de la nota
 * sin la tarjeta Pago: se guarda, se manda y se vuelve pedido cuando el
 * cliente la acepta. `?desde=<id>` duplica una cotización (con fecha de hoy y
 * precios automáticos) y `?cliente=<id>` llega prellenado desde la ficha del
 * cliente.
 */
export default async function NuevaCotizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; cliente?: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.crear');
  const note = await loadNewNote(profile, await searchParams);

  return <QuoteForm mode="cotizacion" quote={null} back={'/cotizaciones'} {...note} />;
}
