'use client';

/**
 * Ficha del pedido en Pedidos y en Cotizaciones. Carga bajo demanda la venta
 * (o, si todavía no la hay, la cotización) y su historial, y reutiliza las
 * fichas de venta y de cotización con el avance del pedido arriba y el
 * historial al final. En Cotizaciones (`view="quote"`) siempre muestra la
 * cotización, aunque ya tenga venta. Se vuelve a cargar cuando la fila cambia
 * (un abono, una entrega, confirmar…).
 */

import * as React from 'react';

import { OrderProgress } from '@/components/orders/OrderProgress';
import { OrderTimeline } from '@/components/orders/OrderTimeline';
import { QuoteDetailPanel } from '@/components/quotes/QuoteDetailPanel';
import type { QuoteActionHandlers } from '@/components/quotes/useQuoteActions';
import { SaleDetailPanel } from '@/components/sales/SaleDetailPanel';
import { DetailPanelFrame } from '@/components/shared/DetailPanel';
import { DetailSkeleton } from '@/components/shared/DetailSkeleton';
import { Button } from '@/components/ui/button';
import { getOrderDetailAction, type OrderDetail as Detail } from '@/lib/orders/actions';
import { orderSignature, type OrderRow } from '@/lib/orders/model';
import type { SaleRow } from '@/lib/sales/model';

type Loaded = { key: string; orderId: string } & (
  { status: 'ok'; detail: Detail } | { status: 'error'; error: string }
);

export type OrderDetailActions = {
  sale: { canPay: boolean; canEdit: boolean; canCancel: boolean };
  quote: {
    canEdit: boolean;
    canCreate: boolean;
    canSell: boolean;
    canSeeSales: boolean;
  };
  onPay: (sale: SaleRow) => void;
  onCancelSale: (sale: SaleRow) => void;
} & QuoteActionHandlers;

export function OrderDetail({
  order,
  today,
  actions,
  onClose,
  view = 'order',
  autoSend = false,
  onAutoSend,
  autoConvert = false,
  onAutoConvert,
}: {
  order: OrderRow;
  today: string;
  actions: OrderDetailActions;
  onClose: () => void;
  /** `quote`: la ficha de la cotización aunque ya tenga venta (Cotizaciones). */
  view?: 'order' | 'quote';
  /** Abre «Enviar» en cuanto carga la cotización («Enviar» del aviso al crearla). */
  autoSend?: boolean;
  /** Ya se abrió: la vista quita `?enviar=` de la URL. */
  onAutoSend?: () => void;
  /** Abre «Convertir en pedido» en cuanto carga la cotización, si se puede. */
  autoConvert?: boolean;
  /** Ya se intentó: la vista quita `?convertir=` de la URL. */
  onAutoConvert?: () => void;
}) {
  const key = `${order.id}|${orderSignature(order)}`;
  const quoteId = order.quote?.id ?? null;
  // En Cotizaciones manda la cotización: sin la venta, la acción la trae a ella.
  const saleId = view === 'quote' && quoteId ? null : (order.sale?.id ?? null);
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [retry, setRetry] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    getOrderDetailAction({ quoteId, saleId })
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
  }, [key, order.id, quoteId, saleId, retry]);

  // Mientras se refresca el mismo pedido se sigue mostrando lo anterior.
  const current = loaded && loaded.orderId === order.id ? loaded : null;

  const loadedQuote = current?.status === 'ok' ? current.detail.quote : null;
  const autoSent = React.useRef(false);
  React.useEffect(() => {
    if (!autoSend || !loadedQuote || autoSent.current) return;
    autoSent.current = true;
    actions.onSend(loadedQuote);
    onAutoSend?.();
  }, [autoSend, loadedQuote, actions, onAutoSend]);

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

  const { sale, quote, timeline } = current.detail;
  const lead = <OrderProgress order={order} today={today} />;
  const tail = (
    <OrderTimeline events={timeline} onDeliveryFolio={sale?.pendingPayment ? sale.folio : null} />
  );

  if (sale) {
    return (
      <SaleDetailPanel
        sale={sale}
        today={today}
        canPay={actions.sale.canPay}
        canEdit={actions.sale.canEdit}
        canCancel={actions.sale.canCancel}
        onClose={onClose}
        onPay={() => actions.onPay(sale)}
        onCancel={() => actions.onCancelSale(sale)}
        lead={lead}
        tail={tail}
      />
    );
  }
  if (quote) {
    return (
      <QuoteDetailPanel
        quote={quote}
        canEdit={actions.quote.canEdit}
        canCreate={actions.quote.canCreate}
        canSell={actions.quote.canSell}
        canSeeSales={actions.quote.canSeeSales}
        onClose={onClose}
        onSend={() => actions.onSend(quote)}
        onCopyLink={() => actions.onCopyLink(quote)}
        onConvert={() => actions.onConvert(quote)}
        onMarkLost={() => actions.onMarkLost(quote)}
        onReopen={() => actions.onReopen(quote)}
        autoConvert={autoConvert}
        onAutoConvert={onAutoConvert}
        lead={lead}
        tail={tail}
      />
    );
  }
  return null;
}
