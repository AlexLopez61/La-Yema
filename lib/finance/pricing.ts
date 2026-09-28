/**
 * Cálculo de totales de cotizaciones y ventas: descuento por línea (%) y
 * descuento global ($). ÚNICA implementación en TypeScript (PLAN.md fase 4);
 * replica lo que guarda la base:
 *
 *   línea     = round(qty × unit_price × (1 − pct / 100), 2)   (columna generada)
 *   subtotal  = Σ líneas
 *   total     = subtotal − descuento global
 *
 * Pantalla, PDF y página pública leen los totales guardados; este módulo se
 * usa para el total en vivo del formulario y debe coincidir al centavo.
 */

import { roundMoney } from '@/lib/finance/money';
import type { Database } from '@/types/database';

export type PriceSource = Database['public']['Enums']['price_source'];

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  especial: 'Precio del cliente',
  // Solo en documentos de antes de la 0017 (el mayoreo desapareció).
  mayoreo: 'Mayoreo',
  general: 'Precio de lista',
  manual: 'Manual',
};

export type PricedLineInput = {
  qty: number;
  unitPrice: number;
  /** 0–100. */
  lineDiscountPct?: number;
};

function finite(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/**
 * qty (3 decimales) × precio (2) × (1 − pct/100) (pct con 2) redondeado a
 * centavos con aritmética entera: igual que `round(numeric, 2)` en Postgres,
 * sin los medios centavos que un float puede inclinar al lado equivocado.
 */
function exactLine(qty: number, unitPrice: number, pct: number): number {
  const q = BigInt(Math.round(Math.max(finite(qty), 0) * 1000));
  const p = BigInt(Math.round(Math.max(finite(unitPrice), 0) * 100));
  const keep = BigInt(10000 - Math.round(Math.min(Math.max(finite(pct), 0), 100) * 100));
  const toCents = BigInt(10_000_000); // escala 1e9 → centavos
  const cents = (q * p * keep + toCents / BigInt(2)) / toCents;
  return Number(cents) / 100;
}

/** Importe de la línea antes de su descuento. */
export function lineGross(line: PricedLineInput): number {
  return exactLine(line.qty, line.unitPrice, 0);
}

/** Subtotal de la línea con su descuento porcentual aplicado. */
export function lineTotal(line: PricedLineInput): number {
  return exactLine(line.qty, line.unitPrice, line.lineDiscountPct ?? 0);
}

export type DocumentTotals = {
  /** Suma de líneas sin ningún descuento. */
  gross: number;
  /** Lo que quitan los descuentos por línea. */
  lineDiscounts: number;
  /** Suma de líneas ya con su descuento (lo que guarda `subtotal`). */
  subtotal: number;
  globalDiscount: number;
  total: number;
  /** El descuento global no puede pasar del subtotal. */
  discountExceedsSubtotal: boolean;
};

export function documentTotals(
  lines: PricedLineInput[],
  globalDiscount: number | undefined,
): DocumentTotals {
  const gross = roundMoney(lines.reduce((sum, l) => sum + lineGross(l), 0));
  const subtotal = roundMoney(lines.reduce((sum, l) => sum + lineTotal(l), 0));
  const discount = roundMoney(Math.max(finite(globalDiscount), 0));
  return {
    gross,
    lineDiscounts: roundMoney(gross - subtotal),
    subtotal,
    globalDiscount: discount,
    total: roundMoney(Math.max(subtotal - discount, 0)),
    discountExceedsSubtotal: discount > subtotal,
  };
}
