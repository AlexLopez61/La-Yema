import type { WarehouseKind } from '@/lib/inventory/model';

/** Catálogos editables desde Configuración (migraciones 0003 y 0005). */
export const CATALOG_KINDS = [
  'warehouses',
  'zones',
  'customer_types',
  'expense_categories',
  'income_categories',
] as const;

export type CatalogKind = (typeof CATALOG_KINDS)[number];

export type CatalogMeta = {
  label: string;
  singular: string;
  /** Género del singular, para «Nueva zona» / «Nuevo almacén». */
  gender: 'f' | 'm';
  description: string;
  /** Almacenes: bodega o vehículo de reparto. */
  hasWarehouseKind: boolean;
  /** Categorías con filas de sistema (no se desactivan). */
  hasSystemRows: boolean;
};

export const CATALOG_META: Record<CatalogKind, CatalogMeta> = {
  warehouses: {
    label: 'Almacenes',
    singular: 'almacén',
    gender: 'm',
    description:
      'La bodega y un almacén por vehículo de reparto. Las ventas descuentan del vehículo que entrega.',
    hasWarehouseKind: true,
    hasSystemRows: false,
  },
  zones: {
    label: 'Zonas',
    singular: 'zona',
    gender: 'f',
    description: 'Zonas de reparto. Cada venta guarda la zona del cliente en ese momento.',
    hasWarehouseKind: false,
    hasSystemRows: false,
  },
  customer_types: {
    label: 'Tipos de cliente',
    singular: 'tipo de cliente',
    gender: 'm',
    description:
      'Restaurante, distribuidor, tienda… Sirven para filtrar clientes, ajustar precios por tipo y ver ventas por tipo en Reportes.',
    hasWarehouseKind: false,
    hasSystemRows: false,
  },
  expense_categories: {
    label: 'Categorías de egresos',
    singular: 'categoría de egreso',
    gender: 'f',
    description:
      'Clasifican los gastos. «Compra de huevo» y «Merma» las usan los egresos automáticos.',
    hasWarehouseKind: false,
    hasSystemRows: true,
  },
  income_categories: {
    label: 'Categorías de ingresos',
    singular: 'categoría de ingreso',
    gender: 'f',
    description:
      'Clasifican los ingresos. «Venta» y «Abono de cliente» las usan los ingresos automáticos.',
    hasWarehouseKind: false,
    hasSystemRows: true,
  },
};

export type CatalogItem = {
  id: string;
  name: string;
  isActive: boolean;
  isSystem: boolean;
  code: string | null;
  warehouseKind: WarehouseKind | null;
};

export type Catalogs = Record<CatalogKind, CatalogItem[]>;

export function isCatalogKind(value: string): value is CatalogKind {
  return (CATALOG_KINDS as readonly string[]).includes(value);
}
