import type { Database } from '@/types/database';

/** Catálogos editables desde Configuración (migración 0003). */
export const CATALOG_KINDS = [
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
  description: string;
  /** Tipos de cliente traen tarifa por defecto. */
  hasPriceTier: boolean;
  /** Categorías con filas de sistema (no se desactivan). */
  hasSystemRows: boolean;
};

export const CATALOG_META: Record<CatalogKind, CatalogMeta> = {
  zones: {
    label: 'Zonas',
    singular: 'zona',
    description: 'Zonas de reparto. Cada venta guarda la zona del cliente en ese momento.',
    hasPriceTier: false,
    hasSystemRows: false,
  },
  customer_types: {
    label: 'Tipos de cliente',
    singular: 'tipo de cliente',
    description: 'Cada tipo fija la tarifa por defecto (general o mayoreo) al vender o cotizar.',
    hasPriceTier: true,
    hasSystemRows: false,
  },
  expense_categories: {
    label: 'Categorías de egresos',
    singular: 'categoría de egreso',
    description:
      'Clasifican los gastos. «Compra de huevo» y «Merma» las usan los egresos automáticos.',
    hasPriceTier: false,
    hasSystemRows: true,
  },
  income_categories: {
    label: 'Categorías de ingresos',
    singular: 'categoría de ingreso',
    description:
      'Clasifican los ingresos. «Venta» y «Abono de cliente» las usan los ingresos automáticos.',
    hasPriceTier: false,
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
};

export type Catalogs = Record<CatalogKind, CatalogItem[]>;

export function isCatalogKind(value: string): value is CatalogKind {
  return (CATALOG_KINDS as readonly string[]).includes(value);
}
