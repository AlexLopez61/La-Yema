/**
 * Caja, ingresos y egresos: tipos y helpers compartidos por servidor y cliente
 * (sin dependencias de servidor; las consultas viven en `queries.ts`).
 */

import type { MoneyMethod } from '@/lib/finance/money';
import { roundMoney } from '@/lib/finance/money';

export type CashEntryKind = 'income' | 'expense';

export const CASH_ENTRY_KIND_LABEL: Record<CashEntryKind, { singular: string; plural: string }> = {
  income: { singular: 'ingreso', plural: 'ingresos' },
  expense: { singular: 'egreso', plural: 'egresos' },
};

/** Un ingreso o un egreso, automático (`refType`) o manual. */
export type CashEntryRow = {
  id: string;
  kind: CashEntryKind;
  /** YYYY-MM-DD. */
  date: string;
  concept: string;
  category: { id: string; name: string; code: string | null };
  amount: number;
  /** null = no salió dinero (merma): cuenta para la utilidad, no para la caja. */
  method: MoneyMethod | null;
  /** Solo ingresos: referencia de la transferencia, etc. */
  reference: string | null;
  /** Solo egresos. */
  supplier: { id: string; name: string } | null;
  /** Origen del automático: 'sale' | 'purchase' | 'inventory_movement'; null = manual. */
  refType: string | null;
  refId: string | null;
  notes: string | null;
  createdAt: string;
  user: { id: string; fullName: string } | null;
  /** Corte que ya lo incluyó; null = todavía abierto. */
  cashClosingId: string | null;
  voidedAt: string | null;
  voidReason: string | null;
};

export const CASH_ENTRIES_LIMIT = 500;

/** Solo lo manual, vigente y fuera de un corte cerrado se anula. */
export function canVoidEntry(entry: CashEntryRow): boolean {
  return entry.refType === null && entry.voidedAt === null && entry.cashClosingId === null;
}

/** Vigente: suma en totales y reportes. */
export function isActiveEntry(entry: Pick<CashEntryRow, 'voidedAt'>): boolean {
  return entry.voidedAt === null;
}

export type CashClosingRow = {
  id: string;
  folio: string;
  /** YYYY-MM-DD. */
  date: string;
  openingCash: number;
  cashSales: number;
  transferSales: number;
  cardSales: number;
  otherIncome: number;
  cashExpenses: number;
  expectedCash: number;
  countedCash: number;
  /** contado − esperado: negativo = faltante. */
  difference: number;
  notes: string | null;
  user: { id: string; fullName: string } | null;
  closedAt: string;
};

export const CASH_CLOSINGS_LIMIT = 200;

/** Movimiento de efectivo dentro de un corte (RPC `cash_movements`). */
export type CashMovement = {
  kind: CashEntryKind;
  id: string;
  concept: string;
  category: string;
  amount: number;
  createdAt: string;
  user: string | null;
};

export type CashTotals = {
  cashSales: number;
  transferSales: number;
  cardSales: number;
  otherIncome: number;
  cashExpenses: number;
};

/** Lo que cerraría el corte ahora (RPC `cash_closing_preview`). */
export type CashPreview = CashTotals & {
  /** Hoy en la zona del negocio, YYYY-MM-DD. */
  today: string;
  /** Fechas que puede llevar el corte (hoy, y ayer si quedó sin corte); vacío = hoy ya se cerró. */
  dates: string[];
  last: {
    id: string;
    folio: string;
    date: string;
    countedCash: number;
    expectedCash: number;
    difference: number;
    closedAt: string;
  } | null;
  /** Propuesta: lo contado en el corte anterior. */
  openingCash: number;
  movements: CashMovement[];
};

/** Efectivo esperado = caja inicial + ventas y abonos en efectivo + otros ingresos − egresos en efectivo. */
export function expectedCash(openingCash: number, totals: CashTotals): number {
  return roundMoney(openingCash + totals.cashSales + totals.otherIncome - totals.cashExpenses);
}

/** Categoría de ingreso o egreso elegible en un alta manual (activa y no de sistema). */
export type CashCategoryOption = { id: string; name: string; isSystem: boolean; isActive: boolean };
