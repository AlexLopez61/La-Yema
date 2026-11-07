'use client';

/**
 * La factura de un pedido en su ficha (Pedidos, Cuentas por cobrar y
 * Facturas): por facturar con los datos fiscales del cliente listos para
 * copiar y lo que conviene poner en la factura, o la factura registrada con
 * su PDF y su XML. Si el pedido cambió o se canceló después de facturarlo, lo
 * dice y qué hacer.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { FileCode2, FileText, ReceiptText } from 'lucide-react';

import { CopyValue, TaxSummary } from '@/components/invoices/TaxSummary';
import { PanelSubCard } from '@/components/shared/DetailPanel';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { suggestedInvoiceTerms } from '@/lib/invoices/model';
import { paymentFormLabel } from '@/lib/invoices/sat';
import type { SaleRow } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

export type SaleInvoiceState = 'por_facturar' | 'facturada' | 'por_corregir' | 'sin_factura';

export function saleInvoiceState(
  sale: Pick<SaleRow, 'status' | 'requiresInvoice' | 'invoice' | 'total'>,
): SaleInvoiceState {
  if (sale.invoice) {
    const changed =
      sale.invoice.amount !== null && Math.abs(sale.invoice.amount - sale.total) > 0.005;
    return sale.status === 'cancelada' || changed ? 'por_corregir' : 'facturada';
  }
  return sale.requiresInvoice && sale.status === 'activa' ? 'por_facturar' : 'sin_factura';
}

export const SALE_INVOICE_LABEL: Record<SaleInvoiceState, string> = {
  por_facturar: 'Por facturar',
  facturada: 'Facturada',
  por_corregir: 'Por corregir',
  sin_factura: 'No la pidió',
};

const DOT: Record<SaleInvoiceState, [string, string]> = {
  por_facturar: ['bg-info-dot', 'text-foreground'],
  facturada: ['bg-success-dot', 'text-success'],
  por_corregir: ['bg-destructive-dot', 'text-destructive'],
  sin_factura: ['bg-muted-foreground', 'text-muted-foreground'],
};

export function SaleInvoiceStatus({
  state,
  className,
}: {
  state: SaleInvoiceState;
  className?: string;
}) {
  const [dot, text] = DOT[state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', text, className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
      {SALE_INVOICE_LABEL[state]}
    </span>
  );
}

export function SaleInvoiceCard({
  sale,
  canRegister,
  showRegister = true,
  canSeeInvoices,
  onRegister,
  onEditTax,
}: {
  sale: SaleRow;
  /** `facturas.registrar`. */
  canRegister: boolean;
  /** En Facturas la primaria del panel ya es «Registrar factura». */
  showRegister?: boolean;
  /** `facturas.ver`: el enlace a la factura en su módulo. */
  canSeeInvoices: boolean;
  onRegister: () => void;
  /** null = quien mira no guarda datos fiscales. */
  onEditTax: (() => void) | null;
}) {
  const state = saleInvoiceState(sale);
  if (state === 'sin_factura') return null;
  const invoice = sale.invoice;
  const terms = suggestedInvoiceTerms([sale]);

  return (
    <PanelSubCard title="Factura" action={<SaleInvoiceStatus state={state} />}>
      {invoice ? (
        <div className="space-y-3">
          <div>
            <p className="text-foreground text-sm font-semibold">
              {invoice.label}
              <span className="text-soft-foreground font-normal">
                {' '}
                · del {formatDate(invoice.issuedOn)} ·{' '}
                <span className="tabular-nums">{formatCurrency(invoice.total)}</span>
                {invoice.paymentMethod && ` · ${invoice.paymentMethod}`}
              </span>
            </p>
            <p className="text-muted-foreground flex items-center gap-1 text-xs">
              <span className="truncate tabular-nums">Folio fiscal {invoice.fiscalUuid}</span>
              <CopyValue value={invoice.fiscalUuid} label="folio fiscal" />
            </p>
          </div>
          {state === 'por_corregir' && (
            <p className="text-destructive text-xs">
              {sale.status === 'cancelada'
                ? 'El pedido se canceló después de facturarlo: cancela la factura en el SAT y regístralo en Facturas.'
                : `El pedido cambió de ${formatCurrency(invoice.amount ?? 0)} a ${formatCurrency(sale.total)} después de facturarlo: sustituye la factura (cancélala con el motivo 01 y registra la nueva).`}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {invoice.hasPdf && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/invoices/${invoice.id}/pdf`} target="_blank" rel="noreferrer">
                  <FileText className="size-3.5" strokeWidth={1.5} />
                  Ver PDF
                </a>
              </Button>
            )}
            {invoice.hasXml && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/invoices/${invoice.id}/xml`}>
                  <FileCode2 className="size-3.5" strokeWidth={1.5} />
                  Descargar XML
                </a>
              </Button>
            )}
            {canSeeInvoices && (
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/facturas?ver=${invoice.id}` as Route}>
                  <ReceiptText className="size-3.5" strokeWidth={1.5} />
                  Ver en Facturas
                </Link>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <TaxSummary tax={sale.customer.tax} onComplete={onEditTax ?? undefined} />
          <p className="text-muted-foreground text-xs">
            En la factura:{' '}
            <span className="text-soft-foreground">
              {terms.paymentMethod} · {paymentFormLabel(terms.paymentForm)}
            </span>
            {terms.paymentMethod === 'PPD'
              ? ', porque queda saldo: cada abono lleva su complemento de pago.'
              : ', porque ya está pagado.'}
          </p>
          {canRegister && showRegister && (
            <Button type="button" variant="outline" size="sm" onClick={onRegister}>
              <ReceiptText className="size-3.5" strokeWidth={1.5} />
              Registrar factura
            </Button>
          )}
        </div>
      )}
    </PanelSubCard>
  );
}
