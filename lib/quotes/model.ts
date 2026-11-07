/**
 * Cotizaciones: tipos y helpers compartidos por servidor, cliente, PDF y
 * página pública (sin dependencias de servidor).
 */

import type { PriceSource } from '@/lib/finance/pricing';
import { isoDateEnMexico } from '@/lib/i18n/formatters';
import type { OrderedSource } from '@/lib/orders/model';
import type { Database } from '@/types/database';

export type QuoteStatus = Database['public']['Enums']['quote_status'];
export type SalePaymentMethod = Database['public']['Enums']['sale_payment_method'];

export const QUOTE_STATUSES: QuoteStatus[] = [
  'borrador',
  'enviada',
  'convertida',
  'vencida',
  'perdida',
];

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  borrador: 'Borrador',
  enviada: 'Enviada',
  convertida: 'Confirmada',
  vencida: 'Vencida',
  perdida: 'Perdida',
};

export const QUOTE_STATUS_TONE: Record<QuoteStatus, 'neutral' | 'info' | 'success' | 'warning'> = {
  borrador: 'neutral',
  enviada: 'info',
  convertida: 'success',
  vencida: 'warning',
  perdida: 'neutral',
};

/** Por qué no se concretó una cotización (`mark_quote_lost`). */
export const LOST_REASONS = [
  'precio',
  'otro_proveedor',
  'sin_existencia',
  'sin_respuesta',
  'otro',
] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export const LOST_REASON_LABEL: Record<LostReason, string> = {
  precio: 'Precio',
  otro_proveedor: 'Compró en otro lado',
  sin_existencia: 'No teníamos existencia',
  sin_respuesta: 'No respondió',
  otro: 'Otro',
};

export function isLostReason(value: string | null | undefined): value is LostReason {
  return typeof value === 'string' && (LOST_REASONS as readonly string[]).includes(value);
}

export function isQuoteStatus(value: string | null | undefined): value is QuoteStatus {
  return typeof value === 'string' && (QUOTE_STATUSES as string[]).includes(value);
}

export const SALE_PAYMENT_METHODS: SalePaymentMethod[] = [
  'efectivo',
  'transferencia',
  'tarjeta',
  'credito',
];

export const SALE_PAYMENT_METHOD_LABEL: Record<SalePaymentMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  credito: 'Crédito',
};

/** Días de vigencia por defecto de una cotización nueva (igual que `save_quote`). */
export const QUOTE_VALID_DAYS = 15;

/**
 * «Vencida» no se guarda: una cotización en borrador o enviada vence sola al
 * pasar `validUntil` (espejo de `quote_effective_status` en SQL).
 */
export function effectiveQuoteStatus(
  stored: QuoteStatus,
  validUntil: string,
  today: string,
): QuoteStatus {
  if ((stored === 'borrador' || stored === 'enviada') && validUntil < today) return 'vencida';
  return stored;
}

/**
 * El cliente dijo que sí (desde su link o con un vendedor) dentro de la
 * vigencia: se confirma con sus precios aunque ya haya vencido (espejo de
 * `convert_quote_to_sale`, 0028).
 */
export function acceptedInTime(quote: Pick<QuoteRow, 'orderedAt' | 'validUntil'>): boolean {
  return quote.orderedAt !== null && isoDateEnMexico(quote.orderedAt) <= quote.validUntil;
}

export type QuoteLineRow = {
  id: string;
  product: { id: string; name: string; baseUnit: string };
  presentation: { id: string; name: string };
  qty: number;
  unitPrice: number;
  priceSource: PriceSource;
  lineDiscountPct: number;
  subtotal: number;
};

export type QuoteDelivery = {
  /** null = no se eligió (cotizaciones de antes de la nota única). */
  kind: Database['public']['Enums']['delivery_kind'] | null;
  vehicle: { id: string; name: string } | null;
  /** YYYY-MM-DD. */
  date: string | null;
  /** Dirección guardada del cliente; sus datos van copiados en `address`. */
  addressId: string | null;
  zoneId: string | null;
};

export type QuoteRow = {
  id: string;
  folio: string;
  /** YYYY-MM-DD. */
  date: string;
  validUntil: string;
  /** Estado efectivo (ya con el vencimiento derivado). */
  status: QuoteStatus;
  customer: { id: string; name: string; contactName: string | null; phone: string | null };
  proposedPayment: SalePaymentMethod | null;
  globalDiscount: number;
  subtotal: number;
  total: number;
  location: string | null;
  address: string | null;
  deliveryReferences: string | null;
  delivery: QuoteDelivery;
  /** Solo en una perdida. */
  lost: { reason: LostReason; notes: string | null; at: string | null } | null;
  /** El cliente dijo que sí: desde su link o con un vendedor en el portal. */
  orderedAt: string | null;
  orderedSource: OrderedSource | null;
  /** Lo que escribió el cliente al aceptarla desde su link. */
  orderedNotes: string | null;
  notes: string | null;
  /** El cliente pidió factura de este pedido (0035). */
  requiresInvoice: boolean;
  publicToken: string;
  /** Venta en la que se convirtió. */
  saleId: string | null;
  createdAt: string;
  user: { id: string; fullName: string } | null;
  lines: QuoteLineRow[];
};

export const QUOTES_LIMIT = 300;

/** Lo que imprimen el PDF y la página pública (`get_public_quote`). */
export type PrintableQuote = {
  id: string;
  folio: string;
  date: string;
  validUntil: string;
  status: QuoteStatus;
  /** El cliente ya dijo que sí (una perdida no cuenta: para él sigue vigente). */
  acceptedAt: string | null;
  acceptedNotes: string | null;
  customer: { name: string; contactName: string | null; phone: string | null };
  seller: string | null;
  proposedPayment: SalePaymentMethod | null;
  globalDiscount: number;
  subtotal: number;
  total: number;
  location: string | null;
  address: string | null;
  deliveryReferences: string | null;
  notes: string | null;
  lines: {
    product: string;
    presentation: string;
    qty: number;
    unitPrice: number;
    lineDiscountPct: number;
    subtotal: number;
  }[];
};

export function toPrintable(quote: QuoteRow): PrintableQuote {
  const accepted = quote.status !== 'perdida' && quote.orderedAt !== null;
  return {
    id: quote.id,
    folio: quote.folio,
    date: quote.date,
    validUntil: quote.validUntil,
    status: quote.status,
    acceptedAt: accepted ? quote.orderedAt : null,
    acceptedNotes: accepted ? quote.orderedNotes : null,
    customer: {
      name: quote.customer.name,
      contactName: quote.customer.contactName,
      phone: quote.customer.phone,
    },
    seller: quote.user?.fullName ?? null,
    proposedPayment: quote.proposedPayment,
    globalDiscount: quote.globalDiscount,
    subtotal: quote.subtotal,
    total: quote.total,
    location: quote.location,
    address: quote.address,
    deliveryReferences: quote.deliveryReferences,
    notes: quote.notes,
    lines: quote.lines.map((l) => ({
      product: l.product.name,
      presentation: l.presentation.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      lineDiscountPct: l.lineDiscountPct,
      subtotal: l.subtotal,
    })),
  };
}
