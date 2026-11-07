import 'server-only';

import {
  CASH_CLOSINGS_LIMIT,
  CASH_ENTRIES_LIMIT,
  type CashCategoryOption,
  type CashClosingRow,
  type CashEntryKind,
  type CashEntryRow,
  type CashMovement,
  type CashPreview,
  toOnRouteCash,
} from '@/lib/cash/model';
import type { MoneyMethod } from '@/lib/finance/money';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

export type { CashClosingRow, CashEntryRow, CashPreview } from '@/lib/cash/model';

type Supabase = Awaited<ReturnType<typeof createClient>>;

const INCOME_SELECT =
  'id, date, concept, amount, method, reference, ref_type, ref_id, notes, created_at, cash_closing_id, voided_at, void_reason, income_categories ( id, name, code ), profiles!incomes_user_id_fkey ( id, full_name )' as const;
const EXPENSE_SELECT =
  'id, date, concept, amount, method, ref_type, ref_id, notes, created_at, cash_closing_id, voided_at, void_reason, expense_categories ( id, name, code ), suppliers ( id, name ), profiles!expenses_user_id_fkey ( id, full_name )' as const;

// Solo existen para derivar el tipo de fila de cada select compartido.
function incomeShape(supabase: Supabase) {
  return supabase.from('incomes').select(INCOME_SELECT);
}
function expenseShape(supabase: Supabase) {
  return supabase.from('expenses').select(EXPENSE_SELECT);
}
type IncomeRecord = NonNullable<Awaited<ReturnType<typeof incomeShape>>['data']>[number];
type ExpenseRecord = NonNullable<Awaited<ReturnType<typeof expenseShape>>['data']>[number];

function toIncomeRow(i: IncomeRecord): CashEntryRow {
  return {
    id: i.id,
    kind: 'income',
    date: i.date,
    concept: i.concept,
    category: {
      id: i.income_categories.id,
      name: i.income_categories.name,
      code: i.income_categories.code,
    },
    amount: Number(i.amount),
    method: i.method,
    reference: i.reference,
    supplier: null,
    refType: i.ref_type,
    refId: i.ref_id,
    notes: i.notes,
    createdAt: i.created_at,
    user: i.profiles ? { id: i.profiles.id, fullName: i.profiles.full_name } : null,
    cashClosingId: i.cash_closing_id,
    voidedAt: i.voided_at,
    voidReason: i.void_reason,
  };
}

function toExpenseRow(e: ExpenseRecord): CashEntryRow {
  return {
    id: e.id,
    kind: 'expense',
    date: e.date,
    concept: e.concept,
    category: {
      id: e.expense_categories.id,
      name: e.expense_categories.name,
      code: e.expense_categories.code,
    },
    amount: Number(e.amount),
    method: e.method,
    reference: null,
    supplier: e.suppliers ? { id: e.suppliers.id, name: e.suppliers.name } : null,
    refType: e.ref_type,
    refId: e.ref_id,
    notes: e.notes,
    createdAt: e.created_at,
    user: e.profiles ? { id: e.profiles.id, fullName: e.profiles.full_name } : null,
    cashClosingId: e.cash_closing_id,
    voidedAt: e.voided_at,
    voidReason: e.void_reason,
  };
}

export type CashEntryFilters = {
  from: string;
  to: string;
  categoryId?: string;
  method?: MoneyMethod;
};

/** Ingresos o egresos del periodo, más recientes primero (RLS: `ingresos.ver` / `egresos.ver`). */
export async function listCashEntries(
  kind: CashEntryKind,
  filters: CashEntryFilters,
): Promise<CashEntryRow[]> {
  const supabase = await createClient();
  if (kind === 'income') {
    let query = supabase
      .from('incomes')
      .select(INCOME_SELECT)
      .gte('date', filters.from)
      .lte('date', filters.to)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(CASH_ENTRIES_LIMIT);
    if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters.method) query = query.eq('method', filters.method);
    const { data, error } = await query;
    if (error) throw new Error(`incomes: ${error.message}`);
    return (data ?? []).map(toIncomeRow);
  }

  let query = supabase
    .from('expenses')
    .select(EXPENSE_SELECT)
    .gte('date', filters.from)
    .lte('date', filters.to)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(CASH_ENTRIES_LIMIT);
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
  if (filters.method) query = query.eq('method', filters.method);
  const { data, error } = await query;
  if (error) throw new Error(`expenses: ${error.message}`);
  return (data ?? []).map(toExpenseRow);
}

/** Categorías de ingresos o egresos para filtros y altas manuales. */
export async function listCashCategories(kind: CashEntryKind): Promise<CashCategoryOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(kind === 'income' ? 'income_categories' : 'expense_categories')
    .select('id, name, is_system, is_active')
    .order('name');
  if (error) throw new Error(`${kind} categories: ${error.message}`);
  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    isSystem: c.is_system,
    isActive: c.is_active,
  }));
}

const CLOSING_SELECT =
  'id, folio, date, opening_cash, cash_sales, transfer_sales, card_sales, other_income, cash_expenses, route_cash, expected_cash, counted_cash, difference, notes, closed_at, profiles ( id, full_name )' as const;

function closingShape(supabase: Supabase) {
  return supabase.from('cash_closings').select(CLOSING_SELECT);
}
type ClosingRecord = NonNullable<Awaited<ReturnType<typeof closingShape>>['data']>[number];

function toClosingRow(c: ClosingRecord): CashClosingRow {
  return {
    id: c.id,
    folio: c.folio,
    date: c.date,
    openingCash: Number(c.opening_cash),
    cashSales: Number(c.cash_sales),
    transferSales: Number(c.transfer_sales),
    cardSales: Number(c.card_sales),
    otherIncome: Number(c.other_income),
    cashExpenses: Number(c.cash_expenses),
    routeCash: Number(c.route_cash ?? 0),
    expectedCash: Number(c.expected_cash),
    countedCash: Number(c.counted_cash),
    difference: Number(c.difference ?? 0),
    notes: c.notes,
    user: c.profiles ? { id: c.profiles.id, fullName: c.profiles.full_name } : null,
    closedAt: c.closed_at,
  };
}

/** Cortes cerrados, el más reciente primero (RLS: `caja.ver`). */
export async function listCashClosings(): Promise<CashClosingRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('cash_closings')
    .select(CLOSING_SELECT)
    .order('date', { ascending: false })
    .limit(CASH_CLOSINGS_LIMIT);
  if (error) throw new Error(`cash_closings: ${error.message}`);
  return (data ?? []).map(toClosingRow);
}

function asObject(data: Json | null): Record<string, Json | undefined> {
  return data && typeof data === 'object' && !Array.isArray(data)
    ? (data as Record<string, Json | undefined>)
    : {};
}

function toMovements(data: Json | null | undefined): CashMovement[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((m) => {
    const o = asObject(m);
    if (typeof o.id !== 'string' || typeof o.concept !== 'string') return [];
    return [
      {
        kind: o.kind === 'expense' ? ('expense' as const) : ('income' as const),
        id: o.id,
        concept: o.concept,
        category: typeof o.category === 'string' ? o.category : '',
        amount: Number(o.amount ?? 0),
        createdAt: typeof o.created_at === 'string' ? o.created_at : '',
        user: typeof o.user === 'string' ? o.user : null,
      },
    ];
  });
}

/** Lo que cerraría el corte ahora (RPC `cash_closing_preview`, con `caja.ver`). */
export async function getCashPreview(): Promise<CashPreview> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cash_closing_preview');
  if (error) throw new Error(`cash_closing_preview: ${error.message}`);
  const o = asObject(data);
  const last = asObject(o.last ?? null);
  return {
    today: String(o.today ?? ''),
    dates: Array.isArray(o.dates) ? o.dates.map(String) : [],
    last:
      typeof last.id === 'string'
        ? {
            id: last.id,
            folio: String(last.folio ?? ''),
            date: String(last.date ?? ''),
            countedCash: Number(last.counted_cash ?? 0),
            expectedCash: Number(last.expected_cash ?? 0),
            difference: Number(last.difference ?? 0),
            closedAt: String(last.closed_at ?? ''),
          }
        : null,
    openingCash: Number(o.opening_cash ?? 0),
    cashSales: Number(o.cash_sales ?? 0),
    transferSales: Number(o.transfer_sales ?? 0),
    cardSales: Number(o.card_sales ?? 0),
    otherIncome: Number(o.other_income ?? 0),
    cashExpenses: Number(o.cash_expenses ?? 0),
    routeFloats: Number(o.route_floats ?? 0),
    routeDifferences: Number(o.route_differences ?? 0),
    debtPayments: Number(o.debt_payments ?? 0),
    onRoute: toOnRouteCash(o.on_route),
    movements: toMovements(o.movements),
  };
}

/** Movimientos de efectivo de un corte cerrado (RPC `cash_movements`). */
export async function getCashMovements(closingId: string): Promise<CashMovement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cash_movements', { p_closing_id: closingId });
  if (error) throw new Error(`cash_movements: ${error.message}`);
  return toMovements(data);
}
