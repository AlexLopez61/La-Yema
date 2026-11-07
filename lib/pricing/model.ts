/**
 * Precios por cliente y ajuste de precios: tipos y cálculos compartidos por
 * servidor y cliente (sin dependencias de servidor; las consultas viven en
 * `queries.ts`).
 *
 * Cada cliente tiene su precio por presentación; sin él paga el precio de
 * lista (`general_price`). El costo de la presentación (`purchase_price`) es
 * el costo por unidad del producto × lo que trae (0025) más sus materiales
 * (0031): lo mueven las compras, la edición del producto, los materiales y el
 * ajuste de precios, y cada cambio queda en `presentation_cost_changes` hasta
 * trasladarse.
 */

import { roundMoney } from '@/lib/finance/money';
import { materialsCost } from '@/lib/materials/model';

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
  /** Foto de la presentación, la suya; null = sin foto (no toma la del producto). */
  imageUrl: string | null;
  /** Foto del producto base, para lo que muestra al producto entero. */
  productImageUrl: string | null;
  /**
   * Ya no está en el catálogo (eliminada, desactivada o de un producto
   * desactivado), pero el documento que se edita la lleva: su renglón se
   * conserva y no se ofrece para agregar.
   */
  retired?: boolean;
};

/** Ganancia por presentación (precio − costo); null sin costo capturado. */
export function profitOf(price: number, cost: number): number | null {
  if (!(cost > 0) || !Number.isFinite(price)) return null;
  return roundMoney(price - cost);
}

/** Cómo se traslada un cambio de costo a los precios. */
export type AdjustMode = 'monto' | 'porcentaje';

export const ADJUST_MODE_LABEL: Record<AdjustMode, string> = {
  monto: 'Ganar lo mismo en pesos',
  porcentaje: 'Ganar el mismo %',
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

export type CostChangeSource = 'compra' | 'manual' | 'ajuste' | 'unidad' | 'material';

export const COST_SOURCE_LABEL: Record<CostChangeSource, string> = {
  compra: 'una compra',
  manual: 'la edición del producto',
  ajuste: 'un ajuste de precios',
  unidad: 'el cálculo con el costo por unidad',
  material: 'el cambio de costo de un material',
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

/**
 * El costo por unidad antes de los cambios pendientes, cuando todas las
 * presentaciones activas cambiaron juntas y por lo mismo (lo normal desde la
 * 0025: el costo es uno por producto). Si no —lo que dejó el paso al costo
 * por unidad, o lo movió un material (0031)—, null: cada presentación tiene
 * su propio «antes». El «antes» por unidad no cuenta los materiales.
 * `presentations`: las activas, la predeterminada primero.
 */
export function pendingUnitChange(
  presentations: { id: string; factor: number; materials?: { cost: number; qty: number }[] }[],
  pending: PendingCostChange[],
  unitCost: number,
): { from: number; source: CostChangeSource; since: string } | null {
  const [first] = pending;
  if (!first || pending.length !== presentations.length || first.source === 'material') {
    return null;
  }
  const source = first.source;
  const froms: number[] = [];
  for (const p of presentations) {
    const c = pending.find((x) => x.presentationId === p.id);
    if (!c || !(p.factor > 0) || c.source !== source) return null;
    froms.push((c.fromCost - materialsCost(p.materials ?? [])) / p.factor);
  }
  // Cada costo viene redondeado al centavo: hasta un centavo por unidad de diferencia.
  if (Math.max(...froms) - Math.min(...froms) > 0.01) return null;
  // La primera (la predeterminada) es la más fiel.
  const from = Math.round(((froms[0] ?? 0) + Number.EPSILON) * 1e6) / 1e6;
  const since = pending.map((c) => c.since).sort()[0] ?? first.since;
  return from === unitCost ? null : { from, source, since };
}
