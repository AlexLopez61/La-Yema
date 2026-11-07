/**
 * Pedidos: una cotización y su venta son el mismo pedido (vista `orders`).
 * Tres estados independientes, como en los sistemas de pedidos de las
 * distribuidoras: el del pedido (cotizado → confirmado → cerrado), el de la
 * entrega y el del cobro. Las colas de trabajo filtran por cada uno. Tipos y
 * reglas compartidos por servidor y cliente (sin dependencias de servidor).
 */

import { formatCurrency, isoDateEnMexico } from '@/lib/i18n/formatters';
import type { OrderInvoiceStatus } from '@/lib/invoices/model';
import { CANCEL_REASON_LABEL, isCancelReason } from '@/lib/invoices/sat';
import {
  LOST_REASON_LABEL,
  SALE_PAYMENT_METHOD_LABEL,
  isLostReason,
  type LostReason,
  type QuoteStatus,
  type SalePaymentMethod,
} from '@/lib/quotes/model';
import { pendingPaymentLabel, type DeliveryKind, type DeliveryStatus } from '@/lib/sales/model';

/**
 * Etapa del pedido (columna `stage` de la vista). `pedido` = una cotización
 * que el cliente aceptó (desde su link, o con un vendedor en el portal):
 * espera que la oficina la confirme.
 */
export type OrderStage =
  | 'cotizacion'
  | 'pedido'
  | 'vencida'
  | 'perdida'
  | 'confirmado'
  | 'por_entregar'
  | 'por_cobrar'
  | 'cerrado'
  | 'cancelado';

const STAGES: OrderStage[] = [
  'cotizacion',
  'pedido',
  'vencida',
  'perdida',
  'confirmado',
  'por_entregar',
  'por_cobrar',
  'cerrado',
  'cancelado',
];

export function isOrderStage(value: string | null | undefined): value is OrderStage {
  return typeof value === 'string' && (STAGES as string[]).includes(value);
}

/** Las etapas que siguen pidiendo trabajo (no dependen del periodo). */
export const OPEN_STAGES: OrderStage[] = [
  'cotizacion',
  'pedido',
  'confirmado',
  'por_entregar',
  'por_cobrar',
];

/**
 * Lo que el cliente todavía no aprueba: vive solo en Cotizaciones. Pedidos
 * empieza cuando el cliente dice que sí (`pedido`) o la oficina la confirma.
 */
export const QUOTE_ONLY_STAGES: OrderStage[] = ['cotizacion', 'vencida', 'perdida'];

export function isQuoteOnly(o: Pick<OrderRow, 'stage'>): boolean {
  return QUOTE_ONLY_STAGES.includes(o.stage);
}

/** Quién dijo que sí: un vendedor en el portal o el cliente desde su link (0028). */
export type OrderedSource = 'vendedor' | 'cliente';

export function isOrderedSource(value: string | null | undefined): value is OrderedSource {
  return value === 'vendedor' || value === 'cliente';
}

export type OrderRow = {
  /** Id de la cotización o, sin ella, de la venta. */
  id: string;
  quote: {
    id: string;
    folio: string;
    status: QuoteStatus;
    validUntil: string | null;
    lostReason: LostReason | null;
  } | null;
  sale: {
    id: string;
    folio: string;
    cancelled: boolean;
    paymentMethod: SalePaymentMethod | null;
    pendingPayment: boolean;
  } | null;
  customer: { id: string | null; name: string; contactName: string | null; phone: string | null };
  /** YYYY-MM-DD: de la venta, o de la cotización mientras no se confirma. */
  date: string;
  createdAt: string;
  updatedAt: string | null;
  total: number;
  paidAmount: number;
  balance: number;
  delivery: {
    kind: DeliveryKind | null;
    /** Solo con venta. */
    status: DeliveryStatus | null;
    /** Programada (o planeada en la cotización). */
    date: string | null;
    deliveredAt: string | null;
    vehicleName: string | null;
  };
  zone: { id: string; name: string } | null;
  overdueAmount: number;
  daysLate: number;
  nextDueDate: string | null;
  stage: OrderStage;
  /** Cuándo dijo que sí el cliente (desde su link o con un vendedor). */
  orderedAt: string | null;
  orderedSource: OrderedSource | null;
  /** Quien levantó la cotización o, sin ella, registró la venta. */
  createdBy: string | null;
  createdByName: string | null;
  /** El cliente pidió factura (de la venta o, sin ella, de la cotización; 0035). */
  requiresInvoice: boolean;
  /** Solo con venta: por facturar, facturada o por corregir. */
  invoiceStatus: OrderInvoiceStatus | null;
  invoiceId: string | null;
};

/** Huella de lo que cambia al registrar algo: la ficha se vuelve a cargar si cambia. */
export function orderSignature(o: OrderRow): string {
  return [
    o.stage,
    o.quote?.status,
    o.sale?.id,
    o.total,
    o.paidAmount,
    o.delivery.status,
    o.delivery.date,
    o.updatedAt,
    o.requiresInvoice,
    o.invoiceStatus,
    o.invoiceId,
  ].join('|');
}

// --- Colas de trabajo --------------------------------------------------------

export type OrderQueue = 'abiertos' | 'confirmar' | 'entregar' | 'cobrar' | 'cerrados' | 'todos';

export const ORDER_QUEUES: OrderQueue[] = [
  'abiertos',
  'confirmar',
  'entregar',
  'cobrar',
  'cerrados',
  'todos',
];

export const ORDER_QUEUE_LABEL: Record<OrderQueue, string> = {
  abiertos: 'Abiertos',
  confirmar: 'Por confirmar',
  entregar: 'Por entregar',
  cobrar: 'Por cobrar',
  cerrados: 'Cerrados',
  todos: 'Todos',
};

/** Qué explica cada cola (debajo de las pestañas). */
export const ORDER_QUEUE_HINT: Record<OrderQueue, string> = {
  abiertos: 'Todo lo aprobado que falta confirmar, entregar o cobrar, sin importar el mes.',
  confirmar:
    'Cotizaciones que el cliente aceptó desde su link y pedidos de los vendedores: confírmalos con la forma de pago y la entrega.',
  entregar: 'Ventas confirmadas que todavía no llegan al cliente.',
  cobrar: 'Ventas con saldo, entregadas o no. Las atrasadas primero.',
  cerrados: 'Entregados y cobrados en el periodo.',
  todos:
    'Todos los pedidos del periodo, incluidos los cancelados. Lo que espera respuesta está en Cotizaciones.',
};

/** Las colas de trabajo no dependen del periodo; «Cerrados» y «Todos» sí. */
export function queueUsesPeriod(queue: OrderQueue): boolean {
  return queue === 'cerrados' || queue === 'todos';
}

export function isOrderQueue(value: string | null | undefined): value is OrderQueue {
  return typeof value === 'string' && (ORDER_QUEUES as string[]).includes(value);
}

export function inQueue(
  o: OrderRow,
  queue: OrderQueue,
  period: { from: string; to: string },
): boolean {
  // Lo que el cliente no ha aprobado vive en Cotizaciones, no en Pedidos.
  if (isQuoteOnly(o)) return false;
  const inPeriod = o.date >= period.from && o.date <= period.to;
  switch (queue) {
    case 'abiertos':
      return OPEN_STAGES.includes(o.stage);
    case 'confirmar':
      return o.stage === 'pedido';
    case 'entregar':
      return o.stage === 'por_entregar';
    case 'cobrar':
      return Boolean(o.sale && !o.sale.cancelled && o.balance > 0);
    case 'cerrados':
      return o.stage === 'cerrado' && inPeriod;
    case 'todos':
      return inPeriod;
  }
}

/** Orden de cada cola: lo más urgente arriba. */
export function queueSort(queue: OrderQueue) {
  return (a: OrderRow, b: OrderRow): number => {
    if (queue === 'cobrar') {
      return b.daysLate - a.daysLate || b.balance - a.balance;
    }
    if (queue === 'entregar') {
      return (a.delivery.date ?? '9999').localeCompare(b.delivery.date ?? '9999');
    }
    if (queue === 'confirmar') {
      // El que lleva más tiempo esperando, arriba.
      return (a.orderedAt ?? '').localeCompare(b.orderedAt ?? '');
    }
    return b.createdAt.localeCompare(a.createdAt);
  };
}

// --- Las tres pills -----------------------------------------------------------

export type PillTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';
export type OrderPill = { label: string; tone: PillTone };

/** dd/mm, sin año: la fecha de una entrega o un pago cercano. */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** Estado del pedido. */
export function orderPill(o: OrderRow): OrderPill {
  switch (o.stage) {
    case 'cotizacion':
      return o.quote?.status === 'enviada'
        ? { label: 'Enviada', tone: 'info' }
        : { label: 'Cotización', tone: 'neutral' };
    case 'pedido':
      return o.orderedSource === 'cliente'
        ? { label: 'Aceptada', tone: 'info' }
        : { label: 'Pedido', tone: 'info' };
    case 'vencida':
      return { label: 'Vencida', tone: 'warning' };
    case 'perdida':
      return { label: 'Perdida', tone: 'neutral' };
    case 'cancelado':
      return { label: 'Cancelado', tone: 'neutral' };
    case 'cerrado':
      return { label: 'Cerrado', tone: 'success' };
    default:
      return { label: 'Confirmado', tone: 'info' };
  }
}

/** Estado de la entrega; null = no aplica todavía o ya no aplica. */
export function deliveryPill(o: OrderRow, today: string): OrderPill | null {
  const { kind, status, date } = o.delivery;
  if (o.sale?.cancelled || o.stage === 'confirmado') return null;
  if (!o.sale) {
    if (kind === 'mostrador') return { label: 'Se la lleva', tone: 'neutral' };
    if (kind === 'domicilio') {
      return { label: date ? `A domicilio ${shortDate(date)}` : 'A domicilio', tone: 'neutral' };
    }
    return null;
  }
  if (kind === 'mostrador') return { label: 'Se la llevó', tone: 'success' };
  if (status === 'entregada') {
    const on = o.delivery.deliveredAt?.slice(0, 10);
    return { label: on ? `Entregada ${shortDate(on)}` : 'Entregada', tone: 'success' };
  }
  if (status === 'en_camino') return { label: 'En ruta', tone: 'info' };
  if (status === 'no_entregada') return { label: 'No entregada', tone: 'warning' };
  // Sin repartidor todavía (0034): la oficina lo asigna en Entregas › Por asignar.
  if (kind === 'domicilio' && !o.delivery.vehicleName) {
    return {
      label: date ? `Por asignar ${shortDate(date)}` : 'Por asignar',
      tone: date && date <= today ? 'warning' : 'info',
    };
  }
  if (date && date < today) return { label: `Atrasada ${shortDate(date)}`, tone: 'danger' };
  if (date === today) return { label: 'Sale hoy', tone: 'info' };
  return { label: date ? `Programada ${shortDate(date)}` : 'Por entregar', tone: 'neutral' };
}

/** Estado del cobro; null = sin venta o cancelada. */
export function paymentPill(o: OrderRow): OrderPill | null {
  if (!o.sale || o.sale.cancelled) return null;
  if (o.balance <= 0) return { label: 'Pagado', tone: 'success' };
  if (o.overdueAmount > 0) {
    return {
      label:
        o.daysLate > 0 ? `Atrasado ${o.daysLate} ${o.daysLate === 1 ? 'día' : 'días'}` : 'Atrasado',
      tone: 'danger',
    };
  }
  if (o.sale.pendingPayment) {
    const kind = o.delivery.kind ?? 'mostrador';
    // A domicilio es lo normal (lo cobra el repartidor): gris hasta que se
    // entrega sin cobrarse; el pago pendiente de mostrador de antes, en rojo.
    if (kind === 'domicilio' && o.delivery.status === 'entregada') {
      return { label: 'No pagó al entregar', tone: 'warning' };
    }
    return {
      label: pendingPaymentLabel(kind),
      tone: kind === 'domicilio' ? 'neutral' : 'warning',
    };
  }
  if (o.paidAmount > 0) return { label: 'Parcial', tone: 'info' };
  return { label: 'Por cobrar', tone: 'neutral' };
}

// --- Avance del pedido --------------------------------------------------------

export type StepState = 'done' | 'current' | 'todo' | 'problem';
export type OrderStep = { key: string; label: string; state: StepState; caption: string };

/**
 * Cotizado → Confirmado → Entregado → Cobrado. Un pedido está cerrado cuando
 * está entregado y cobrado. `null` en los terminales (perdida, cancelado),
 * que se explican con una línea en lugar de pasos.
 */
export function orderSteps(o: OrderRow, today: string): OrderStep[] | null {
  if (o.stage === 'perdida' || o.stage === 'cancelado') return null;
  const hasSale = Boolean(o.sale) || o.stage === 'confirmado';

  const quoted: OrderStep = {
    key: 'cotizado',
    label: 'Cotizado',
    state: 'done',
    caption: o.quote ? o.quote.folio : 'Venta directa',
  };

  const confirmed: OrderStep = hasSale
    ? {
        key: 'confirmado',
        label: 'Confirmado',
        state: 'done',
        caption: o.sale?.folio ?? 'Confirmado',
      }
    : o.stage === 'vencida'
      ? {
          key: 'confirmado',
          label: 'Confirmado',
          state: 'problem',
          caption: o.quote?.validUntil ? `Venció ${shortDate(o.quote.validUntil)}` : 'Vencida',
        }
      : {
          key: 'confirmado',
          label: 'Confirmado',
          state: 'current',
          caption:
            o.stage === 'pedido' && o.orderedAt
              ? `${o.orderedSource === 'cliente' ? 'Aceptada' : 'Pedido'} ${shortDate(isoDateEnMexico(o.orderedAt))}`
              : o.quote?.validUntil
                ? `Vence ${shortDate(o.quote.validUntil)}`
                : 'Por confirmar',
        };

  const pill = deliveryPill(o, today);
  const delivered: OrderStep = !o.sale
    ? { key: 'entregado', label: 'Entregado', state: 'todo', caption: pill?.label ?? '' }
    : o.delivery.kind === 'mostrador' || o.delivery.status === 'entregada'
      ? { key: 'entregado', label: 'Entregado', state: 'done', caption: pill?.label ?? 'Entregada' }
      : {
          key: 'entregado',
          label: 'Entregado',
          state: pill?.tone === 'danger' || pill?.tone === 'warning' ? 'problem' : 'current',
          caption: [pill?.label, o.delivery.vehicleName].filter(Boolean).join(' · '),
        };

  const paid: OrderStep = !o.sale
    ? { key: 'cobrado', label: 'Cobrado', state: 'todo', caption: '' }
    : o.balance <= 0
      ? { key: 'cobrado', label: 'Cobrado', state: 'done', caption: 'Pagado' }
      : {
          key: 'cobrado',
          label: 'Cobrado',
          state: o.overdueAmount > 0 ? 'problem' : 'current',
          caption:
            o.overdueAmount > 0
              ? `Atrasado ${formatCurrency(o.overdueAmount)}`
              : `Debe ${formatCurrency(o.balance)}`,
        };

  return [quoted, confirmed, delivered, paid];
}

/** Lo que toca hacer con el pedido, en una frase. */
export function nextStep(o: OrderRow, today: string): string | null {
  switch (o.stage) {
    case 'cotizacion':
      return o.quote?.status === 'borrador'
        ? 'Mándasela al cliente por WhatsApp; desde el link la puede aceptar.'
        : 'Espera su respuesta o, si ya dijo que sí, conviértela en pedido.';
    case 'pedido':
      return o.orderedSource === 'cliente'
        ? 'El cliente la aceptó desde su link: confírmala con su forma de pago y la entrega.'
        : `${o.createdByName ?? 'El vendedor'} lo levantó con el cliente: confirma la venta con su forma de pago.`;
    case 'vencida':
      return 'Ya venció: renuévala con los precios de hoy para mandarla otra vez o convertirla en pedido.';
    case 'por_entregar': {
      if (o.delivery.status === 'en_camino') return 'Va en camino con el cliente.';
      if (o.delivery.status === 'no_entregada')
        return 'No se pudo entregar: reprogramar la entrega.';
      const when = o.delivery.date
        ? o.delivery.date < today
          ? `se debía entregar el ${shortDate(o.delivery.date)}`
          : o.delivery.date === today
            ? 'se entrega hoy'
            : `se entrega el ${shortDate(o.delivery.date)}`
        : 'falta entregarlo';
      const what =
        o.sale?.pendingPayment && o.balance > 0
          ? `Entregar y cobrar ${formatCurrency(o.balance)}`
          : 'Entregar';
      return `${what}: ${when}${o.delivery.vehicleName ? ` en ${o.delivery.vehicleName}` : ''}.`;
    }
    case 'por_cobrar':
      return o.overdueAmount > 0
        ? `Cobrar ${formatCurrency(o.overdueAmount)} atrasados.`
        : o.nextDueDate && !o.sale?.pendingPayment
          ? `Cobrar ${formatCurrency(o.balance)}; vence el ${shortDate(o.nextDueDate)}.`
          : `Cobrar ${formatCurrency(o.balance)}.`;
    default:
      return null;
  }
}

// --- Historial ----------------------------------------------------------------

export type TimelineEvent = {
  at: string;
  action: string;
  entity: 'quote' | 'sale' | string;
  metadata: Record<string, unknown>;
  user: string | null;
};

export type TimelineKind = 'quote' | 'sale' | 'payment' | 'delivery' | 'problem';

/** Quién lo hizo: lo que llega del link público no tiene usuario, lo hizo el cliente. */
export function eventActor(e: TimelineEvent): string {
  return e.user ?? (e.metadata.origin === 'link' ? 'El cliente' : 'Sistema');
}

const money = (value: unknown) =>
  typeof value === 'number' || (typeof value === 'string' && value !== '')
    ? formatCurrency(Number(value))
    : null;
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** Título, detalle y tipo de cada evento de `order_timeline`. */
export function describeEvent(
  e: TimelineEvent,
  /** Folio de la venta que se cobra al entregar: en la bitácora llega como `credito`. */
  onDeliveryFolio: string | null = null,
): {
  title: string;
  detail: string | null;
  kind: TimelineKind;
} {
  const m = e.metadata;
  switch (e.action) {
    case 'cotizacion.creada':
      return {
        title: `Cotización ${text(m.folio) ?? ''} creada`,
        detail: money(m.total),
        kind: 'quote',
      };
    case 'cotizacion.pedida':
      return {
        title: `Pedido ${text(m.folio) ?? ''} levantado`,
        detail: money(m.total),
        kind: 'quote',
      };
    case 'cotizacion.editada':
      return { title: 'Cotización editada', detail: money(m.total), kind: 'quote' };
    case 'cotizacion.enviada':
      return { title: 'Cotización enviada al cliente', detail: null, kind: 'quote' };
    case 'cotizacion.aceptada':
      return {
        title: 'Aceptada por el cliente desde su link',
        detail: text(m.notes) ? `«${text(m.notes)}»` : null,
        kind: 'quote',
      };
    case 'cotizacion.convertida':
      return {
        title: `Confirmada como venta ${text(m.sale_folio) ?? ''}`,
        detail: money(m.total),
        kind: 'sale',
      };
    case 'cotizacion.perdida': {
      const reason = text(m.reason);
      return {
        title: 'Marcada como perdida',
        detail:
          [isLostReason(reason) ? LOST_REASON_LABEL[reason] : null, text(m.notes)]
            .filter(Boolean)
            .join(' · ') || null,
        kind: 'problem',
      };
    }
    case 'cotizacion.reabierta':
      return { title: 'Cotización reabierta', detail: null, kind: 'quote' };
    case 'venta.registrada': {
      const method = text(m.payment_method) as SalePaymentMethod | null;
      const onDelivery = onDeliveryFolio !== null && text(m.folio) === onDeliveryFolio;
      return {
        title: `Venta ${text(m.folio) ?? ''} registrada`,
        detail:
          [
            money(m.total),
            onDelivery
              ? 'se cobra al entregar'
              : method && method in SALE_PAYMENT_METHOD_LABEL
                ? SALE_PAYMENT_METHOD_LABEL[method].toLowerCase()
                : null,
            m.delivery_kind === 'domicilio' && !onDelivery ? 'a domicilio' : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        kind: 'sale',
      };
    }
    case 'venta.modificada':
      return {
        title: 'Venta modificada',
        detail:
          m.previous_total !== undefined
            ? `${money(m.previous_total)} → ${money(m.total)}`
            : money(m.total),
        kind: 'sale',
      };
    case 'venta.cancelada':
      return {
        title: `Venta ${text(m.folio) ?? ''} cancelada`,
        detail: text(m.reason),
        kind: 'problem',
      };
    case 'cobranza.reprogramada':
      return {
        title:
          m.installments === 1 && text(m.due_date)
            ? `Vencimiento cambiado al ${shortDate(String(m.due_date))}`
            : 'Plan de pagos reprogramado',
        detail: text(m.reason),
        kind: 'payment',
      };
    case 'cobranza.abono':
      return {
        title: `Abono de ${money(m.amount) ?? ''}`,
        detail: m.balance !== undefined ? `Saldo ${money(m.balance)}` : null,
        kind: 'payment',
      };
    case 'entrega.en_camino':
      return { title: 'Salió a entregar', detail: text(m.vehicle), kind: 'delivery' };
    case 'entrega.marcada':
      return {
        title: 'Entregada',
        detail:
          [
            text(m.received_by) ? `Recibió ${text(m.received_by)}` : null,
            money(m.amount) ? `cobró ${money(m.amount)}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || text(m.vehicle),
        kind: 'delivery',
      };
    case 'entrega.no_entregada':
      return { title: 'No se pudo entregar', detail: text(m.reason), kind: 'problem' };
    case 'entrega.desmarcada':
      return { title: 'Entrega desmarcada', detail: null, kind: 'delivery' };
    case 'entrega.reprogramada':
      return {
        title: `Entrega reprogramada${text(m.delivery_date) ? ` al ${shortDate(String(m.delivery_date))}` : ''}`,
        detail: [text(m.vehicle), text(m.reason)].filter(Boolean).join(' · ') || null,
        kind: 'delivery',
      };
    case 'entrega.modificada':
      return { title: 'Entrega modificada', detail: text(m.vehicle), kind: 'delivery' };
    case 'entrega.asignada':
      return {
        title: `Repartidor asignado: ${text(m.driver) ?? text(m.vehicle) ?? ''}`,
        detail:
          [
            text(m.driver) ? text(m.vehicle) : null,
            text(m.delivery_date) ? `para el ${shortDate(String(m.delivery_date))}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        kind: 'delivery',
      };
    case 'entrega.desasignada':
      return { title: 'Regresó a Por asignar', detail: null, kind: 'delivery' };
    case 'venta.factura_pedida':
      return { title: 'Pidió factura', detail: null, kind: 'sale' };
    case 'venta.factura_quitada':
      return { title: 'Ya no pide factura', detail: null, kind: 'sale' };
    case 'venta.facturada': {
      const others = Number(m.sales) - 1;
      return {
        title: `Factura ${text(m.invoice) ?? ''} registrada`,
        detail:
          [
            money(m.invoice_total),
            others > 0 ? `con ${others} ${others === 1 ? 'pedido más' : 'pedidos más'}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        kind: 'sale',
      };
    }
    case 'venta.factura_cancelada': {
      const reason = text(m.cancel_reason);
      return {
        title: `Factura ${text(m.invoice) ?? ''} cancelada`,
        detail:
          [isCancelReason(reason) ? CANCEL_REASON_LABEL[reason] : null, text(m.notes)]
            .filter(Boolean)
            .join(' · ') || null,
        kind: 'problem',
      };
    }
    default:
      return {
        title: e.action.replace(/[._]/g, ' '),
        detail: null,
        kind: e.entity === 'quote' ? 'quote' : 'sale',
      };
  }
}

/**
 * Al confirmar desde la nota quedan «Confirmada como venta» y «Venta
 * registrada» con segundos de diferencia: se muestra solo la venta.
 */
export function collapseTimeline(events: TimelineEvent[]): TimelineEvent[] {
  return events.filter((e) => {
    if (e.action !== 'cotizacion.convertida') return true;
    const at = Date.parse(e.at);
    return !events.some(
      (o) =>
        o.action === 'venta.registrada' &&
        o.metadata.folio === e.metadata.sale_folio &&
        Math.abs(Date.parse(o.at) - at) < 10_000,
    );
  });
}
