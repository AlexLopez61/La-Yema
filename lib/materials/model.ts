/**
 * Materiales (0031): lo que lleva una presentación además de su contenido
 * (botella, tapa, etiqueta, cartón). Su costo se suma al de la presentación:
 * costo = costo por unidad × lo que trae + Σ costo del material × cantidad,
 * al centavo. Tipos y helpers compartidos por servidor y cliente.
 */

export type MaterialRow = {
  id: string;
  name: string;
  /** En qué se cuenta: pieza, metro… */
  unit: string;
  /** Costo de una unidad del material (una botella, un cartón). */
  cost: number;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Presentaciones (no eliminadas) que lo llevan. */
  usedBy: { presentationId: string; productName: string; presentationName: string; qty: number }[];
};

/** Un material dentro de una presentación, con lo que cuesta hoy. */
export type PresentationMaterial = {
  materialId: string;
  name: string;
  unit: string;
  cost: number;
  qty: number;
};

/** Lo que cuestan los materiales de una presentación, sin redondear (como en SQL). */
export function materialsCost(materials: { cost: number; qty: number }[]): number {
  return materials.reduce((sum, m) => sum + m.cost * m.qty, 0);
}
