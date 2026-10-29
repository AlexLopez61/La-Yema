/**
 * El documento de una cotización como lo ve el cliente: la empresa arriba, la
 * tarjeta con folio, aviso de vigencia, datos, renglones y totales, y después
 * la entrega y las observaciones. Lo comparten la página pública (`/c/<token>`)
 * y la vista previa del formulario (`QuotePreviewSheet`), así que la vista
 * previa es lo mismo que recibe el cliente. Sin estado ni `'use client'`: se
 * monta desde el servidor y desde el cliente.
 *
 * Lo que cambia según quién lo ve entra por ranuras: `badge` (estado),
 * `notice` (la franja bajo el folio: vence, venció, aceptada), `headerAction`
 * (Descargar PDF) y `children`, que va entre el documento y la entrega (la
 * tarjeta para aceptarla).
 */

import type * as React from 'react';
import { Egg, ExternalLink } from 'lucide-react';

import { DETAIL_CARD_CLASS } from '@/components/shared/detailCardClass';
import { COMPANY, companyContactLines } from '@/lib/company';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import { SALE_PAYMENT_METHOD_LABEL, type PrintableQuote } from '@/lib/quotes/model';
import { cn } from '@/lib/utils';

/** Lo que pinta el documento. `folio` null: todavía no se crea (vista previa). */
export type QuoteDocumentData = Omit<
  PrintableQuote,
  'id' | 'folio' | 'status' | 'acceptedAt' | 'acceptedNotes'
> & { folio: string | null };

export function QuoteDocument({
  quote,
  badge,
  notice,
  headerAction,
  children,
}: {
  quote: QuoteDocumentData;
  badge: React.ReactNode;
  notice: React.ReactNode;
  headerAction?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const hasLineDiscounts = quote.lines.some((l) => l.lineDiscountPct > 0);

  return (
    <>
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
        {headerAction}
      </header>

      <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden')}>
        <div className="border-border-subtle flex flex-wrap items-start justify-between gap-3 border-b p-5 sm:p-6">
          <div>
            <p className="text-text-tertiary text-xs">Cotización</p>
            <h1
              className={cn(
                'text-xl font-semibold tabular-nums',
                quote.folio ? 'text-text-primary' : 'text-text-tertiary',
              )}
            >
              {quote.folio ?? 'Folio al crearla'}
            </h1>
            <p className="text-text-secondary mt-1 text-sm">
              Para <span className="text-text-primary font-semibold">{quote.customer.name}</span>
              {quote.customer.contactName && ` · ${quote.customer.contactName}`}
            </p>
          </div>
          {badge}
        </div>

        {notice}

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
                  <span className="text-text-primary block truncate text-sm font-semibold">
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
                <span className="text-text-primary text-right text-sm font-semibold tabular-nums">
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

      {children}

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
        Documento generado por {COMPANY.name}. Los precios aplican hasta la fecha de vigencia.
      </p>
    </>
  );
}
