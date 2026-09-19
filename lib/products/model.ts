/**
 * Tipos y helpers de productos compartidos por servidor y cliente (sin
 * dependencias de servidor; las consultas viven en `queries.ts`).
 */

export type PresentationRow = {
  id: string;
  name: string;
  factor: number;
  purchasePrice: number;
  generalPrice: number;
  wholesalePrice: number;
  wholesaleMinQty: number | null;
  isDefault: boolean;
  isActive: boolean;
};

export type ProductRow = {
  id: string;
  folio: string;
  name: string;
  baseUnit: string;
  minStock: number;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Predeterminada primero, luego activas por nombre, luego inactivas. */
  presentations: PresentationRow[];
};

export function defaultPresentation(product: ProductRow): PresentationRow | undefined {
  return product.presentations.find((p) => p.isDefault) ?? product.presentations[0];
}

/** Plural sencillo para la unidad base: 1 pieza · 30 piezas · 2 kilos; abreviaturas (kg) no cambian. */
export function unitLabel(unit: string, n: number): string {
  const u = unit.trim();
  if (n === 1 || u.length <= 3) return u;
  if (/[sx]$/i.test(u)) return u;
  return /[aeiouáéíóú]$/i.test(u) ? `${u}s` : `${u}es`;
}
