/**
 * Ventas y cuentas por cobrar: tipos y helpers compartidos por servidor y
 * cliente (sin dependencias de servidor; las consultas viven en `queries.ts`).
 */

import type { MoneyMethod } from '@/lib/finance/money';
import { formatCurrency } from '@/lib/i18n/formatters';
import type { PriceSource } from '@/lib/finance/pricing';
import type { SaleInvoice, TaxData } from '@/lib/invoices/model';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import type { Database } from '@/types/database';

export type SalePaymentStatus = Database['public']['Enums']['sale_payment_status'];
export type SaleStatus = Database['public']['Enums']['sale_status'];
export type DeliveryKind = Database['public']['Enums']['delivery_kind'];

export const DELIVERY_KIND_LABEL: Record<DeliveryKind, string> = {
  mostrador: 'Se la lleva',
  domicilio: 'A domicilio',
};
export type DeliveryStatus = Database['public']['Enums']['delivery_status'];

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  por_entregar: 'Por entregar',
  en_camino: 'En camino',
  entregada: 'Entregada',
  no_entregada: 'No entregada',
};

/**
 * Nombre de una venta que se dejó por cobrar sin crédito (`pendingPayment`):
 * al entregar (lo cobra el repartidor) o, en las de mostrador de antes del
 * 14/10/2026, pago pendiente.
 */
export function pendingPaymentLabel(kind: DeliveryKind): string {
  return kind === 'domicilio' ? 'Al entregar' : 'Pago pendiente';
}

/** Cómo se entrega una venta: en mostrador (entregada al registrarla) o a domicilio. */
export type SaleDelivery = {
  kind: DeliveryKind;
  status: DeliveryStatus;
  vehicle: { id: string; name: string } | null;
  /** YYYY-MM-DD; solo a domicilio. */
  date: string | null;
  address: string | null;
  references: string | null;
  location: string | null;
  deliveredAt: string | null;
  deliveredBy: string | null;
};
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

/** Un pago del plan (`sale_installments`), en orden. */
export type SaleInstallment = {
  seq: number;
  /** YYYY-MM-DD. */
  dueDate: string;
  amount: number;
};

export type SaleRow = {
  id: string;
  folio: string;
  /** YYYY-MM-DD. */
  date: string;
  status: SaleStatus;
  paymentMethod: SalePaymentMethod;
  paymentStatus: SalePaymentStatus;
  customer: {
    id: string;
    name: string;
    contactName: string | null;
    phone: string | null;
    creditDays: number;
    /** Datos fiscales (0035), para facturarle. */
    tax: TaxData;
  };
  warehouse: { id: string; name: string };
  delivery: SaleDelivery;
  /** El cliente pidió factura de este pedido (0035). */
  requiresInvoice: boolean;
  /** Su factura vigente; null = sin facturar. */
  invoice: SaleInvoice | null;
  zone: { id: string; name: string } | null;
  globalDiscount: number;
  subtotal: number;
  total: number;
  paidAmount: number;
  balance: number;
  /** Vencimiento (ventas a crédito; en un plan viejo de varias fechas, la última). */
  dueDate: string | null;
  /**
   * Contra entrega: no se cobró al vender y el repartidor cobra el total al
   * entregar. Vence el día de la venta (antes se llamaba «pago pendiente»).
   */
  pendingPayment: boolean;
  /**
   * Pagos de la venta a crédito: uno, el vencimiento. Las ventas de antes del
   * 14/10/2026 pueden traer un plan de varias fechas. Vacío en contado.
   */
  installments: SaleInstallment[];
  /** Retained even when the quote itself is hidden by its read permissions. */
  quoteId: string | null;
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
  vencido: 'Atrasado',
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

export type InstallmentState = 'pagado' | 'parcial' | 'atrasado' | 'pendiente';

export type PlanProgress = {
  count: number;
  /** Pagos cubiertos por completo con lo pagado (acumulado, en orden). */
  done: number;
  /** Primer pago sin cubrir y lo que falta de él. */
  nextDueDate: string | null;
  nextDueAmount: number;
  /** Lo que ya debía estar pagado y no lo está. */
  overdueAmount: number;
  /** Días desde el pago sin cubrir más viejo que ya pasó. */
  daysLate: number;
  rows: (SaleInstallment & { covered: number; state: InstallmentState })[];
};

function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000);
}

/**
 * Espejo de la vista `receivables`: lo pagado cubre los pagos del plan en
 * orden; uno está completo cuando el acumulado lo alcanza y atrasado si su
 * fecha ya pasó sin cubrirse.
 */
export function planProgress(
  sale: Pick<SaleRow, 'installments' | 'paidAmount' | 'balance'>,
  today: string,
): PlanProgress {
  let cum = 0;
  let dueByToday = 0;
  let firstLate: string | null = null;
  let next: { date: string; amount: number } | null = null;
  const rows = sale.installments.map((i) => {
    const before = cum;
    cum = Math.round((cum + i.amount) * 100) / 100;
    if (i.dueDate < today) dueByToday += i.amount;
    const covered = Math.min(Math.max(sale.paidAmount - before, 0), i.amount);
    const full = cum <= sale.paidAmount;
    if (!full && next === null) next = { date: i.dueDate, amount: cum - sale.paidAmount };
    if (!full && i.dueDate < today && firstLate === null) firstLate = i.dueDate;
    const state: InstallmentState = full
      ? 'pagado'
      : i.dueDate < today
        ? 'atrasado'
        : covered > 0
          ? 'parcial'
          : 'pendiente';
    return { ...i, covered: Math.round(covered * 100) / 100, state };
  });
  const open = sale.balance > 0;
  const nextDue = next as { date: string; amount: number } | null;
  return {
    count: rows.length,
    done: rows.filter((r) => r.state === 'pagado').length,
    nextDueDate: nextDue?.date ?? null,
    nextDueAmount: nextDue ? Math.round(nextDue.amount * 100) / 100 : 0,
    overdueAmount: Math.max(Math.round((dueByToday - sale.paidAmount) * 100) / 100, 0),
    daysLate: open && firstLate ? daysBetween(firstLate, today) : 0,
    rows,
  };
}

/** Espejo de la vista `receivables` para una venta ya cargada. */
export function receivableStatusOf(
  sale: Pick<SaleRow, 'balance' | 'paidAmount' | 'installments'>,
  today: string,
): ReceivableStatus {
  if (sale.balance <= 0) return 'pagado';
  if (planProgress(sale, today).overdueAmount > 0) return 'vencido';
  return sale.paidAmount > 0 ? 'abonado' : 'pendiente';
}

/** Por qué una venta que deja saldo pide confirmación (`ventas.exceder_credito`). */
export type CreditReason = 'overdue' | 'limit' | 'terms';

export type CreditConfirm = {
  status: 'confirm_credit';
  reasons: CreditReason[];
  limit: number;
  available: number;
  owed: number;
  overdue: number;
  overdueDays: number;
  creditDays: number;
  days: number;
};

/** Texto del modal de confirmación: una frase por motivo. */
export function creditConfirmText(o: CreditConfirm): string {
  const parts: string[] = [];
  if (o.reasons.includes('overdue')) {
    parts.push(
      `Tiene ${formatCurrency(o.overdue)} atrasados (${o.overdueDays} ${o.overdueDays === 1 ? 'día' : 'días'}).`,
    );
  }
  if (o.reasons.includes('limit')) {
    parts.push(
      `Le quedan ${formatCurrency(o.available)} de ${formatCurrency(o.limit)} de crédito y esta venta deja ${formatCurrency(o.owed)} por cobrar.`,
    );
  }
  if (o.reasons.includes('terms')) {
    parts.push(`El vencimiento queda a ${o.days} días y su crédito es de ${o.creditDays}.`);
  }
  return parts.join(' ');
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
  installmentsCount: number;
  installmentsDone: number;
  nextDueDate: string | null;
  overdueAmount: number;
  pendingPayment: boolean;
};

/** Saldo de un cliente para el aviso de límite de crédito. */
export type CustomerCredit = {
  customerId: string;
  balance: number;
  overdueBalance: number;
};

/** Crédito del cliente al confirmar una venta (`customer_balances`). */
export type NoteCustomerCredit = {
  limit: number;
  days: number;
  balance: number;
  /** Lo que ya debía estar pagado y no lo está. */
  overdue: number;
  /** Días del atraso más viejo. */
  overdueDays: number;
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
