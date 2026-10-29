import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CalendarClock, CircleCheck, Download } from 'lucide-react';

import { PublicQuoteAccept } from '@/components/quotes/PublicQuoteAccept';
import { QuoteDocument } from '@/components/quotes/QuoteDocument';
import { DETAIL_CARD_CLASS } from '@/components/shared/detailCardClass';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { COMPANY } from '@/lib/company';
import { formatDate, formatDateTime, todayIsoEnMexico } from '@/lib/i18n/formatters';
import { QUOTE_STATUS_LABEL, QUOTE_STATUS_TONE } from '@/lib/quotes/model';
import { getPublicQuote } from '@/lib/quotes/queries';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cotización',
  robots: { index: false, follow: false },
  // Sin esto el navegador móvil pinta montos y folios como si fueran teléfonos.
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

/**
 * Página pública de una cotización: sin sesión, por token (`get_public_quote`).
 * Mientras está vigente, el cliente la acepta aquí («Aceptar cotización») y
 * llega a Pedidos › Por confirmar; también descarga el PDF. Ya aceptada o
 * confirmada, la página lo dice. Con una sesión del personal es la vista
 * previa: se ve igual, pero no se acepta a nombre del cliente. Un token que no
 * existe responde 404. El documento es `QuoteDocument`, el mismo que la vista
 * previa del formulario.
 */
export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const quote = /^[0-9a-f]{32,128}$/i.test(token) ? await getPublicQuote(token) : null;
  if (!quote) notFound();
  const supabase = await createClient();
  const {
    data: { user: staff },
  } = await supabase.auth.getUser();

  // «Perdida» es interna: el cliente sigue viendo si la oferta está vigente.
  const status =
    quote.status === 'perdida'
      ? quote.validUntil < todayIsoEnMexico()
        ? 'vencida'
        : 'enviada'
      : quote.status;
  const confirmed = status === 'convertida';
  // Ya dijo que sí: aunque luego pase la vigencia, su aceptación cuenta.
  const accepted = !confirmed && quote.acceptedAt !== null;
  const expired = status === 'vencida' && !accepted;
  const canAccept = !confirmed && !accepted && !expired;
  const pdfHref = `/api/quotes/${quote.id}/pdf?token=${token}&descargar=1`;

  return (
    <main className="bg-background min-h-svh px-4 py-8 sm:py-12">
      <div className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[760px] space-y-4 duration-300 ease-out motion-reduce:animate-none">
        <QuoteDocument
          quote={quote}
          headerAction={
            <Button asChild size="sm" variant={canAccept ? 'outline' : 'default'}>
              <a href={pdfHref}>
                <Download className="size-3.5" strokeWidth={1.5} />
                Descargar PDF
              </a>
            </Button>
          }
          badge={
            <Badge tone={accepted ? 'success' : QUOTE_STATUS_TONE[status]}>
              {accepted
                ? 'Aceptada'
                : status === 'borrador' || status === 'enviada'
                  ? 'Vigente'
                  : QUOTE_STATUS_LABEL[status]}
            </Badge>
          }
          notice={
            confirmed || accepted ? (
              <div className="bg-bg-base text-text-secondary flex items-start gap-2 px-5 py-2.5 text-sm sm:px-6">
                <CircleCheck className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                <div className="min-w-0 space-y-1">
                  <p>
                    {confirmed
                      ? 'Tu pedido está confirmado. Gracias por tu compra.'
                      : `Aceptaste esta cotización el ${formatDateTime(quote.acceptedAt!)}. ${COMPANY.name} te contacta para confirmar la entrega y el pago.`}
                  </p>
                  {accepted && quote.acceptedNotes && (
                    <p className="text-text-primary whitespace-pre-line">
                      Tu comentario: «{quote.acceptedNotes}»
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div
                className={cn(
                  'flex items-center gap-2 px-5 py-2.5 text-sm sm:px-6',
                  expired
                    ? 'bg-warning-subtle text-warning-text'
                    : 'bg-bg-base text-text-secondary',
                )}
              >
                <CalendarClock className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                <span>
                  {expired
                    ? `Esta cotización venció el ${formatDate(quote.validUntil)}. Pide una actualizada.`
                    : `Esta cotización vence el ${formatDate(quote.validUntil)}.`}
                </span>
              </div>
            )
          }
        >
          {canAccept &&
            (staff ? (
              <section className={cn(DETAIL_CARD_CLASS, 'space-y-1 p-5 sm:p-6')}>
                <h2 className="text-text-primary text-sm font-semibold">Así la ve el cliente</h2>
                <p className="text-text-secondary text-sm">
                  Desde aquí la acepta con «Aceptar cotización» y llega a Pedidos › Por confirmar.
                  Si te dijo que sí por teléfono, conviértela en pedido desde Cotizaciones.
                </p>
              </section>
            ) : (
              <PublicQuoteAccept
                token={token}
                folio={quote.folio}
                total={quote.total}
                companyName={COMPANY.name}
              />
            ))}
        </QuoteDocument>
      </div>
    </main>
  );
}
