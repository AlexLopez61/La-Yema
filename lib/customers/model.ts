/**
 * Piezas de clientes compartidas por servidor y cliente (las consultas viven
 * en `queries.ts`, que es `server-only`).
 */

import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { CustomerMetrics } from '@/lib/locations/model';
import type { ReceivableRow } from '@/lib/sales/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

export type { CustomerMetrics } from '@/lib/locations/model';

/** Bucket privado de la 0020: `cliente/<id>/imagen-<uuid>.jpg`. */
export const CUSTOMER_BUCKET = 'clientes';

// ---------------------------------------------------------------------------
// Vistas de la lista (`?vista=`), con las cifras de `customer_map_metrics`
// ---------------------------------------------------------------------------

/** Días sin comprar a partir de los cuales un cliente «dejó de comprar». */
export const DORMANT_DAYS = 30;

export const CUSTOMER_VIEWS = ['saldo', 'atrasados', 'sin-compra'] as const;
export type CustomerView = (typeof CUSTOMER_VIEWS)[number];

export const CUSTOMER_VIEW_LABEL: Record<CustomerView, string> = {
  saldo: 'Con saldo',
  atrasados: 'Atrasados',
  'sin-compra': 'Dejaron de comprar',
};

export const CUSTOMER_VIEW_HINT: Record<CustomerView, string> = {
  saldo: 'Los que te deben, el que más debe primero.',
  atrasados: 'Con pagos vencidos, el que más debe vencido primero.',
  'sin-compra': `Ya te compraron y llevan más de ${DORMANT_DAYS} días sin comprar; el que lleva más tiempo primero.`,
};

export function isCustomerView(value: unknown): value is CustomerView {
  return typeof value === 'string' && (CUSTOMER_VIEWS as readonly string[]).includes(value);
}

const NO_METRICS: CustomerMetrics = {
  amount: 0,
  salesCount: 0,
  lastDate: null,
  balance: 0,
  overdue: 0,
};

export function metricsOf(
  metrics: Record<string, CustomerMetrics> | null,
  customerId: string,
): CustomerMetrics {
  return metrics?.[customerId] ?? NO_METRICS;
}

/** Última compra hace más de `DORMANT_DAYS` días (los que nunca han comprado no cuentan). */
export function isDormant(m: CustomerMetrics, today: string): boolean {
  if (!m.lastDate) return false;
  return m.lastDate < toIsoDate(addDays(parseIsoDate(today), -DORMANT_DAYS));
}

export function matchesCustomerView(view: CustomerView, m: CustomerMetrics, today: string) {
  if (view === 'saldo') return m.balance > 0;
  if (view === 'atrasados') return m.overdue > 0;
  return isDormant(m, today);
}

/** Orden que sirve en cada vista; sin vista se queda el de la lista (por nombre). */
export function compareForView(view: CustomerView, a: CustomerMetrics, b: CustomerMetrics): number {
  if (view === 'saldo') return b.balance - a.balance;
  if (view === 'atrasados') return b.overdue - a.overdue;
  return (a.lastDate ?? '').localeCompare(b.lastDate ?? '');
}

/** Días entre una fecha (YYYY-MM-DD) y hoy. */
export function daysSince(date: string, today: string): number {
  return Math.round((parseIsoDate(today).getTime() - parseIsoDate(date).getTime()) / 86_400_000);
}

/** «hoy», «ayer» o «hace 8 días». */
export function agoLabel(date: string, today: string): string {
  const days = daysSince(date, today);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  return `hace ${days} días`;
}

// ---------------------------------------------------------------------------
// Lo que debe
// ---------------------------------------------------------------------------

function daysText(n: number): string {
  return `${n} ${n === 1 ? 'día' : 'días'}`;
}

/**
 * Cuándo toca pagar una cuenta: «venció el 26/09/2026 · 33 días», «por cobrar
 * desde el 07/10/2026 · 22 días» (contra entrega) o «vence el 05/11/2026».
 */
export function receivableDue(r: ReceivableRow): { text: string; late: boolean } {
  const when = r.nextDueDate ?? r.dueDate;
  const late = r.daysLate > 0;
  if (r.pendingPayment) {
    return {
      text: `por cobrar desde el ${formatDate(when ?? r.date)}${late ? ` · ${daysText(r.daysLate)}` : ''}`,
      late,
    };
  }
  if (!when) return { text: `del ${formatDate(r.date)}`, late: false };
  return late
    ? { text: `venció el ${formatDate(when)} · ${daysText(r.daysLate)}`, late }
    : { text: `vence el ${formatDate(when)}`, late };
}

/**
 * WhatsApp ya escrito con lo vencido: un renglón por venta con su monto y
 * desde cuándo, y el total. null si no hay nada vencido.
 */
export function overdueReminder(
  customer: { name: string; contactName: string | null },
  receivables: ReceivableRow[],
): string | null {
  const late = receivables.filter((r) => r.daysLate > 0 && r.overdueAmount > 0);
  if (late.length === 0) return null;
  const total = late.reduce((sum, r) => sum + r.overdueAmount, 0);
  const lines = late.map((r) => {
    const when = r.nextDueDate ?? r.dueDate ?? r.date;
    return `• ${r.folio}: ${formatCurrency(r.overdueAmount)} (${r.pendingPayment ? 'desde el' : 'venció el'} ${formatDate(when)})`;
  });
  return [
    `Hola, ${customer.contactName ?? customer.name}. Le escribimos de Doña Huevos.`,
    `Tiene ${formatCurrency(total)} vencidos:`,
    ...lines,
    '¿Nos ayuda a ponerse al corriente? Quedamos atentos. ¡Gracias!',
  ].join('\n');
}
