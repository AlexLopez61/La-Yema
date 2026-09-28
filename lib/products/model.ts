/**
 * Tipos y helpers de productos compartidos por servidor y cliente (sin
 * dependencias de servidor; las consultas viven en `queries.ts`).
 */

/** Bucket privado de la 0019: `producto/<id>/…` y `presentacion/<id>/…`. */
export const PRODUCT_BUCKET = 'productos';

export type PresentationRow = {
  id: string;
  name: string;
  factor: number;
  /** Costo: lo mueven las compras, la edición y el ajuste de precios. */
  purchasePrice: number;
  /** Precio de lista: el que paga quien no tiene precio propio. */
  generalPrice: number;
  isDefault: boolean;
  isActive: boolean;
  /** URL firmada de su foto; null = se muestra con la del producto. */
  imageUrl: string | null;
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
  /** URL firmada de su foto; null = sin foto. */
  imageUrl: string | null;
  /** Predeterminada primero, luego activas por nombre, luego inactivas. */
  presentations: PresentationRow[];
};

export function defaultPresentation(product: ProductRow): PresentationRow | undefined {
  return product.presentations.find((p) => p.isDefault) ?? product.presentations[0];
}

/** Foto de una presentación: la suya o, si no tiene, la del producto. */
export function presentationImage(
  product: { imageUrl: string | null },
  presentation: { imageUrl: string | null },
): string | null {
  return presentation.imageUrl ?? product.imageUrl;
}

/** Plural sencillo para la unidad base: 1 pieza · 30 piezas · 2 kilos; abreviaturas (kg) no cambian. */
export function unitLabel(unit: string, n: number): string {
  const u = unit.trim();
  if (n === 1 || u.length <= 3) return u;
  if (/[sx]$/i.test(u)) return u;
  return /[aeiouáéíóú]$/i.test(u) ? `${u}s` : `${u}es`;
}
