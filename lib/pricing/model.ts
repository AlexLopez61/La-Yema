/**
 * Precios por cliente y ajuste de precios: tipos y cálculos compartidos por
 * servidor y cliente (sin dependencias de servidor; las consultas viven en
 * `queries.ts`).
 *
 * Cada cliente tiene su precio por presentación; sin él paga el precio de
 * lista (`general_price`). El costo es el `purchase_price` de la presentación:
 * lo mueven las compras, la edición del producto y el ajuste de precios, y
 * cada cambio queda en `presentation_cost_changes` hasta trasladarse.
 */

import { roundMoney } from '@/lib/finance/money';

/** Precio propio de un cliente para una presentación. */
export type CustomerPrice = {
  customerId: string;
  presentationId: string;
  price: number;
};

/** Presentación elegible para un precio de cliente o una línea de la nota. */
export type PresentationOption = {
  id: string;
  label: string;
  productId: string;
  productName: string;
  presentationName: string;
  baseUnit: string;
  factor: number;
  /** Precio de lista: el que paga quien no tiene precio propio. */
  generalPrice: number;
  /** Costo (0 = sin capturar). */
  purchasePrice: number;
  /** Foto: la de la presentación o, si no tiene, la del producto. */
  imageUrl: string | null;
};

/** Ganancia por presentación (precio − costo); null sin costo capturado. */
export function profitOf(price: number, cost: number): number | null {
  if (!(cost > 0) || !Number.isFinite(price)) return null;
  return roundMoney(price - cost);
}

/** Cómo se traslada un cambio de costo a los precios. */
export type AdjustMode = 'monto' | 'porcentaje';

export const ADJUST_MODE_LABEL: Record<AdjustMode, string> = {
  monto: 'Misma ganancia en pesos',
  porcentaje: 'Mismo margen %',
};

/**
 * Precio nuevo cuando el costo pasa de `from` a `to`: «monto» suma la misma
 * diferencia ($100 → $105 si el costo sube $5) y «porcentaje» conserva la
 * proporción precio / costo ($100 → $110 si el costo sube 10 %). Sin costo
 * anterior el porcentaje no se puede calcular y se usa el monto.
 */
export function adjustedPrice(
  price: number,
  from: number,
  to: number,
  mode: AdjustMode,
  roundToPeso = false,
): number {
  const next = mode === 'porcentaje' && from > 0 ? (price * to) / from : price + (to - from);
  const rounded = roundToPeso ? Math.round(next) : roundMoney(next);
  return Math.max(rounded, 0);
}

export type CostChangeSource = 'compra' | 'manual' | 'ajuste';

export const COST_SOURCE_LABEL: Record<CostChangeSource, string> = {
  compra: 'una compra',
  manual: 'la edición del producto',
  ajuste: 'un ajuste de precios',
};

/**
 * Cambio de costo que todavía no se traslada a los precios: desde el costo
 * anterior al primer cambio pendiente hasta el costo de hoy.
 */
export type PendingCostChange = {
  presentationId: string;
  productId: string;
  productName: string;
  presentationName: string;
  fromCost: number;
  toCost: number;
  /** ISO: cuándo empezó a quedar pendiente. */
  since: string;
  /** Origen del cambio más reciente. */
  source: CostChangeSource;
};
