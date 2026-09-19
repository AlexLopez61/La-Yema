import type { WarehouseKind } from '@/lib/inventory/model';
import type { Database } from '@/types/database';

/** Catálogos editables desde Configuración (migraciones 0003 y 0005). */
export const CATALOG_KINDS = [
  'warehouses',
  'zones',
  'customer_types',
  'expense_categories',
  'income_categories',
] as const;

export type CatalogKind = (typeof CATALOG_KINDS)[number];

export type PriceTier = Database['public']['Enums']['price_tier'];

export const PRICE_TIER_LABEL: Record<PriceTier, string> = {
  general: 'General',
  mayoreo: 'Mayoreo',
};

export type CatalogMeta = {
  label: string;
  singular: string;
  /** Género del singular, para «Nueva zona» / «Nuevo almacén». */
  gender: 'f' | 'm';
  description: string;
  /** Tipos de cliente traen tarifa por defecto. */
  hasPriceTier: boolean;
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
    hasPriceTier: false,
    hasWarehouseKind: true,
    hasSystemRows: false,
  },
  zones: {
    label: 'Zonas',
    singular: 'zona',
    gender: 'f',
    description: 'Zonas de reparto. Cada venta guarda la zona del cliente en ese momento.',
    hasPriceTier: false,
    hasWarehouseKind: false,
    hasSystemRows: false,
  },
  customer_types: {
    label: 'Tipos de cliente',
    singular: 'tipo de cliente',
    gender: 'm',
    description: 'Cada tipo fija la tarifa por defecto (general o mayoreo) al vender o cotizar.',
    hasPriceTier: true,
    hasWarehouseKind: false,
    hasSystemRows: false,
  },
  expense_categories: {
    label: 'Categorías de egresos',
    singular: 'categoría de egreso',
    gender: 'f',
    description:
      'Clasifican los gastos. «Compra de huevo» y «Merma» las usan los egresos automáticos.',
    hasPriceTier: false,
    hasWarehouseKind: false,
    hasSystemRows: true,
  },
  income_categories: {
    label: 'Categorías de ingresos',
    singular: 'categoría de ingreso',
    gender: 'f',
    description:
      'Clasifican los ingresos. «Venta» y «Abono de cliente» las usan los ingresos automáticos.',
    hasPriceTier: false,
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
  defaultPriceTier: PriceTier | null;
  warehouseKind: WarehouseKind | null;
};

export type Catalogs = Record<CatalogKind, CatalogItem[]>;

export function isCatalogKind(value: string): value is CatalogKind {
  return (CATALOG_KINDS as readonly string[]).includes(value);
}
