import type { Metadata } from 'next';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { loadQuoteFormData } from '@/lib/quotes/formData';
import { newQuoteValues, quoteToFormValues } from '@/lib/quotes/formValues';
import { getQuote } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Nueva cotización' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Nueva cotización · M7 con `cotizaciones.crear`. `?desde=<id>` duplica una
 * cotización (con fecha de hoy y precios automáticos) y `?cliente=<id>` llega
 * prellenado desde la ficha del cliente.
 */
export default async function NuevaCotizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; cliente?: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.crear');
  const { desde, cliente } = await searchParams;
  const today = todayIsoEnMexico();

  const [data, source] = await Promise.all([
    loadQuoteFormData(),
    desde && UUID.test(desde) ? getQuote(desde) : null,
  ]);
  const customerIds = new Set(data.customers.map((c) => c.id));

  let initialValues = newQuoteValues(
    today,
    cliente && customerIds.has(cliente) ? cliente : undefined,
  );
  if (source) {
    initialValues = quoteToFormValues(source, {
      duplicate: true,
      today,
      availablePresentationIds: new Set(data.presentations.map((p) => p.id)),
    });
    if (!customerIds.has(initialValues.customerId)) initialValues.customerId = '';
  }

  return (
    <QuoteForm
      quote={null}
      customers={data.customers}
      presentations={data.presentations}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      initialValues={initialValues}
    />
  );
}
