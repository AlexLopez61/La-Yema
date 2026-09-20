/**
 * Ventas y cuentas por cobrar: tipos y helpers compartidos por servidor y
 * cliente (sin dependencias de servidor; las consultas viven en `queries.ts`).
 */

import type { MoneyMethod } from '@/lib/finance/money';
import type { PriceSource } from '@/lib/finance/pricing';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import type { Database } from '@/types/database';

export type SalePaymentStatus = Database['public']['Enums']['sale_payment_status'];
export type SaleStatus = Database['public']['Enums']['sale_status'];
export type PaymentKind = Database['public']['Enums']['payment_kind'];

export const SALE_PAYMENT_STATUSES: SalePaymentStatus[] = ['pagado', 'parcial', 'pendiente'];

export const SALE_PAYMENT_STATUS_LABEL: Record<SalePaymentStatus, string> = {
  pagado: 'Pagada',
  parcial: 'Pago parcial',
  pendiente: 'Pendiente',
};

export const SALE_PAYMENT_STATUS_TONE: Record<SalePaymentStatus, 'success' | 'info' | 'warning'> = {
  pagado: 'success',
  parcial: 'info',
  pendiente: 'warning',
};

export function isSalePaymentStatus(value: string | null | undefined): value is SalePaymentStatus {
  return typeof value === 'string' && (SALE_PAYMENT_STATUSES as string[]).includes(value);
}

export type SaleLineRow = {
  id: string;
  product: { id: string; name: string; baseUnit: string };
  presentation: { id: string; name: string };
  qty: number;
  factor: number;
  unitPrice: number;
  priceSource: PriceSource;
  lineDiscountPct: number;
  subtotal: number;
};

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  venta: 'Pago al vender',
  abono: 'Abono',
  devolucion: 'Devolución al cliente',
};

export type SalePaymentRow = {
  id: string;
  kind: PaymentKind;
  date: string;
  amount: number;
  method: MoneyMethod;
  notes: string | null;
  createdAt: string;
  user: { id: string; fullName: string } | null;
  /** Anulado: no suma en nada (error de captura corregido). */
  voidedAt: string | null;
  voidReason: string | null;
  /** Corte de caja que ya lo incluyó; null = todavía abierto. */
  cashClosingId: string | null;
};

/**
 * Cómo regresa el dinero de una venta cobrada (espejo de `return_sale_money`):
 * si ningún pago vigente está en un corte cerrado se ANULA (números limpios);
 * si alguno ya lo está, se DEVUELVE con un egreso y hay que elegir la forma.
 */
export type RefundMode = 'anulacion' | 'devolucion';

export function refundModeOf(
  payments: Pick<SalePaymentRow, 'voidedAt' | 'cashClosingId'>[],
): RefundMode {
  return payments.some((p) => p.voidedAt === null && p.cashClosingId !== null)
    ? 'devolucion'
    : 'anulacion';
}

/** Lo devuelto al cliente (renglones `devolucion` vigentes). */
export function refundedAmount(
  payments: Pick<SalePaymentRow, 'kind' | 'voidedAt' | 'amount'>[],
): number {
  return payments
    .filter((p) => p.kind === 'devolucion' && p.voidedAt === null)
    .reduce((sum, p) => sum + p.amount, 0);
}

export type SaleRow = {
  id: string;
  folio: string;
  /** YYYY-MM-DD. */
  date: string;
  status: SaleStatus;
  paymentMethod: SalePaymentMethod;
  paymentStatus: SalePaymentStatus;
  customer: { id: string; name: string; businessName: string | null; phone: string | null };
  warehouse: { id: string; name: string };
  zone: { id: string; name: string } | null;
  globalDiscount: number;
  subtotal: number;
  total: number;
  paidAmount: number;
  balance: number;
  dueDate: string | null;
  quote: { id: string; folio: string } | null;
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  user: { id: string; fullName: string } | null;
  lines: SaleLineRow[];
  payments: SalePaymentRow[];
};

export const SALES_LIMIT = 500;

/** Estado de una cuenta por cobrar (vista `receivables`). */
export type ReceivableStatus = 'pendiente' | 'abonado' | 'pagado' | 'vencido';

export const RECEIVABLE_STATUS_LABEL: Record<ReceivableStatus, string> = {
  pendiente: 'Pendiente',
  abonado: 'Abonado',
  pagado: 'Pagado',
  vencido: 'Vencido',
};

export const RECEIVABLE_STATUS_TONE: Record<
  ReceivableStatus,
  'warning' | 'info' | 'success' | 'danger'
> = {
  pendiente: 'warning',
  abonado: 'info',
  pagado: 'success',
  vencido: 'danger',
};

export function isReceivableStatus(value: string | null | undefined): value is ReceivableStatus {
  return typeof value === 'string' && value in RECEIVABLE_STATUS_LABEL;
}

/** Espejo de la vista `receivables` para una venta ya cargada. */
export function receivableStatusOf(
  sale: Pick<SaleRow, 'balance' | 'paidAmount' | 'dueDate'>,
  today: string,
): ReceivableStatus {
  if (sale.balance <= 0) return 'pagado';
  if (sale.dueDate && sale.dueDate < today) return 'vencido';
  return sale.paidAmount > 0 ? 'abonado' : 'pendiente';
}

export type ReceivableRow = {
  saleId: string;
  folio: string;
  date: string;
  dueDate: string | null;
  customer: { id: string; name: string; phone: string | null };
  total: number;
  paidAmount: number;
  balance: number;
  daysLate: number;
  status: ReceivableStatus;
};

/** Saldo de un cliente para el aviso de límite de crédito. */
export type CustomerCredit = {
  customerId: string;
  balance: number;
  overdueBalance: number;
};

/** Lo que necesita el drawer «Registrar abono». */
export type PaymentTarget = {
  saleId: string;
  folio: string;
  customerName: string;
  total: number;
  paidAmount: number;
  balance: number;
};

/** Historial y adeudos de un cliente (tabs de su ficha). */
export type CustomerHistory = {
  balance: number;
  overdueBalance: number;
  receivables: ReceivableRow[];
  sales: {
    id: string;
    folio: string;
    date: string;
    total: number;
    status: SaleStatus;
    paymentStatus: SalePaymentStatus;
  }[];
  quotes: { id: string; folio: string; date: string; total: number }[];
  payments: {
    id: string;
    kind: PaymentKind;
    date: string;
    amount: number;
    method: MoneyMethod;
    saleFolio: string;
  }[];
};
