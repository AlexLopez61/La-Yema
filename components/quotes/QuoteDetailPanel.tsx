'use client';

/**
 * M3 · Ficha de cotización en panel: hero con cliente, folio y estado; tile
 * del total; líneas con la fuente del precio y sus descuentos; entrega,
 * observaciones y link público. La primaria sigue a la cotización:
 *
 *   · sin enviar: «Enviar» (WhatsApp, link o PDF: `SendQuoteModal`);
 *   · enviada: «Convertir en pedido» con `ventas.crear` (si no, «Enviar de nuevo»);
 *   · aceptada por el cliente o pedido de vendedor: «Confirmar pedido»;
 *   · vencida: «Renovar» (la nota con fecha y precios de hoy);
 *   · perdida: «Reabrir»; confirmada: «Ver pedido».
 *
 * El menú lleva lo demás: enviar, convertir, PDF, página pública, Editar
 * (`cotizaciones.editar`, mientras no esté confirmada), Duplicar
 * (`cotizaciones.crear`) y Marcar como perdida.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Pencil,
  Receipt,
  RotateCcw,
  RotateCw,
  Send,
  ThumbsDown,
} from 'lucide-react';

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
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { PRICE_SOURCE_LABEL } from '@/lib/finance/pricing';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import {
  acceptedInTime,
  LOST_REASON_LABEL,
  QUOTE_STATUS_LABEL,
  QUOTE_STATUS_TONE,
  SALE_PAYMENT_METHOD_LABEL,
  type QuoteRow,
} from '@/lib/quotes/model';
import { DELIVERY_KIND_LABEL } from '@/lib/sales/model';

type Primary = 'send' | 'convert' | 'renew' | 'reopen' | 'order' | 'pdf';

export function QuoteDetailPanel({
  quote,
  canEdit,
  canCreate,
  canSell,
  canSeeSales,
  onClose,
  onSend,
  onCopyLink,
  onConvert,
  onMarkLost,
  onReopen,
  autoConvert = false,
  onAutoConvert,
  lead,
  tail,
}: {
  quote: QuoteRow;
  canEdit: boolean;
  canCreate: boolean;
  /** Convertirla en pedido (`ventas.crear` y alguna bodega activa). */
  canSell: boolean;
  canSeeSales: boolean;
  onClose: () => void;
  /** Abre «Enviar cotización» (WhatsApp, link o PDF). */
  onSend: () => void;
  onCopyLink: () => void;
  onConvert: () => void;
  /** El cliente no la aceptó (`cotizaciones.editar`). */
  onMarkLost?: () => void;
  /** Regresa una perdida a borrador (`cotizaciones.editar`). */
  onReopen?: () => void;
  /**
   * Abre «Convertir en pedido» al cargar, si se puede (`?convertir=1`: el
   * Vendedor admin llega así desde la ficha de su portal).
   */
  autoConvert?: boolean;
  /** Ya se intentó: la vista quita `?convertir=` de la URL. */
  onAutoConvert?: () => void;
  /** Debajo del encabezado (el avance del pedido). */
  lead?: React.ReactNode;
  /** Al final (el historial del pedido). */
  tail?: React.ReactNode;
}) {
  const headingId = React.useId();
  const lost = quote.status === 'perdida';
  const converted = quote.status === 'convertida' || quote.saleId !== null;
  // Aceptada a tiempo: aunque ya pasó la vigencia, se confirma con sus precios.
  const inTime = acceptedInTime(quote);
  const expired = quote.status === 'vencida' && !inTime;
  /** Vigente (o aceptada a tiempo) y sin venta: se puede mandar o convertir. */
  const open =
    !converted &&
    (quote.status === 'borrador' ||
      quote.status === 'enviada' ||
      (quote.status === 'vencida' && inTime));
  /** El cliente ya dijo que sí (desde su link o con un vendedor): falta confirmarla. */
  const accepted = open && quote.orderedAt !== null;
  const editable = canEdit && !converted && !lost;
  const losable = Boolean(onMarkLost) && canEdit && (open || expired);
  const reopenable = Boolean(onReopen) && canEdit && lost;
  const convertible = canSell && open;
  const autoConverted = React.useRef(false);
  React.useEffect(() => {
    if (!autoConvert || autoConverted.current) return;
    autoConverted.current = true;
    if (convertible) onConvert();
    onAutoConvert?.();
  }, [autoConvert, convertible, onConvert, onAutoConvert]);
  const renewable = editable && expired;
  const pdfHref = `/api/quotes/${quote.id}/pdf`;
  const editHref = `/cotizaciones/${quote.id}/editar` as Route;
  const convertLabel = accepted ? 'Confirmar pedido' : 'Convertir en pedido';
  const sendLabel = quote.status === 'enviada' ? 'Enviar de nuevo' : 'Enviar';

  const primary: Primary = converted
    ? quote.saleId && canSeeSales
      ? 'order'
      : 'pdf'
    : lost
      ? reopenable
        ? 'reopen'
        : 'pdf'
      : expired
        ? renewable
          ? 'renew'
          : 'pdf'
        : accepted
          ? convertible
            ? 'convert'
            : 'pdf'
          : quote.status === 'enviada' && convertible
            ? 'convert'
            : 'send';

  const primaryButton = {
    send: (
      <button type="button" className={SPLIT_ACTION_CLASS} onClick={onSend}>
        <Send className="size-3.5" strokeWidth={1.5} />
        {sendLabel}
      </button>
    ),
    convert: (
      <button type="button" className={SPLIT_ACTION_CLASS} onClick={onConvert}>
        <Receipt className="size-3.5" strokeWidth={1.5} />
        {convertLabel}
      </button>
    ),
    renew: (
      <Link href={editHref} className={SPLIT_ACTION_CLASS}>
        <RotateCw className="size-3.5" strokeWidth={1.5} />
        Renovar
      </Link>
    ),
    reopen: (
      <button type="button" className={SPLIT_ACTION_CLASS} onClick={onReopen}>
        <RotateCcw className="size-3.5" strokeWidth={1.5} />
        Reabrir
      </button>
    ),
    order: (
      <Link href={`/pedidos?ver=${quote.saleId}` as Route} className={SPLIT_ACTION_CLASS}>
        <Receipt className="size-3.5" strokeWidth={1.5} />
        Ver pedido
      </Link>
    ),
    pdf: (
      <a href={pdfHref} target="_blank" rel="noreferrer" className={SPLIT_ACTION_CLASS}>
        <FileText className="size-3.5" strokeWidth={1.5} />
        Ver PDF
      </a>
    ),
  }[primary];

  const menu: React.ReactNode[] = [];
  if (open && !accepted && primary !== 'send') {
    menu.push(
      <DropdownMenuItem key="send" onSelect={onSend}>
        <Send />
        {sendLabel}
      </DropdownMenuItem>,
    );
  }
  if (convertible && primary !== 'convert') {
    menu.push(
      <DropdownMenuItem key="convert" onSelect={onConvert}>
        <Receipt />
        {convertLabel}
      </DropdownMenuItem>,
    );
  }
  if (quote.saleId && canSeeSales && primary !== 'order') {
    menu.push(
      <DropdownMenuItem key="order" asChild>
        <Link href={`/pedidos?ver=${quote.saleId}` as Route}>
          <Receipt />
          Ver pedido
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (primary !== 'pdf') {
    menu.push(
      <DropdownMenuItem key="pdf" asChild>
        <a href={pdfHref} target="_blank" rel="noreferrer">
          <FileText />
          Ver PDF
        </a>
      </DropdownMenuItem>,
    );
  }
  menu.push(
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
  );
  const canEditHere = editable && !expired;
  if ((reopenable && primary !== 'reopen') || canEditHere || canCreate || losable) {
    menu.push(<DropdownMenuSeparator key="sep" />);
  }
  if (reopenable && primary !== 'reopen') {
    menu.push(
      <DropdownMenuItem key="reopen" onSelect={onReopen}>
        <RotateCcw />
        Reabrir cotización
      </DropdownMenuItem>,
    );
  }
  if (canEditHere) {
    menu.push(
      <DropdownMenuItem key="edit" asChild>
        <Link href={editHref}>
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
  if (losable) {
    menu.push(
      <DropdownMenuItem key="lost" onSelect={onMarkLost}>
        <ThumbsDown />
        Marcar como perdida
      </DropdownMenuItem>,
    );
  }

  const hasDelivery = Boolean(quote.address || quote.deliveryReferences || quote.location);
  const delivery = quote.delivery;

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={<SplitActionButton primary={primaryButton} menu={menu} />}
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={
            <IconCircle
              icon={FileText}
              tone={accepted ? 'info' : QUOTE_STATUS_TONE[quote.status]}
            />
          }
          title={quote.customer.name}
          subtitle={
            <>
              <span className="tabular-nums">{quote.folio}</span>
              {quote.customer.contactName && ` · ${quote.customer.contactName}`}
            </>
          }
          badges={
            <>
              {accepted ? (
                <Badge tone="info">
                  {quote.orderedSource === 'cliente' ? 'Aceptada' : 'Pedido'}
                </Badge>
              ) : (
                <Badge tone={QUOTE_STATUS_TONE[quote.status]}>
                  {quote.status === 'borrador' ? 'Sin enviar' : QUOTE_STATUS_LABEL[quote.status]}
                </Badge>
              )}
              {quote.requiresInvoice && <Badge tone="neutral">Requiere factura</Badge>}
            </>
          }
        />
        <div className="space-y-4 p-4">
          {accepted && quote.orderedAt && quote.orderedSource === 'cliente' && (
            <div className="bg-bg-overlay space-y-1 rounded-xl p-3">
              <p className="text-sm font-semibold">
                Aceptada por el cliente ·{' '}
                <span className="tabular-nums">{formatDateTime(quote.orderedAt)}</span>
              </p>
              {quote.orderedNotes && (
                <p className="text-foreground text-sm whitespace-pre-line">
                  «{quote.orderedNotes}»
                </p>
              )}
              <p className="text-text-secondary text-sm">
                La aceptó desde su link. Confírmala con su forma de pago y la camioneta que entrega.
              </p>
            </div>
          )}
          {accepted && quote.orderedAt && quote.orderedSource !== 'cliente' && (
            <div className="bg-bg-overlay space-y-1 rounded-xl p-3">
              <p className="text-sm font-semibold">
                Pedido de {quote.user?.fullName ?? 'un vendedor'} ·{' '}
                <span className="tabular-nums">{formatDateTime(quote.orderedAt)}</span>
              </p>
              <p className="text-text-secondary text-sm">
                Lo levantó en el portal: el cliente ya dijo que sí. Confírmalo con su forma de pago
                y la camioneta que entrega.
              </p>
            </div>
          )}
          {converted ? (
            <div className="bg-bg-overlay space-y-1 rounded-xl p-3">
              <p className="text-sm font-semibold">Esta cotización ya es un pedido confirmado</p>
              <p className="text-text-secondary text-sm">
                Su entrega y su cobro se siguen en Pedidos.
              </p>
            </div>
          ) : lost && quote.lost ? (
            <div className="bg-bg-overlay space-y-1 rounded-xl p-3">
              <p className="text-sm font-semibold">
                Perdida · {LOST_REASON_LABEL[quote.lost.reason]}
              </p>
              {quote.lost.notes && (
                <p className="text-text-secondary text-sm whitespace-pre-line">
                  {quote.lost.notes}
                </p>
              )}
            </div>
          ) : expired ? (
            <div className="bg-bg-overlay rounded-xl p-3">
              <p className="text-text-secondary text-sm">
                {renewable
                  ? 'Ya venció. Renuévala con los precios de hoy para mandarla otra vez o convertirla en pedido.'
                  : 'Ya venció: el cliente ya no la puede aceptar desde su link.'}
              </p>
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
            <PanelField label={expired ? 'Venció el' : 'Válida hasta'}>
              <span className={expired ? 'text-warning-text tabular-nums' : 'tabular-nums'}>
                {formatDate(quote.validUntil)}
              </span>
            </PanelField>
            <PanelField label="Entrega">
              {delivery.kind ? (
                <span className="tabular-nums">
                  {DELIVERY_KIND_LABEL[delivery.kind]}
                  {delivery.kind === 'domicilio' &&
                    delivery.vehicle &&
                    ` · ${delivery.vehicle.name}`}
                  {delivery.kind === 'domicilio' &&
                    delivery.date &&
                    ` · ${formatDate(delivery.date)}`}
                </span>
              ) : (
                <span className="text-text-tertiary">Por definir</span>
              )}
            </PanelField>
            {quote.proposedPayment && (
              <PanelField label="Pago propuesto">
                {SALE_PAYMENT_METHOD_LABEL[quote.proposedPayment]}
              </PanelField>
            )}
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
          <span>{quote.orderedAt && quote.orderedSource !== 'cliente' ? 'Levantó' : 'Cotizó'}</span>
          {quote.user && <UserAvatar user={quote.user} size={20} />}
          <span className="text-text-secondary">{quote.user?.fullName ?? 'Sistema'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatDateTime(quote.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      {lead}

      <PanelSubCard title="Líneas">
        <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
          {quote.lines.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="text-text-primary block truncate text-sm font-semibold">
                  {l.product.name} · {l.presentation.name}
                </span>
                <span className="text-text-tertiary block text-xs tabular-nums">
                  {formatNumber(l.qty)} × {formatCurrency(l.unitPrice)} ·{' '}
                  {PRICE_SOURCE_LABEL[l.priceSource].toLowerCase()}
                  {l.lineDiscountPct > 0 && ` · −${formatNumber(l.lineDiscountPct)} %`}
                </span>
              </span>
              <span className="text-text-primary shrink-0 text-sm font-semibold tabular-nums">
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
            <span className="text-text-primary font-semibold">Total</span>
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
          Quien tenga el link ve la cotización sin iniciar sesión, descarga el PDF y, mientras esté
          vigente, la acepta: llega a Pedidos › Por confirmar.
        </p>
      </PanelSubCard>

      {quote.notes && (
        <PanelSubCard title="Observaciones">
          <p className="text-text-secondary text-sm whitespace-pre-line">{quote.notes}</p>
        </PanelSubCard>
      )}
      {tail}
    </DetailPanelFrame>
  );
}
