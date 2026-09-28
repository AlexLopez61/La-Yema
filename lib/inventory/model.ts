/**
 * Tipos y helpers de inventario compartidos por servidor y cliente (sin
 * dependencias de servidor; las consultas viven en `queries.ts`).
 */

import type { Database } from '@/types/database';

export type WarehouseKind = Database['public']['Enums']['warehouse_kind'];
export type MovementKind = Database['public']['Enums']['inventory_movement_kind'];

export const WAREHOUSE_KINDS: WarehouseKind[] = ['bodega', 'vehiculo'];

export const WAREHOUSE_KIND_LABEL: Record<WarehouseKind, string> = {
  bodega: 'Bodega',
  vehiculo: 'Vehículo',
};

export type WarehouseRow = {
  id: string;
  name: string;
  kind: WarehouseKind;
  isActive: boolean;
};

export const MOVEMENT_KINDS: MovementKind[] = [
  'compra',
  'venta',
  'ajuste',
  'merma',
  'traslado_salida',
  'traslado_entrada',
  'cancelacion',
];

export const MOVEMENT_KIND_LABEL: Record<MovementKind, string> = {
  compra: 'Compra',
  venta: 'Venta',
  ajuste: 'Ajuste',
  merma: 'Merma',
  traslado_salida: 'Traslado · salida',
  traslado_entrada: 'Traslado · entrada',
  cancelacion: 'Cancelación de venta',
};

export function isMovementKind(value: string | undefined): value is MovementKind {
  return value !== undefined && (MOVEMENT_KINDS as string[]).includes(value);
}

/** Existencia de un producto: total y desglose por almacén, en unidad base. */
export type StockRow = {
  productId: string;
  folio: string;
  name: string;
  baseUnit: string;
  minStock: number;
  isActive: boolean;
  total: number;
  isLow: boolean;
  /** URL firmada de la foto del producto; null = sin foto. */
  imageUrl: string | null;
  /** warehouseId → cantidad (los almacenes sin movimientos no aparecen). */
  byWarehouse: Record<string, number>;
};

export type MovementRow = {
  id: string;
  kind: MovementKind;
  qtyBase: number;
  reason: string | null;
  notes: string | null;
  createdAt: string;
  warehouse: { id: string; name: string };
  product: { id: string; name: string; baseUnit: string };
  user: { id: string; fullName: string } | null;
  /** En traslados, el almacén de la otra pata. */
  counterpartWarehouse: string | null;
  /** En mermas, el egreso automático (solo con `egresos.ver`). */
  expenseAmount: number | null;
};

export type MovementFilters = {
  from: string;
  to: string;
  kind?: MovementKind;
  warehouseId?: string;
  productId?: string;
};

export const MOVEMENTS_LIMIT = 500;

/** Motivos de ajuste. «Otro» obliga a explicar en las notas. */
export const ADJUST_REASONS = [
  'Inventario inicial',
  'Conteo físico',
  'Corrección de captura',
  'Otro',
] as const;

export const SHRINKAGE_REASONS = ['Roto', 'Caducado', 'Dañado en reparto', 'Otro'] as const;

export const OTHER_REASON = 'Otro';

export type StockOperation = 'ajuste' | 'traslado' | 'merma';
