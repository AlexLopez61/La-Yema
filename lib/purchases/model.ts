/**
 * Tipos de compras compartidos por servidor y cliente (sin dependencias de
 * servidor; las consultas viven en `queries.ts`).
 */

import type { MoneyMethod } from '@/lib/finance/money';

export type PurchaseLineRow = {
  id: string;
  product: { id: string; name: string; baseUnit: string };
  presentation: { id: string; name: string };
  qty: number;
  /** Factor de la presentación al comprar. */
  factor: number;
  unitPrice: number;
  subtotal: number;
};

export type PurchaseRow = {
  id: string;
  folio: string;
  /** YYYY-MM-DD. */
  date: string;
  supplier: { id: string; name: string };
  warehouse: { id: string; name: string };
  paymentMethod: MoneyMethod;
  total: number;
  notes: string | null;
  createdAt: string;
  user: { id: string; fullName: string } | null;
  lines: PurchaseLineRow[];
};

export const PURCHASES_LIMIT = 500;

/** Entradas al inventario de una compra, en unidad base, por producto. */
export function purchaseBaseQty(purchase: PurchaseRow): number {
  return purchase.lines.reduce((sum, l) => sum + l.qty * l.factor, 0);
}

/** Último precio pagado a un proveedor por una presentación. */
export type SupplierLastPrice = {
  supplierId: string;
  presentationId: string;
  price: number;
  date: string;
};

/** Compra resumida para la ficha del proveedor. */
export type SupplierPurchaseSummary = {
  id: string;
  supplierId: string;
  folio: string;
  date: string;
  total: number;
  lineCount: number;
};

/** Renglón del historial de precios para la ficha del proveedor. */
export type SupplierPriceEntry = {
  id: string;
  supplierId: string;
  presentationId: string;
  presentationName: string;
  productName: string;
  price: number;
  date: string;
  folio: string | null;
};

export type SupplierPurchaseData = {
  purchases: SupplierPurchaseSummary[];
  prices: SupplierPriceEntry[];
};
