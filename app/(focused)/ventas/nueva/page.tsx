import type { Metadata, Route } from 'next';
import { redirect } from 'next/navigation';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadNewNote } from '@/lib/quotes/formData';

export const metadata: Metadata = { title: 'Nueva nota' };

/**
 * Nueva nota · M7 con `ventas.crear`: la venta directa, que se confirma al
 * elegir cómo paga. Si el cliente todavía no decide, «Guardar como
 * cotización» la guarda sin vender. Quien solo cotiza llega a Nueva
 * cotización con lo mismo que traía (`?cliente`, `?desde`).
 */
export default async function NuevaVentaPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; cliente?: string }>;
}) {
  const profile = await requirePagePermission('ventas.crear', 'cotizaciones.crear');
  const params = await searchParams;
  if (!profile.permissions.includes('ventas.crear')) {
    const next = new URLSearchParams();
    if (params.cliente) next.set('cliente', params.cliente);
    if (params.desde) next.set('desde', params.desde);
    const qs = next.toString();
    redirect(`/cotizaciones/nueva${qs ? `?${qs}` : ''}` as Route);
  }
  const note = await loadNewNote(profile, params);

  return <QuoteForm mode="venta" quote={null} back={'/pedidos'} {...note} />;
}
