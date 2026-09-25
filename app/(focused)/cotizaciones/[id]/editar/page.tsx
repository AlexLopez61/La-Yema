import type { Metadata } from 'next';
import type { Route } from 'next';
import { notFound, redirect } from 'next/navigation';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { loadNoteOptions, loadQuoteFormData } from '@/lib/quotes/formData';
import { quoteToDeliveryInitial, quoteToFormValues } from '@/lib/quotes/formValues';
import { getQuote } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Editar cotización' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Editar cotización · M7 con `cotizaciones.editar`. Es la misma nota: se
 * guardan los cambios o, con `ventas.crear`, se confirma como venta con los
 * precios de hoy (así se renueva una vencida). Una cotización confirmada ya no
 * se edita: regresa a su ficha.
 */
export default async function EditarCotizacionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.editar');
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const quote = await getQuote(id);
  if (!quote) notFound();
  if (quote.status === 'convertida') redirect(`/cotizaciones?ver=${quote.id}`);

  const today = todayIsoEnMexico();
  const [data, noteOptions] = await Promise.all([
    loadQuoteFormData(quote.customer.id),
    loadNoteOptions(profile, true),
  ]);

  return (
    <QuoteForm
      quote={{ id: quote.id, folio: quote.folio }}
      customers={data.customers}
      presentations={data.presentations}
      zones={data.zones}
      customerTypes={data.customerTypes}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      initialValues={quoteToFormValues(quote, {
        duplicate: false,
        today,
        availablePresentationIds: new Set(data.presentations.map((p) => p.id)),
      })}
      initialDelivery={quoteToDeliveryInitial(quote, today)}
      back={`/cotizaciones?ver=${quote.id}` as Route}
      noteOptions={noteOptions}
    />
  );
}
