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
  /** Rutas: fondos, diferencias de liquidación y pagos de faltantes (0033). */
  routeCash: number;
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
  /** Fondos de cambio: − los que salieron + los que regresaron al liquidar. */
  routeFloats: number;
  /** Faltantes (−) y sobrantes (+) de las rutas liquidadas. */
  routeDifferences: number;
  /** Lo que los repartidores pagaron de sus faltantes en efectivo. */
  debtPayments: number;
};

/** Efectivo que trae un repartidor de una ruta sin liquidar (todavía no es de la caja). */
export type OnRouteCash = {
  routeId: string;
  date: string;
  status: string;
  vehicle: { id: string; name: string };
  driver: string | null;
  float: number;
  collected: number;
  spent: number;
  /** fondo + cobrado en efectivo − gastos. */
  amount: number;
};

/** Lee `cash_on_route()` (llega dentro de la vista previa del corte y de Liquidaciones). */
export function toOnRouteCash(raw: unknown): OnRouteCash[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const r = (item ?? {}) as Record<string, unknown>;
    const v = (r.vehicle ?? {}) as Record<string, unknown>;
    return {
      routeId: String(r.route_id ?? ''),
      date: String(r.date ?? ''),
      status: String(r.status ?? ''),
      vehicle: { id: String(v.id ?? ''), name: String(v.name ?? '') },
      driver: typeof r.driver === 'string' ? r.driver : null,
      float: Number(r.float ?? 0),
      collected: Number(r.collected ?? 0),
      spent: Number(r.spent ?? 0),
      amount: Number(r.amount ?? 0),
    };
  });
}

/** La línea «Rutas» del corte: fondos, diferencias y pagos de faltantes. */
export function routeCashTotal(totals: CashTotals): number {
  return roundMoney(totals.routeFloats + totals.routeDifferences + totals.debtPayments);
}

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
  /** Lo que traen los repartidores de rutas sin liquidar: entra al liquidarlas. */
  onRoute: OnRouteCash[];
  movements: CashMovement[];
};

/**
 * Efectivo esperado = caja inicial + ventas y abonos en efectivo + otros
 * ingresos − egresos en efectivo ± rutas (fondos, diferencias y pagos de
 * faltantes).
 */
export function expectedCash(openingCash: number, totals: CashTotals): number {
  return roundMoney(
    openingCash +
      totals.cashSales +
      totals.otherIncome -
      totals.cashExpenses +
      routeCashTotal(totals),
  );
}

/** Categoría de ingreso o egreso elegible en un alta manual (activa y no de sistema). */
export type CashCategoryOption = { id: string; name: string; isSystem: boolean; isActive: boolean };
