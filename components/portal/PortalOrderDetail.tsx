'use client';

/**
 * Portal · ficha del pedido (M3, bajo demanda con `portal_order`). El avance
 * dicho al vendedor (lo que sigue lo hace la oficina o el repartidor), los
 * productos, la entrega y el PDF de la cotización. Primaria según lo que puede
 * hacer: «Mandar como pedido» en una cotización suya, «Editar» en un pedido
 * suyo que la oficina no ha confirmado, y «Repetir pedido» en lo demás. Lo
 * suyo y abierto se cancela con motivo (`portal_mark_quote_lost`).
 *
 * Quien también es la oficina (el Vendedor admin, Alex 11/11/2026) no manda a
 * confirmar: lo suyo abierto lo convierte o lo confirma él mismo en la ficha
 * de la cotización (`?convertir=1`), y editar y repetir abren el formulario de
 * la oficina, donde puede cambiar precios (`officeOrderFormHref`).
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ClipboardPen,
  ExternalLink,
  FileDown,
  FileText,
  Package,
  Pencil,
  Receipt,
  Repeat,
  Send,
  Share2,
  ThumbsDown,
} from 'lucide-react';
import { toast } from 'sonner';

import { OrderProgress } from '@/components/orders/OrderProgress';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { LostQuoteModal } from '@/components/quotes/LostQuoteModal';
import { IconCircle, ImageCircle } from '@/components/shared/DetailCard';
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
import { DetailSkeleton } from '@/components/shared/DetailSkeleton';
import { PanelField } from '@/components/shared/PanelField';
import { StatusPill } from '@/components/shared/StatusPill';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import { officeOrderFormHref } from '@/lib/navigation';
import { orderSignature } from '@/lib/orders/model';
import {
  getPortalOrderAction,
  markPortalQuoteLostAction,
  markPortalQuoteSentAction,
} from '@/lib/portal/actions';
import {
  portalNextStep,
  portalOrderPill,
  type PortalOrder,
  type PortalOrderDetail as Detail,
} from '@/lib/portal/model';
import { LOST_REASON_LABEL, SALE_PAYMENT_METHOD_LABEL, isLostReason } from '@/lib/quotes/model';
import { DELIVERY_KIND_LABEL } from '@/lib/sales/model';

type Loaded = { key: string; orderId: string } & (
  { status: 'ok'; detail: Detail } | { status: 'error'; error: string }
);

export function PortalOrderDetail({
  order,
  today,
  onClose,
}: {
  order: PortalOrder;
  today: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const headingId = React.useId();
  const key = `${order.id}|${orderSignature(order)}`;
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [retry, setRetry] = React.useState(0);
  const [lostOpen, setLostOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    getPortalOrderAction(order.id)
      .then((res) => {
        if (cancelled) return;
        setLoaded(
          res.ok
            ? { key, orderId: order.id, status: 'ok', detail: res.data }
            : { key, orderId: order.id, status: 'error', error: res.error },
        );
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({
            key,
            orderId: order.id,
            status: 'error',
            error: 'No pudimos cargar el pedido. Intenta de nuevo.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, order.id, retry]);

  const current = loaded && loaded.orderId === order.id ? loaded : null;
  if (!current) return <DetailSkeleton />;

  if (current.status === 'error') {
    return (
      <DetailPanelFrame onClose={onClose}>
        <div className="space-y-3 p-4">
          <p role="alert" className="text-destructive text-sm">
            {current.error}
          </p>
          <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
            Reintentar
          </Button>
        </div>
      </DetailPanelFrame>
    );
  }

  const { detail } = current;
  const { quote, sale, lines } = detail;
  const o = detail.order;
  const pill = portalOrderPill(o);
  const editable = Boolean(quote?.editable);
  const ordered = Boolean(quote?.orderedAt);
  const publicUrl = quote ? `/c/${quote.publicToken}` : null;
  const pdfHref = quote ? `/api/quotes/${quote.id}/pdf?token=${quote.publicToken}` : null;
  const repeatHref =
    officeOrderFormHref(permissions, {
      kind: 'pedido',
      desde: quote?.id ?? null,
      cliente: o.customer.id,
    }) ?? (`/portal/nuevo?desde=${o.id}` as Route);
  const editHref = quote
    ? (officeOrderFormHref(permissions, { kind: 'editar', quoteId: quote.id }) ??
      (`/portal/${quote.id}/editar` as Route))
    : null;
  // Confirmar es vender (`ventas.crear`): quien puede no lo manda a la oficina,
  // lo confirma en la ficha de la cotización (Cotizaciones).
  const convertHref =
    quote && permissions.has('ventas.crear') && permissions.has('cotizaciones.ver')
      ? (`/cotizaciones?ver=${quote.id}&convertir=1` as Route)
      : null;
  const total = sale?.total ?? quote?.total ?? o.total;
  const delivery = sale?.delivery ?? quote?.delivery ?? null;
  const address = sale ? sale.delivery.address : (quote?.delivery.address ?? null);
  const references = sale ? sale.delivery.references : (quote?.delivery.references ?? null);
  const location = sale ? sale.delivery.location : (quote?.delivery.location ?? null);

  async function share() {
    if (!quote || !publicUrl) return;
    const url = `${window.location.origin}${publicUrl}`;
    const text = `Cotización ${quote.folio} de Doña Huevos por ${formatCurrency(quote.total)}, válida hasta el ${formatDate(quote.validUntil)}.`;
    const markSent = async () => {
      if (quote.mine && quote.status === 'borrador') {
        const res = await markPortalQuoteSentAction(quote.id);
        if (res.ok) router.refresh();
      }
    };
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Cotización ${quote.folio}`, text, url });
        void markSent();
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link de la cotización copiado');
      void markSent();
    } catch {
      toast.error('No se pudo copiar el link');
    }
  }

  const primary = editable ? (
    convertHref ? (
      <Link href={convertHref} className={SPLIT_ACTION_CLASS}>
        <Receipt className="size-3.5" strokeWidth={1.5} />
        {ordered ? 'Confirmar pedido' : 'Convertir en pedido'}
      </Link>
    ) : ordered ? (
      <Link href={editHref!} className={SPLIT_ACTION_CLASS}>
        <Pencil className="size-3.5" strokeWidth={1.5} />
        Editar
      </Link>
    ) : (
      <Link href={`/portal/${quote!.id}/editar?pedido=1` as Route} className={SPLIT_ACTION_CLASS}>
        <Send className="size-3.5" strokeWidth={1.5} />
        Mandar como pedido
      </Link>
    )
  ) : (
    <Link href={repeatHref} className={SPLIT_ACTION_CLASS}>
      <Repeat className="size-3.5" strokeWidth={1.5} />
      Repetir pedido
    </Link>
  );

  const menu: React.ReactNode[] = [];
  if (quote) {
    menu.push(
      <DropdownMenuItem key="share" onSelect={() => void share()}>
        <Share2 />
        Compartir cotización
      </DropdownMenuItem>,
      <DropdownMenuItem key="pdf" asChild>
        <a href={pdfHref!} target="_blank" rel="noreferrer">
          <FileText />
          Ver PDF
        </a>
      </DropdownMenuItem>,
      <DropdownMenuItem key="download" asChild>
        <a href={`${pdfHref}&descargar=1`}>
          <FileDown />
          Descargar PDF
        </a>
      </DropdownMenuItem>,
    );
  }
  // La primaria ya edita un pedido del Vendedor; con la oficina, la primaria
  // convierte y editar va aquí.
  if (editable && (!ordered || convertHref)) {
    menu.push(
      <DropdownMenuItem key="edit" asChild>
        <Link href={editHref!}>
          <Pencil />
          {ordered ? 'Editar pedido' : 'Editar cotización'}
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (editable) {
    menu.push(
      <DropdownMenuItem key="repeat" asChild>
        <Link href={repeatHref}>
          <Repeat />
          Repetir en otro pedido
        </Link>
      </DropdownMenuItem>,
      <DropdownMenuSeparator key="sep" />,
      <DropdownMenuItem key="lost" onSelect={() => setLostOpen(true)}>
        <ThumbsDown />
        {ordered ? 'Cancelar pedido' : 'El cliente no la quiso'}
      </DropdownMenuItem>,
    );
  }

  const lostReason = quote?.status === 'perdida' ? o.quote?.lostReason : null;

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={<SplitActionButton primary={primary} menu={menu} />}
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={<IconCircle icon={ClipboardPen} tone={pill.tone} />}
          title={o.customer.name}
          subtitle={
            <>
              <span className="tabular-nums">
                {[sale?.folio, quote?.folio].filter(Boolean).join(' · ')}
              </span>
              {o.customer.contactName && ` · ${o.customer.contactName}`}
            </>
          }
          badges={<StatusPill tone={pill.tone}>{pill.label}</StatusPill>}
        />
        <div className="space-y-4 p-4">
          {quote?.status === 'perdida' && (
            <div className="bg-bg-overlay space-y-1 rounded-xl p-3">
              <p className="text-sm font-semibold">
                {ordered ? 'Pedido cancelado' : 'El cliente no la quiso'}
                {lostReason && isLostReason(lostReason) && ` · ${LOST_REASON_LABEL[lostReason]}`}
              </p>
            </div>
          )}
          {sale?.cancelled && (
            <div className="bg-bg-overlay rounded-xl p-3">
              <p className="text-sm font-semibold">La oficina canceló esta venta</p>
            </div>
          )}
          {!quote?.mine && quote && (
            <p className="text-text-tertiary text-xs">
              Lo levantó {o.createdByName ?? 'la oficina'}: lo puedes repetir, no cambiar.
            </p>
          )}
          <PanelTile
            label="Total"
            value={formatCurrency(total)}
            sub={`${lines.length} ${lines.length === 1 ? 'producto' : 'productos'}${
              sale && sale.total - sale.paidAmount > 0 && !sale.cancelled
                ? ` · saldo ${formatCurrency(sale.total - sale.paidAmount)}`
                : ''
            }`}
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Fecha">
              <span className="tabular-nums">{formatDate(o.date)}</span>
            </PanelField>
            {!sale && quote && (
              <PanelField label={o.stage === 'vencida' ? 'Venció el' : 'Precios válidos hasta'}>
                <span
                  className={
                    o.stage === 'vencida' ? 'text-destructive tabular-nums' : 'tabular-nums'
                  }
                >
                  {formatDate(quote.validUntil)}
                </span>
              </PanelField>
            )}
            <PanelField label="Entrega">
              {delivery?.kind ? (
                <span className="tabular-nums">
                  {DELIVERY_KIND_LABEL[delivery.kind]}
                  {delivery.kind === 'domicilio' &&
                    delivery.date &&
                    ` · ${formatDate(delivery.date)}`}
                </span>
              ) : (
                <span className="text-text-tertiary">Por definir</span>
              )}
            </PanelField>
            {sale ? (
              <PanelField label="Pago">
                {sale.pendingPayment
                  ? 'Al entregar'
                  : sale.paymentMethod
                    ? SALE_PAYMENT_METHOD_LABEL[sale.paymentMethod]
                    : '—'}
              </PanelField>
            ) : (
              quote?.proposedPayment && (
                <PanelField label="Piensa pagar">
                  {SALE_PAYMENT_METHOD_LABEL[quote.proposedPayment]}
                </PanelField>
              )
            )}
            {o.customer.phone && (
              <PanelField label="Teléfono">
                <a href={`tel:${o.customer.phone}`} className="tabular-nums hover:underline">
                  {o.customer.phone}
                </a>
              </PanelField>
            )}
          </dl>
        </div>
        <PanelFoot>
          <span>Levantó</span>
          {o.createdByName && (
            <UserAvatar user={{ id: o.createdBy, fullName: o.createdByName }} size={20} />
          )}
          <span className="text-text-secondary">{o.createdByName ?? 'La oficina'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatDateTime(o.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      <OrderProgress
        order={o}
        today={today}
        next={portalNextStep(o, today, convertHref !== null)}
      />

      <PanelSubCard title="Productos">
        <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
          {lines.map((l) => (
            <li
              key={l.presentationId}
              className="flex items-center justify-between gap-3 px-4 py-2.5"
            >
              <span className="flex min-w-0 items-center gap-3">
                <ImageCircle
                  src={l.imageUrl}
                  alt={`${l.productName} · ${l.presentationName}`}
                  icon={Package}
                />
                <span className="min-w-0">
                  <span className="text-text-primary block truncate text-sm font-semibold">
                    {l.productName} · {l.presentationName}
                  </span>
                  <span className="text-text-tertiary block text-xs tabular-nums">
                    {formatNumber(l.qty)} × {formatCurrency(l.unitPrice)}
                    {l.lineDiscountPct > 0 && ` · −${formatNumber(l.lineDiscountPct)} %`}
                  </span>
                </span>
              </span>
              <span className="text-text-primary shrink-0 text-sm font-semibold tabular-nums">
                {formatCurrency(l.subtotal)}
              </span>
            </li>
          ))}
          {(sale?.globalDiscount ?? quote?.globalDiscount ?? 0) > 0 && (
            <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="text-text-secondary">Descuento</span>
              <span className="text-text-primary tabular-nums">
                −{formatCurrency(sale?.globalDiscount ?? quote?.globalDiscount ?? 0)}
              </span>
            </li>
          )}
          <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="text-text-primary font-semibold">Total</span>
            <span className="text-text-primary font-semibold tabular-nums">
              {formatCurrency(total)}
            </span>
          </li>
        </ul>
      </PanelSubCard>

      {delivery?.kind === 'domicilio' && (address || references || location) && (
        <PanelSubCard title="Dónde se entrega">
          <dl className="space-y-2.5">
            {address && <PanelField label="Dirección">{address}</PanelField>}
            {references && (
              <PanelField label="Referencias">
                <span className="whitespace-pre-line">{references}</span>
              </PanelField>
            )}
            {location && (
              <PanelField label="Ubicación">
                <a
                  href={location}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  Abrir en el mapa
                  <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden />
                </a>
              </PanelField>
            )}
            {sale?.delivery.receivedBy && (
              <PanelField label="Recibió">{sale.delivery.receivedBy}</PanelField>
            )}
          </dl>
        </PanelSubCard>
      )}

      {(sale?.notes ?? quote?.notes) && (
        <PanelSubCard title="Notas">
          <p className="text-text-secondary text-sm whitespace-pre-line">
            {sale?.notes ?? quote?.notes}
          </p>
        </PanelSubCard>
      )}

      <LostQuoteModal
        quote={
          lostOpen && quote
            ? { id: quote.id, folio: quote.folio, customerName: o.customer.name }
            : null
        }
        action={markPortalQuoteLostAction}
        title={ordered ? 'Cancelar pedido' : 'El cliente no la quiso'}
        confirmLabel={ordered ? 'Cancelar pedido' : 'Guardar'}
        doneLabel={ordered ? 'cancelado' : 'marcada como perdida'}
        onOpenChange={(open) => setLostOpen(open)}
      />
    </DetailPanelFrame>
  );
}
