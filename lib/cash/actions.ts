'use server';

import { revalidatePath } from 'next/cache';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requirePermission } from '@/lib/auth/requirePermission';
import {
  closeCashSchema,
  expenseSchema,
  incomeSchema,
  voidEntrySchema,
  type CloseCashInput,
  type ExpenseInput,
  type IncomeInput,
  type VoidEntryInput,
} from '@/lib/cash/schemas';
import { formatDate } from '@/lib/i18n/formatters';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const FIELD_BY_ERROR: Record<string, string> = {
  invalid_date: 'date',
  invalid_concept: 'concept',
  category_not_found: 'categoryId',
  system_category_manual: 'categoryId',
  invalid_amount: 'amount',
  invalid_payment_method: 'method',
  supplier_not_found: 'supplierId',
  void_reason_required: 'reason',
  invalid_opening_cash: 'openingCash',
  invalid_counted_cash: 'countedCash',
  invalid_closing_date: 'date',
  closing_date_taken: 'date',
};

function revalidateCash() {
  for (const path of ['/ingresos-egresos', '/caja']) revalidatePath(path);
}

function failure(error: { message: string; details?: string | null }): ActionResult<never> {
  let message = rpcErrorMessage(error);
  if (error.message === 'closing_date_taken' && error.details) {
    message = `Ya hay un corte con fecha ${formatDate(error.details)} o posterior: el siguiente debe ser de un día después.`;
  }
  const field = FIELD_BY_ERROR[error.message];
  return field ? fail(message, { [field]: message }) : fail(message);
}

function idFrom(data: Json | null): string {
  return data && typeof data === 'object' && !Array.isArray(data) ? String(data.id ?? '') : '';
}

/** Ingreso manual (RPC `register_income`). */
export async function registerIncomeAction(
  input: IncomeInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('ingresos.registrar');
  if (!auth.ok) return auth;

  const parsed = incomeSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('register_income', {
    payload: {
      date: v.date ?? null,
      concept: v.concept,
      category_id: v.categoryId,
      amount: v.amount,
      method: v.method,
      reference: v.reference ?? null,
      notes: v.notes ?? null,
    } as Json,
  });
  if (error) return failure(error);

  revalidateCash();
  return ok({ id: idFrom(data) });
}

/** Egreso manual (RPC `register_expense`). */
export async function registerExpenseAction(
  input: ExpenseInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('egresos.registrar');
  if (!auth.ok) return auth;

  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('register_expense', {
    payload: {
      date: v.date ?? null,
      concept: v.concept,
      category_id: v.categoryId,
      amount: v.amount,
      method: v.method,
      supplier_id: v.supplierId,
      notes: v.notes ?? null,
    } as Json,
  });
  if (error) return failure(error);

  revalidateCash();
  return ok({ id: idFrom(data) });
}

/** Anula un ingreso o egreso manual que aún no entra en un corte (RPC `void_cash_entry`). */
export async function voidCashEntryAction(input: VoidEntryInput): Promise<ActionResult<void>> {
  const parsed = voidEntrySchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const auth = await requirePermission(
    v.kind === 'income' ? 'ingresos.registrar' : 'egresos.registrar',
  );
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('void_cash_entry', {
    p_kind: v.kind,
    p_id: v.id,
    p_reason: v.reason,
  });
  if (error) return failure(error);

  revalidateCash();
  return ok(undefined);
}

export type CloseCashOutcome = {
  id: string;
  folio: string;
  date: string;
  expectedCash: number;
  countedCash: number;
  difference: number;
};

/** Cierra el corte del día (RPC `close_cash_day`). */
export async function closeCashDayAction(
  input: CloseCashInput,
): Promise<ActionResult<CloseCashOutcome>> {
  const auth = await requirePermission('caja.corte');
  if (!auth.ok) return auth;

  const parsed = closeCashSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('close_cash_day', {
    p_date: v.date,
    p_opening_cash: v.openingCash,
    p_counted_cash: v.countedCash,
    p_notes: v.notes ?? undefined,
  });
  if (error) return failure(error);

  const o = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const r = o as Record<string, Json | undefined>;
  revalidateCash();
  revalidatePath('/ventas');
  revalidatePath('/pedidos');
  return ok({
    id: String(r.id ?? ''),
    folio: String(r.folio ?? ''),
    date: String(r.date ?? v.date),
    expectedCash: Number(r.expected_cash ?? 0),
    countedCash: Number(r.counted_cash ?? v.countedCash),
    difference: Number(r.difference ?? 0),
  });
}
