/**
 * Dinero: redondeo y formas de pago. Todo cálculo de montos de la app pasa
 * por `lib/finance/` (PLAN.md §2) para que pantalla, PDF y base coincidan.
 */

import type { Database } from '@/types/database';

/** Cómo se mueve el dinero (enum `money_method`). El crédito vive en la venta. */
export type MoneyMethod = Database['public']['Enums']['money_method'];

export const MONEY_METHODS: MoneyMethod[] = ['efectivo', 'transferencia', 'tarjeta'];

export const MONEY_METHOD_LABEL: Record<MoneyMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
};

/** Redondeo a centavos, igual que `round(x, 2)` en SQL para montos positivos. */
export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Subtotal de una línea: cantidad × precio unitario (columna generada en SQL). */
export function lineSubtotal(qty: number, unitPrice: number): number {
  if (!Number.isFinite(qty) || !Number.isFinite(unitPrice)) return 0;
  return roundMoney(qty * unitPrice);
}
