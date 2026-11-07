/**
 * Facturas (0035): control sin timbrar. Tipos y reglas compartidos por la
 * bandeja, las fichas, la nota y el Inicio. La factura se hace fuera (portal
 * del SAT, contador u otro sistema) y aquí se registra con su folio fiscal.
 */

import {
  isCancelReason,
  isPaymentMethodCode,
  type CancelReason,
  type PaymentMethodCode,
} from '@/lib/invoices/sat';

export const INVOICE_BUCKET = 'facturas';

/** Datos fiscales del cliente (0035), como vienen en su constancia. */
export type TaxData = {
  rfc: string | null;
  /** Razón social. */
  taxName: string | null;
  taxRegime: string | null;
  taxPostalCode: string | null;
  cfdiUse: string | null;
  /** Siempre pide factura: sus cotizaciones nuevas llegan con la casilla marcada. */
  alwaysInvoice: boolean;
};

export const EMPTY_TAX_DATA: TaxData = {
  rfc: null,
  taxName: null,
  taxRegime: null,
  taxPostalCode: null,
  cfdiUse: null,
  alwaysInvoice: false,
};

/** Lo que le falta al cliente para hacerle factura, en palabras. El uso del CFDI se decide al facturar. */
export function taxDataMissing(tax: TaxData | null | undefined): string[] {
  const t = tax ?? EMPTY_TAX_DATA;
  return [
    !t.taxName && 'razón social',
    !t.rfc && 'RFC',
    !t.taxRegime && 'régimen',
    !t.taxPostalCode && 'código postal fiscal',
  ].filter((x): x is string => Boolean(x));
}

/** «a, b y c». */
export function joinWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** Estado de la factura de un pedido en la vista `orders` (solo con venta). */
export type OrderInvoiceStatus = 'por_facturar' | 'facturada' | 'por_corregir';

export function isOrderInvoiceStatus(
  value: string | null | undefined,
): value is OrderInvoiceStatus {
  return value === 'por_facturar' || value === 'facturada' || value === 'por_corregir';
}

export const ORDER_INVOICE_LABEL: Record<OrderInvoiceStatus, string> = {
  por_facturar: 'por facturar',
  facturada: 'facturada',
  por_corregir: 'factura por corregir',
};

export type InvoiceStatus = 'vigente' | 'cancelada';

/** Por qué una factura vigente ya no cuadra con sus pedidos. */
export type InvoiceAttention = 'venta_cancelada' | 'total_cambio';

export type InvoiceSaleLink = {
  id: string;
  folio: string;
  date: string;
  /** Total de hoy. */
  total: number;
  /** Total con el que se facturó. */
  amount: number;
  cancelled: boolean;
};

export type InvoiceRow = {
  id: string;
  fiscalUuid: string;
  series: string | null;
  number: string | null;
  /** «A-101» o, sin serie ni folio, el principio del folio fiscal. */
  label: string;
  /** YYYY-MM-DD. */
  issuedOn: string;
  total: number;
  paymentMethod: PaymentMethodCode | null;
  paymentForm: string | null;
  cfdiUse: string | null;
  receiverRfc: string | null;
  receiverName: string | null;
  xmlPath: string | null;
  pdfPath: string | null;
  notes: string | null;
  status: InvoiceStatus;
  cancelReason: CancelReason | null;
  cancelNotes: string | null;
  cancelledAt: string | null;
  cancelledBy: { id: string; fullName: string } | null;
  createdAt: string;
  user: { id: string; fullName: string } | null;
  customer: { id: string; name: string; rfc: string | null; taxName: string | null };
  sales: InvoiceSaleLink[];
  attention: InvoiceAttention | null;
};

/** Lo que el Inicio dice de Facturas: cuánto falta facturar y qué no cuadra. */
export type InvoiceSummary = {
  pending: number;
  pendingTotal: number;
  /** YYYY-MM-DD del pedido por facturar más viejo. */
  oldest: string | null;
  attention: number;
};

/** La factura vigente de una venta, como la lee su ficha. */
export type SaleInvoice = {
  id: string;
  label: string;
  fiscalUuid: string;
  issuedOn: string;
  total: number;
  paymentMethod: PaymentMethodCode | null;
  hasPdf: boolean;
  hasXml: boolean;
  /** Total con el que se facturó ESTA venta; null si no se pudo leer. */
  amount: number | null;
};

export function invoiceLabel(v: {
  series: string | null;
  number: string | null;
  fiscalUuid: string;
}): string {
  const folio = [v.series, v.number].filter(Boolean).join('-');
  return folio || v.fiscalUuid.slice(0, 8);
}

export function invoiceAttentionOf(
  status: InvoiceStatus,
  sales: Pick<InvoiceSaleLink, 'total' | 'amount' | 'cancelled'>[],
): InvoiceAttention | null {
  if (status !== 'vigente') return null;
  if (sales.some((s) => s.cancelled)) return 'venta_cancelada';
  if (sales.some((s) => Math.abs(s.total - s.amount) > 0.005)) return 'total_cambio';
  return null;
}

/** Explica a quien factura qué pasó y qué hacer. */
export function attentionText(invoice: Pick<InvoiceRow, 'sales' | 'attention'>): string | null {
  if (invoice.attention === 'venta_cancelada') {
    const folios = invoice.sales.filter((s) => s.cancelled).map((s) => s.folio);
    return `${joinWords(folios)} se ${folios.length === 1 ? 'canceló' : 'cancelaron'} después de facturar: cancela la factura en el SAT y regístralo aquí.`;
  }
  if (invoice.attention === 'total_cambio') {
    const changed = invoice.sales.filter(
      (s) => !s.cancelled && Math.abs(s.total - s.amount) > 0.005,
    );
    return `${joinWords(changed.map((s) => s.folio))} cambió de total después de facturar: sustituye la factura (cancélala con el motivo 01 y registra la nueva).`;
  }
  return null;
}

/** Mapeo de los textos de la base a los tipos de la app. */
export function toPaymentMethodCode(value: string | null): PaymentMethodCode | null {
  return isPaymentMethodCode(value) ? value : null;
}

export function toCancelReason(value: string | null): CancelReason | null {
  return isCancelReason(value) ? value : null;
}

/** Forma de pago del SAT que corresponde a cómo se cobró en la app. */
const FORM_BY_METHOD: Record<string, string> = {
  efectivo: '01',
  transferencia: '03',
  tarjeta: '04',
};

/**
 * Lo que propone la app para la factura de uno o varios pedidos: PUE con la
 * forma en que se cobró si ya están pagados; si queda saldo, PPD con «99 Por
 * definir» (y cada pago lleva después su complemento).
 */
export function suggestedInvoiceTerms(
  sales: {
    balance: number;
    payments: { kind: string; amount: number; method: string | null; voidedAt: string | null }[];
  }[],
): { paymentMethod: PaymentMethodCode; paymentForm: string } {
  if (sales.some((s) => s.balance > 0.005)) return { paymentMethod: 'PPD', paymentForm: '99' };
  const byMethod = new Map<string, number>();
  for (const sale of sales) {
    for (const p of sale.payments) {
      if (p.voidedAt || p.kind === 'devolucion' || !p.method) continue;
      byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount);
    }
  }
  const main = [...byMethod.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { paymentMethod: 'PUE', paymentForm: (main && FORM_BY_METHOD[main]) ?? '99' };
}

/** Archivos de la factura en Storage: `factura/<cliente>/<folio fiscal>-<al azar>.<ext>`. */
export const INVOICE_FILE_TYPES = {
  pdf: {
    mime: 'application/pdf',
    ext: 'pdf',
    label: 'PDF',
    maxBytes: 2.5 * 1024 * 1024,
    maxLabel: '2.5 MB',
  },
  xml: {
    mime: 'application/xml',
    ext: 'xml',
    label: 'XML',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
  },
} as const;
export type InvoiceFileKind = keyof typeof INVOICE_FILE_TYPES;

/** Por qué no sirve el archivo; null si sirve. El tipo se decide por la extensión (Windows no siempre lo manda). */
export function invoiceFileProblem(
  kind: InvoiceFileKind,
  file: { name: string; size: number },
): string | null {
  const spec = INVOICE_FILE_TYPES[kind];
  if (!file.name.toLowerCase().endsWith(`.${spec.ext}`)) return `Elige un archivo .${spec.ext}.`;
  if (file.size === 0) return `El ${spec.label} está vacío.`;
  if (file.size > spec.maxBytes) return `El ${spec.label} pesa más de ${spec.maxLabel}.`;
  return null;
}
