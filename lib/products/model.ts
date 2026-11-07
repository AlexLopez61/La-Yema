/**
 * Tipos y helpers de productos compartidos por servidor y cliente (sin
 * dependencias de servidor; las consultas viven en `queries.ts`).
 *
 * El costo se lleva por unidad base (`products.unit_cost`, 0025): el de cada
 * presentación es ese costo × lo que trae más sus materiales (0031), al
 * centavo, y lo calcula la base.
 */

import { roundMoney } from '@/lib/finance/money';
import type { PresentationMaterial } from '@/lib/materials/model';

/** Bucket privado de la 0019: `producto/<id>/…` y `presentacion/<id>/…`. */
export const PRODUCT_BUCKET = 'productos';

export type PresentationRow = {
  id: string;
  name: string;
  factor: number;
  /**
   * Costo: costo por unidad del producto × `factor` más sus materiales, al
   * centavo (lo calcula la base).
   */
  purchasePrice: number;
  /** Precio de lista: el que paga quien no tiene precio propio. */
  generalPrice: number;
  /** Ganancia objetivo del precio de lista, en % sobre el costo (0026); null = precio a mano. */
  markupPct: number | null;
  isDefault: boolean;
  isActive: boolean;
  /** URL firmada de su propia foto; null = sin foto (nunca toma la del producto). */
  imageUrl: string | null;
  /** Envase, tapa, etiqueta… con lo que cuesta cada uno hoy (0031). */
  materials: PresentationMaterial[];
};

export type ProductRow = {
  id: string;
  folio: string;
  name: string;
  baseUnit: string;
  minStock: number;
  /** Costo de una unidad base; lo mueven las compras, la edición y el ajuste de precios. */
  unitCost: number;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** URL firmada de su foto; null = sin foto. */
  imageUrl: string | null;
  /** Predeterminada primero, luego activas por nombre, luego inactivas. */
  presentations: PresentationRow[];
};

/** Qué lleva una presentación antes de eliminarla (`presentation_usage`, 0024). */
export type PresentationUsage = {
  sales: number;
  /** Cotizaciones sin confirmar: una confirmada cuenta como su venta. */
  quotes: number;
  purchases: number;
  /** Folios de las cotizaciones abiertas y vigentes que la llevan. */
  openQuotes: string[];
  /** Clientes con precio propio de esta presentación. */
  customerPrices: number;
  /** true = la nombra algún documento y se archiva; false = se borra por completo. */
  archive: boolean;
};

export function defaultPresentation(product: ProductRow): PresentationRow | undefined {
  return product.presentations.find((p) => p.isDefault) ?? product.presentations[0];
}

/**
 * Costo de una presentación: costo por unidad × lo que trae, más lo que
 * cuestan sus materiales, al centavo (como en SQL).
 */
export function presentationCost(unitCost: number, factor: number, materials = 0): number {
  return roundMoney(unitCost * factor + materials);
}

/** Precio con un % de ganancia sobre el costo: $360 + 40 % = $504 (0026). */
export function markupPrice(cost: number, pct: number): number {
  return roundMoney(cost * (1 + pct / 100));
}

/** % de ganancia sobre el costo de un precio, a dos decimales; null sin costo. */
export function markupOf(price: number, cost: number): number | null {
  if (!(cost > 0) || !Number.isFinite(price)) return null;
  return Math.round(((price - cost) / cost) * 10000) / 100;
}

/** El costo por unidad se guarda con seis decimales (`numeric(14, 6)`). */
export function roundUnitCost(n: number): number {
  return Math.round((n + Number.EPSILON) * 1e6) / 1e6;
}

/** Plural sencillo para la unidad base: 1 pieza · 30 piezas · 2 kilos; abreviaturas (kg) no cambian. */
export function unitLabel(unit: string, n: number): string {
  const u = unit.trim();
  if (n === 1 || u.length <= 3) return u;
  if (/[sx]$/i.test(u)) return u;
  return /[aeiouáéíóú]$/i.test(u) ? `${u}s` : `${u}es`;
}
