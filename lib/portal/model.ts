/**
 * Portal de vendedores (0027): tipos y reglas que comparten servidor y
 * cliente. El vendedor atiende a cualquier cliente: ve su saldo, sus pedidos y
 * si alcanza o no cada presentación (nunca cuánto ni a qué costo), y le
 * levanta cotizaciones o pedidos que la oficina confirma en Pedidos.
 */

import type { CustomerAddress } from '@/lib/customers/addresses';
import type { PriceSource } from '@/lib/finance/pricing';
import {
  orderPill,
  shortDate,
  type OrderPill,
  type OrderRow,
  type OrderStage,
} from '@/lib/orders/model';
import type { QuoteStatus, SalePaymentMethod } from '@/lib/quotes/model';
import type { DeliveryKind, DeliveryStatus } from '@/lib/sales/model';

/** Un renglón del directorio del portal. */
export type PortalCustomer = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  address: string | null;
  mapsUrl: string | null;
  zone: { id: string; name: string } | null;
  typeName: string;
  imageUrl: string | null;
  creditLimit: number;
  creditDays: number;
  balance: number;
  overdue: number;
  lastSaleDate: string | null;
  /** Pedidos del portal que esperan confirmación: para no levantarlo dos veces. */
  pendingOrders: number;
};

export type PortalPresentation = {
  id: string;
  name: string;
  factor: number;
  /** La foto de la presentación, la suya; null = sin foto (no toma la del producto). */
  imageUrl: string | null;
  isDefault: boolean;
  /** El precio de ESTE cliente (`resolve_price`); sin cliente, el de lista. */
  price: number;
  source: PriceSource;
  /** Alcanza para al menos una en las bodegas. Nunca cuánto hay. */
  available: boolean;
};

export type PortalProduct = {
  id: string;
  name: string;
  baseUnit: string;
  imageUrl: string | null;
  presentations: PortalPresentation[];
};

/** Un pedido como en Pedidos, más el token de la página pública de su cotización. */
export type PortalOrder = OrderRow & { publicToken: string | null };

export type PortalReceivable = {
  saleId: string;
  quoteId: string | null;
  folio: string;
  date: string;
  total: number;
  paidAmount: number;
  balance: number;
  dueDate: string | null;
  nextDueDate: string | null;
  overdueAmount: number;
  daysLate: number;
  pendingPayment: boolean;
};

export type PortalCustomerInfo = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  postalCode: string | null;
  mapsUrl: string | null;
  zone: { id: string; name: string } | null;
  typeName: string;
  branch: string | null;
  imageUrl: string | null;
  isActive: boolean;
  creditLimit: number;
  creditDays: number;
  createdAt: string;
};

export type PortalCustomerDetail = {
  customer: PortalCustomerInfo;
  balance: number;
  overdue: number;
  receivables: PortalReceivable[];
  addresses: CustomerAddress[];
  /** Los suyos y los de la oficina, los abiertos primero (hasta 30). */
  orders: PortalOrder[];
};

export type PortalOrderLine = {
  presentationId: string;
  productName: string;
  presentationName: string;
  baseUnit: string;
  factor: number;
  qty: number;
  unitPrice: number;
  lineDiscountPct: number;
  subtotal: number;
  imageUrl: string | null;
};

export type PortalOrderDetail = {
  order: PortalOrder;
  /** Los de la venta si ya se confirmó; si no, los de la cotización. */
  lines: PortalOrderLine[];
  quote: {
    id: string;
    folio: string;
    status: QuoteStatus;
    date: string;
    validUntil: string;
    publicToken: string;
    notes: string | null;
    proposedPayment: SalePaymentMethod | null;
    subtotal: number;
    globalDiscount: number;
    total: number;
    delivery: {
      kind: DeliveryKind | null;
      date: string | null;
      addressId: string | null;
      zoneId: string | null;
      address: string | null;
      references: string | null;
      location: string | null;
    };
    orderedAt: string | null;
    /** La levantó quien la está viendo. */
    mine: boolean;
    /** Suya, abierta y sin confirmar: la puede editar o cancelar. */
    editable: boolean;
  } | null;
  sale: {
    id: string;
    folio: string;
    date: string;
    cancelled: boolean;
    subtotal: number;
    globalDiscount: number;
    total: number;
    paidAmount: number;
    paymentMethod: SalePaymentMethod | null;
    pendingPayment: boolean;
    dueDate: string | null;
    delivery: {
      kind: DeliveryKind | null;
      status: DeliveryStatus | null;
      date: string | null;
      deliveredAt: string | null;
      receivedBy: string | null;
      address: string | null;
      references: string | null;
      location: string | null;
    };
    notes: string | null;
  } | null;
};

/** Lo que la captura necesita al elegir un cliente, en una sola vuelta. */
export type PortalNoteContext = {
  customerId: string;
  /** El catálogo con el precio de ESTE cliente y si alcanza. */
  products: PortalProduct[];
  addresses: CustomerAddress[];
  credit: { limit: number; days: number; balance: number; overdue: number };
  /** Pedidos que esperan a la oficina: aviso para no levantarlo dos veces. */
  waiting: { folio: string; createdByName: string | null; total: number }[];
};

// --- Mis pedidos: vistas -------------------------------------------------------

export type PortalQueue = 'abiertos' | 'confirmar' | 'entregar' | 'todos';

export const PORTAL_QUEUES: PortalQueue[] = ['abiertos', 'confirmar', 'entregar', 'todos'];

export const PORTAL_QUEUE_LABEL: Record<PortalQueue, string> = {
  abiertos: 'Abiertos',
  confirmar: 'Por confirmar',
  entregar: 'Por entregar',
  todos: 'Todos',
};

export const PORTAL_QUEUE_HINT: Record<PortalQueue, string> = {
  abiertos: 'Cotizaciones sin respuesta, pedidos que espera la oficina y lo que falta entregar.',
  confirmar: 'Pedidos que mandaste y la oficina todavía no confirma.',
  entregar: 'Confirmados por la oficina que todavía no llegan al cliente.',
  todos: 'Todo lo que levantaste en el periodo, incluidos los entregados y los cancelados.',
};

const OPEN: OrderStage[] = ['cotizacion', 'pedido', 'confirmado', 'por_entregar'];

export function isPortalQueue(value: string | null | undefined): value is PortalQueue {
  return typeof value === 'string' && (PORTAL_QUEUES as string[]).includes(value);
}

export function portalQueueUsesPeriod(queue: PortalQueue): boolean {
  return queue === 'todos';
}

export function inPortalQueue(
  o: OrderRow,
  queue: PortalQueue,
  period: { from: string; to: string },
): boolean {
  switch (queue) {
    case 'abiertos':
      return OPEN.includes(o.stage);
    case 'confirmar':
      return o.stage === 'pedido';
    case 'entregar':
      return o.stage === 'confirmado' || o.stage === 'por_entregar';
    case 'todos':
      return o.date >= period.from && o.date <= period.to;
  }
}

/**
 * El estado del pedido en palabras del vendedor: lo que en Pedidos es un
 * «Pedido» (llegó del portal), para él está «Por confirmar».
 */
export function portalOrderPill(o: OrderRow): OrderPill {
  if (o.stage === 'pedido') return { label: 'Por confirmar', tone: 'info' };
  if (o.stage === 'por_cobrar' || o.stage === 'cerrado') {
    return { label: 'Entregado', tone: 'success' };
  }
  return orderPill(o);
}

/** Etiqueta corta de la etapa para listas donde no hay un `OrderRow` completo. */
export const PORTAL_STAGE_LABEL: Record<OrderStage, string> = {
  cotizacion: 'Cotización',
  pedido: 'Por confirmar',
  vencida: 'Vencida',
  perdida: 'Perdida',
  confirmado: 'Confirmado',
  por_entregar: 'Por entregar',
  por_cobrar: 'Entregado',
  cerrado: 'Entregado',
  cancelado: 'Cancelado',
};

/** Lo que sigue, dicho al vendedor (en Pedidos se le dice a la oficina). */
export function portalNextStep(o: OrderRow, today: string, office = false): string | null {
  // `office`: quien también es la oficina (el Vendedor admin) convierte y
  // confirma él mismo, no lo manda a confirmar.
  switch (o.stage) {
    case 'cotizacion':
      return office
        ? 'Compártela: el cliente la acepta desde su link o, si te dice que sí, conviértela en pedido.'
        : 'Compártela: el cliente la acepta desde su link o, si te dice que sí, mándala como pedido.';
    case 'pedido':
      if (office) return 'Confírmalo con la forma de pago y la entrega.';
      return o.orderedSource === 'cliente'
        ? 'El cliente la aceptó desde su link: la oficina la confirma con la forma de pago y programa la entrega.'
        : 'La oficina lo confirma con la forma de pago y programa la entrega.';
    case 'vencida':
      return 'Ya venció: ábrela para renovarla con los precios de hoy.';
    case 'confirmado':
      return 'Confirmado por la oficina.';
    case 'por_entregar': {
      if (o.delivery.status === 'en_camino') return 'Va en camino con el cliente.';
      if (o.delivery.status === 'no_entregada') {
        return 'No se pudo entregar: la oficina lo reprograma.';
      }
      if (o.delivery.kind !== 'domicilio' || !o.delivery.date) return 'Falta entregarlo.';
      const day = shortDate(o.delivery.date);
      const where = o.delivery.vehicleName ? ` en ${o.delivery.vehicleName}` : '';
      if (o.delivery.date < today) return `Se debía entregar el ${day}${where}.`;
      if (o.delivery.date === today) return `Se entrega hoy${where}.`;
      return `Se entrega el ${day}${where}.`;
    }
    default:
      return null;
  }
}

/** Pedido o cotización, para títulos y botones. */
export function portalDocumentLabel(o: Pick<OrderRow, 'stage' | 'orderedAt'>): string {
  return o.orderedAt || (o.stage !== 'cotizacion' && o.stage !== 'vencida' && o.stage !== 'perdida')
    ? 'Pedido'
    : 'Cotización';
}
