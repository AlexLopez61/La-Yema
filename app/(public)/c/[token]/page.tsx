import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CalendarClock, Download, Egg, ExternalLink } from 'lucide-react';

import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { COMPANY, companyContactLines } from '@/lib/company';
import { formatCurrency, formatDate, formatNumber, todayIsoEnMexico } from '@/lib/i18n/formatters';
import {
  QUOTE_STATUS_LABEL,
  QUOTE_STATUS_TONE,
  SALE_PAYMENT_METHOD_LABEL,
} from '@/lib/quotes/model';
import { getPublicQuote } from '@/lib/quotes/queries';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cotización',
  robots: { index: false, follow: false },
  // Sin esto el navegador móvil pinta montos y folios como si fueran teléfonos.
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

/**
 * Página pública de una cotización: sin sesión, solo lectura, por token
 * (`get_public_quote`). La única acción es «Descargar PDF». Un token que no
 * existe responde 404.
 */
export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const quote = /^[0-9a-f]{32,128}$/i.test(token) ? await getPublicQuote(token) : null;
  if (!quote) notFound();

  // «Perdida» es interna: el cliente sigue viendo si la oferta está vigente.
  const status =
    quote.status === 'perdida'
      ? quote.validUntil < todayIsoEnMexico()
        ? 'vencida'
        : 'enviada'
      : quote.status;
  const expired = status === 'vencida';
  const hasLineDiscounts = quote.lines.some((l) => l.lineDiscountPct > 0);
  const pdfHref = `/api/quotes/${quote.id}/pdf?token=${token}&descargar=1`;

  return (
    <main className="bg-background min-h-svh px-4 py-8 sm:py-12">
      <div className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[760px] space-y-4 duration-300 ease-out motion-reduce:animate-none">
        <header className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2.5">
            <span className="bg-bg-elevated text-text-primary grid size-9 place-items-center rounded-full">
              <Egg className="size-4.5" strokeWidth={1.5} aria-hidden />
            </span>
            <div>
              <p className="text-text-primary text-base font-semibold tracking-tight">
                {COMPANY.name}
              </p>
              {companyContactLines().length > 0 && (
                <p className="text-text-tertiary text-xs">{companyContactLines().join(' · ')}</p>
              )}
            </div>
          </div>
          <Button asChild size="sm">
            <a href={pdfHref}>
              <Download className="size-3.5" strokeWidth={1.5} />
              Descargar PDF
            </a>
          </Button>
        </header>

        <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden')}>
          <div className="border-border-subtle flex flex-wrap items-start justify-between gap-3 border-b p-5 sm:p-6">
            <div>
              <p className="text-text-tertiary text-xs">Cotización</p>
              <h1 className="text-text-primary font-mono text-xl font-semibold tabular-nums">
                {quote.folio}
              </h1>
              <p className="text-text-secondary mt-1 text-sm">
                Para <span className="text-text-primary font-medium">{quote.customer.name}</span>
                {quote.customer.businessName && ` · ${quote.customer.businessName}`}
              </p>
            </div>
            <Badge tone={QUOTE_STATUS_TONE[status]}>
              {status === 'borrador' || status === 'enviada'
                ? 'Vigente'
                : QUOTE_STATUS_LABEL[status]}
            </Badge>
          </div>

          <div
            className={cn(
              'flex items-center gap-2 px-5 py-2.5 text-sm sm:px-6',
              expired ? 'bg-warning-subtle text-warning-text' : 'bg-bg-base text-text-secondary',
            )}
          >
            <CalendarClock className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
            <span>
              {expired
                ? `Esta cotización venció el ${formatDate(quote.validUntil)}. Pide una actualizada.`
                : `Esta cotización vence el ${formatDate(quote.validUntil)}.`}
            </span>
          </div>

          <dl className="border-border-subtle grid grid-cols-2 gap-x-4 gap-y-3 border-t p-5 sm:grid-cols-3 sm:p-6">
            <div>
              <dt className="text-text-tertiary text-xs">Fecha</dt>
              <dd className="text-text-primary text-sm tabular-nums">{formatDate(quote.date)}</dd>
            </div>
            <div>
              <dt className="text-text-tertiary text-xs">Forma de pago propuesta</dt>
              <dd className="text-text-primary text-sm">
                {quote.proposedPayment
                  ? SALE_PAYMENT_METHOD_LABEL[quote.proposedPayment]
                  : 'Por definir'}
              </dd>
            </div>
            {quote.seller && (
              <div>
                <dt className="text-text-tertiary text-xs">Le atiende</dt>
                <dd className="text-text-primary text-sm">{quote.seller}</dd>
              </div>
            )}
          </dl>

          <div className="border-border-subtle border-t">
            <div className="text-text-tertiary border-border-subtle hidden grid-cols-[minmax(0,1fr)_72px_104px_104px] gap-x-4 border-b px-5 py-2 text-xs sm:grid sm:px-6">
              <span>Producto</span>
              <span className="text-right">Cantidad</span>
              <span className="text-right">Precio unitario</span>
              <span className="text-right">Importe</span>
            </div>
            <ul className="divide-border-subtle divide-y">
              {quote.lines.map((line, index) => (
                <li
                  key={index}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_72px_104px_104px] sm:px-6"
                >
                  <span className="min-w-0">
                    <span className="text-text-primary block truncate text-sm font-medium">
                      {line.product} · {line.presentation}
                    </span>
                    <span className="text-text-tertiary block text-xs tabular-nums sm:hidden">
                      {formatNumber(line.qty)} × {formatCurrency(line.unitPrice)}
                    </span>
                    {hasLineDiscounts && line.lineDiscountPct > 0 && (
                      <span className="text-text-tertiary block text-xs tabular-nums">
                        Descuento de {formatNumber(line.lineDiscountPct)} %
                      </span>
                    )}
                  </span>
                  <span className="text-text-secondary hidden text-right text-sm tabular-nums sm:block">
                    {formatNumber(line.qty)}
                  </span>
                  <span className="text-text-secondary hidden text-right text-sm tabular-nums sm:block">
                    {formatCurrency(line.unitPrice)}
                  </span>
                  <span className="text-text-primary text-right text-sm font-medium tabular-nums">
                    {formatCurrency(line.subtotal)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <dl className="border-border-subtle ml-auto w-full space-y-1.5 border-t p-5 sm:max-w-xs sm:border-t-0 sm:p-6">
            <div className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-text-secondary">Subtotal</dt>
              <dd className="text-text-primary tabular-nums">{formatCurrency(quote.subtotal)}</dd>
            </div>
            {quote.globalDiscount > 0 && (
              <div className="flex items-center justify-between gap-4 text-sm">
                <dt className="text-text-secondary">Descuento</dt>
                <dd className="text-text-primary tabular-nums">
                  −{formatCurrency(quote.globalDiscount)}
                </dd>
              </div>
            )}
            <div className="border-border-subtle flex items-end justify-between gap-4 border-t pt-2.5">
              <dt className="text-text-secondary text-sm">Total</dt>
              <dd className="text-text-primary text-2xl font-semibold tracking-tight tabular-nums">
                {formatCurrency(quote.total)}
              </dd>
            </div>
          </dl>
        </section>

        {(quote.address || quote.deliveryReferences || quote.location) && (
          <section className={cn(DETAIL_CARD_CLASS, 'space-y-3 p-5 sm:p-6')}>
            <h2 className="text-text-primary text-sm font-semibold">Entrega</h2>
            <dl className="space-y-2.5 text-sm">
              {quote.address && (
                <div>
                  <dt className="text-text-tertiary text-xs">Dirección</dt>
                  <dd className="text-text-primary">{quote.address}</dd>
                </div>
              )}
              {quote.deliveryReferences && (
                <div>
                  <dt className="text-text-tertiary text-xs">Referencias</dt>
                  <dd className="text-text-primary whitespace-pre-line">
                    {quote.deliveryReferences}
                  </dd>
                </div>
              )}
              {quote.location && (
                <div>
                  <dt className="text-text-tertiary text-xs">Ubicación</dt>
                  <dd>
                    <a
                      href={quote.location}
                      target="_blank"
                      rel="noreferrer"
                      className="text-text-primary inline-flex items-center gap-1 underline-offset-2 hover:underline"
                    >
                      Abrir en el mapa
                      <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {quote.notes && (
          <section className={cn(DETAIL_CARD_CLASS, 'space-y-2 p-5 sm:p-6')}>
            <h2 className="text-text-primary text-sm font-semibold">Observaciones</h2>
            <p className="text-text-secondary text-sm whitespace-pre-line">{quote.notes}</p>
          </section>
        )}

        <p className="text-text-tertiary px-1 text-center text-xs">
          Documento de solo lectura generado por {COMPANY.name}. Los precios aplican hasta la fecha
          de vigencia.
        </p>
      </div>
    </main>
  );
}
