'use client';

/**
 * M3 · Ficha de cotización en panel: hero con cliente, folio y estado; tile
 * del total; líneas con la fuente del precio y sus descuentos; entrega,
 * observaciones y link público. Primaria «Compartir | ⌄» con Ver PDF, Convertir
 * en venta (`cotizaciones.convertir`, solo si está vigente y sin convertir),
 * Editar (`cotizaciones.editar`, mientras no esté convertida) y Duplicar
 * (`cotizaciones.crear`). Una cotización convertida enlaza a su venta.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { Copy, ExternalLink, FileDown, FileText, Pencil, Receipt, Share2 } from 'lucide-react';

import { IconCircle } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { PRICE_SOURCE_LABEL } from '@/lib/finance/pricing';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import {
  QUOTE_STATUS_LABEL,
  QUOTE_STATUS_TONE,
  SALE_PAYMENT_METHOD_LABEL,
  type QuoteRow,
} from '@/lib/quotes/model';

export function QuoteDetailPanel({
  quote,
  canEdit,
  canCreate,
  canConvert,
  canSeeSales,
  onClose,
  onShare,
  onCopyLink,
  onConvert,
}: {
  quote: QuoteRow;
  canEdit: boolean;
  canCreate: boolean;
  canConvert: boolean;
  canSeeSales: boolean;
  onClose: () => void;
  onShare: () => void;
  onCopyLink: () => void;
  onConvert: () => void;
}) {
  const headingId = React.useId();
  const editable = canEdit && quote.status !== 'convertida';
  const convertible = canConvert && (quote.status === 'borrador' || quote.status === 'enviada');
  const pdfHref = `/api/quotes/${quote.id}/pdf`;

  const menu: React.ReactNode[] = [
    <DropdownMenuItem key="pdf" asChild>
      <a href={pdfHref} target="_blank" rel="noreferrer">
        <FileText />
        Ver PDF
      </a>
    </DropdownMenuItem>,
    <DropdownMenuItem key="download" asChild>
      <a href={`${pdfHref}?descargar=1`}>
        <FileDown />
        Descargar PDF
      </a>
    </DropdownMenuItem>,
    <DropdownMenuItem key="public" asChild>
      <a href={`/c/${quote.publicToken}`} target="_blank" rel="noreferrer">
        <ExternalLink />
        Ver página pública
      </a>
    </DropdownMenuItem>,
  ];
  if (convertible) {
    menu.unshift(
      <DropdownMenuItem key="convert" onSelect={onConvert}>
        <Receipt />
        Confirmar venta
      </DropdownMenuItem>,
    );
  }
  if (quote.saleId && canSeeSales) {
    menu.unshift(
      <DropdownMenuItem key="sale" asChild>
        <Link href={`/ventas?ver=${quote.saleId}` as Route}>
          <Receipt />
          Ver la venta
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (editable || canCreate) menu.push(<DropdownMenuSeparator key="sep" />);
  if (editable) {
    menu.push(
      <DropdownMenuItem key="edit" asChild>
        <Link href={`/cotizaciones/${quote.id}/editar` as Route}>
          <Pencil />
          Editar
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (canCreate) {
    menu.push(
      <DropdownMenuItem key="duplicate" asChild>
        <Link href={`/cotizaciones/nueva?desde=${quote.id}` as Route}>
          <Copy />
          Duplicar
        </Link>
      </DropdownMenuItem>,
    );
  }

  const hasDelivery = Boolean(quote.address || quote.deliveryReferences || quote.location);

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={
        <SplitActionButton
          primary={
            <button type="button" className={SPLIT_ACTION_CLASS} onClick={onShare}>
              <Share2 className="size-3.5" strokeWidth={1.5} />
              Compartir
            </button>
          }
          menu={menu}
        />
      }
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={<IconCircle icon={FileText} tone={QUOTE_STATUS_TONE[quote.status]} />}
          title={quote.customer.name}
          subtitle={
            <>
              <span className="font-mono">{quote.folio}</span>
              {quote.customer.businessName && ` · ${quote.customer.businessName}`}
            </>
          }
          badges={
            <Badge tone={QUOTE_STATUS_TONE[quote.status]}>{QUOTE_STATUS_LABEL[quote.status]}</Badge>
          }
        />
        <div className="space-y-4 p-4">
          {quote.saleId ? (
            <div className="bg-bg-overlay space-y-2 rounded-xl p-3">
              <p className="text-sm font-medium">Esta cotización ya tiene una venta registrada</p>
              {canSeeSales && (
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/ventas?ver=${quote.saleId}` as Route}>
                    <Receipt className="size-3.5" />
                    Ver venta generada
                  </Link>
                </Button>
              )}
            </div>
          ) : convertible ? (
            <div className="bg-bg-overlay space-y-2 rounded-xl p-3">
              <p className="text-text-secondary text-sm">
                Si el cliente ya confirmó, continúa con esta misma nota.
              </p>
              <Button size="sm" onClick={onConvert}>
                <Receipt className="size-3.5" />
                Confirmar venta
              </Button>
            </div>
          ) : null}
          <PanelTile
            label="Total"
            value={formatCurrency(quote.total)}
            sub={
              quote.globalDiscount > 0
                ? `Subtotal ${formatCurrency(quote.subtotal)} − descuento ${formatCurrency(quote.globalDiscount)}`
                : `${quote.lines.length} ${quote.lines.length === 1 ? 'línea' : 'líneas'}`
            }
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Fecha">
              <span className="tabular-nums">{formatDate(quote.date)}</span>
            </PanelField>
            <PanelField label={quote.status === 'vencida' ? 'Venció el' : 'Válida hasta'}>
              <span
                className={
                  quote.status === 'vencida' ? 'text-warning-text tabular-nums' : 'tabular-nums'
                }
              >
                {formatDate(quote.validUntil)}
              </span>
            </PanelField>
            <PanelField label="Pago propuesto">
              {quote.proposedPayment ? (
                SALE_PAYMENT_METHOD_LABEL[quote.proposedPayment]
              ) : (
                <span className="text-text-tertiary">Por definir</span>
              )}
            </PanelField>
            <PanelField label="Teléfono">
              {quote.customer.phone ? (
                <a href={`tel:${quote.customer.phone}`} className="tabular-nums hover:underline">
                  {quote.customer.phone}
                </a>
              ) : (
                <span className="text-text-tertiary">—</span>
              )}
            </PanelField>
          </dl>
        </div>
        <PanelFoot>
          <span>Cotizó</span>
          {quote.user && <Avatar name={quote.user.fullName} size={20} />}
          <span className="text-text-secondary">{quote.user?.fullName ?? 'Sistema'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatDateTime(quote.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      <PanelSubCard title="Líneas">
        <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
          {quote.lines.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="text-text-primary block truncate text-sm font-medium">
                  {l.product.name} · {l.presentation.name}
                </span>
                <span className="text-text-tertiary block text-xs tabular-nums">
                  {formatNumber(l.qty)} × {formatCurrency(l.unitPrice)} ·{' '}
                  {PRICE_SOURCE_LABEL[l.priceSource].toLowerCase()}
                  {l.lineDiscountPct > 0 && ` · −${formatNumber(l.lineDiscountPct)} %`}
                </span>
              </span>
              <span className="text-text-primary shrink-0 text-sm font-medium tabular-nums">
                {formatCurrency(l.subtotal)}
              </span>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="text-text-secondary">Subtotal</span>
            <span className="text-text-primary tabular-nums">{formatCurrency(quote.subtotal)}</span>
          </li>
          {quote.globalDiscount > 0 && (
            <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="text-text-secondary">Descuento global</span>
              <span className="text-text-primary tabular-nums">
                −{formatCurrency(quote.globalDiscount)}
              </span>
            </li>
          )}
          <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="text-text-primary font-medium">Total</span>
            <span className="text-text-primary font-semibold tabular-nums">
              {formatCurrency(quote.total)}
            </span>
          </li>
        </ul>
      </PanelSubCard>

      {hasDelivery && (
        <PanelSubCard title="Entrega">
          <dl className="space-y-2.5">
            {quote.address && <PanelField label="Dirección">{quote.address}</PanelField>}
            {quote.deliveryReferences && (
              <PanelField label="Referencias">
                <span className="whitespace-pre-line">{quote.deliveryReferences}</span>
              </PanelField>
            )}
            {quote.location && (
              <PanelField label="Ubicación">
                <a
                  href={quote.location}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  Abrir en el mapa
                  <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden />
                </a>
              </PanelField>
            )}
          </dl>
        </PanelSubCard>
      )}

      <PanelSubCard
        title="Link público"
        action={
          <button
            type="button"
            onClick={onCopyLink}
            className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors outline-none"
          >
            Copiar
            <Copy className="size-3.5" strokeWidth={1.5} />
          </button>
        }
      >
        <p className="text-text-secondary text-sm">
          Quien tenga el link ve la cotización sin iniciar sesión, en solo lectura, y puede
          descargar el PDF.
        </p>
      </PanelSubCard>

      {quote.notes && (
        <PanelSubCard title="Observaciones">
          <p className="text-text-secondary text-sm whitespace-pre-line">{quote.notes}</p>
        </PanelSubCard>
      )}
    </DetailPanelFrame>
  );
}
