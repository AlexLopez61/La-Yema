import type { Metadata } from 'next';
import type { Route } from 'next';
import { notFound, redirect } from 'next/navigation';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { retiredPresentationOptions } from '@/lib/pricing/queries';
import { loadNoteOptions, loadQuoteFormData } from '@/lib/quotes/formData';
import { quoteToDeliveryInitial, quoteToFormValues } from '@/lib/quotes/formValues';
import { getQuote } from '@/lib/quotes/queries';

export const metadata: Metadata = { title: 'Editar cotización' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Editar cotización · M7 con `cotizaciones.editar`, en modo cotización: se
 * guardan los cambios y el cliente los ve en el mismo link. Una vencida se
 * renueva: abre con la fecha de hoy y vigencia nueva, los precios automáticos
 * se vuelven a resolver y al guardar se abre «Enviar». Una cotización
 * confirmada ya no se edita: regresa a su ficha.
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
  const renewing = quote.status === 'vencida';
  const [data, noteOptions] = await Promise.all([
    loadQuoteFormData(quote.customer.id),
    loadNoteOptions(profile, true),
  ]);
  // Lo que la cotización ya lleva y salió del catálogo se queda en su renglón.
  const presentations = [
    ...data.presentations,
    ...(await retiredPresentationOptions(
      quote.lines.map((l) => l.presentation.id),
      data.presentations,
    )),
  ];

  return (
    <QuoteForm
      mode="cotizacion"
      renewing={renewing}
      quote={{ id: quote.id, folio: quote.folio }}
      customers={data.customers}
      presentations={presentations}
      zones={data.zones}
      customerTypes={data.customerTypes}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      initialValues={quoteToFormValues(quote, {
        duplicate: false,
        renew: renewing,
        today,
        availablePresentationIds: new Set(presentations.map((p) => p.id)),
      })}
      initialDelivery={quoteToDeliveryInitial(quote, today)}
      back={`/cotizaciones?ver=${quote.id}` as Route}
      noteOptions={noteOptions}
      sellerName={quote.user?.fullName ?? profile.fullName}
    />
  );
}
