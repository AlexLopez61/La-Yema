import type { Metadata } from 'next';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadNewNote } from '@/lib/quotes/formData';

export const metadata: Metadata = { title: 'Nueva nota' };

/**
 * Nueva nota desde Ventas · M7 con `ventas.crear` o `cotizaciones.crear`. Es
 * la misma nota de `/cotizaciones/nueva`: se guarda como cotización o se
 * confirma como venta al elegir cómo paga. Solo cambia a dónde regresa.
 */
export default async function NuevaVentaPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; cliente?: string }>;
}) {
  const profile = await requirePagePermission('ventas.crear', 'cotizaciones.crear');
  const note = await loadNewNote(profile, await searchParams);

  return (
    <QuoteForm
      quote={null}
      back={profile.permissions.includes('ventas.ver') ? '/ventas' : '/'}
      {...note}
    />
  );
}
