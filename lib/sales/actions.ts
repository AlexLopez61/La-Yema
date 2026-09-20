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
import { requireAnyPermission, requirePermission } from '@/lib/auth/requirePermission';
import type { MoneyMethod } from '@/lib/finance/money';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import type { CustomerHistory } from '@/lib/sales/model';
import { getCustomerHistory } from '@/lib/sales/queries';
import {
  cancelSaleSchema,
  convertQuoteSchema,
  paymentSchema,
  saleSchema,
  updateSaleSchema,
  type CancelSaleInput,
  type ConvertQuoteInput,
  type PaymentInput,
  type SaleInput,
  type UpdateSaleInput,
} from '@/lib/sales/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

type Supabase = Awaited<ReturnType<typeof createClient>>;
type RpcError = { message: string; code?: string; details?: string | null };

/** Venta registrada, o el servidor pide confirmar que se rebasa el límite de crédito. */
export type SaleOutcome =
  | { status: 'done'; id: string; folio: string; total: number; balance: number }
  | { status: 'confirm_credit'; limit: number; available: number; owed: number };

const FIELD_BY_ERROR: Record<string, string> = {
  customer_not_found: 'customerId',
  customer_inactive: 'customerId',
  warehouse_not_found: 'warehouseId',
  invalid_payment_method: 'paymentMethod',
  invalid_initial_payment: 'initialPayment',
  invalid_initial_method: 'initialPaymentMethod',
  discount_exceeds_subtotal: 'globalDiscount',
  lines_required: 'lines',
  refund_method_required: 'refundMethod',
  refund_reason_required: 'reason',
  cancel_reason_required: 'reason',
};

/** Cómo regresó el dinero de una venta cobrada al cancelarla o reducir su total. */
export type RefundOutcome = {
  mode: 'none' | 'anulacion' | 'devolucion';
  refunded: number;
  method: MoneyMethod | null;
};

function refundFrom(
  result: Record<string, Json | undefined>,
  key: 'mode' | 'refund_mode',
): RefundOutcome {
  const mode = result[key];
  const method = result.method ?? result.refund_method;
  return {
    mode: mode === 'anulacion' || mode === 'devolucion' ? mode : 'none',
    refunded: Number(result.refunded ?? 0),
    method:
      method === 'efectivo' || method === 'transferencia' || method === 'tarjeta' ? method : null,
  };
}

function revalidateSales() {
  for (const path of [
    '/ventas',
    '/cuentas-por-cobrar',
    '/inventario',
    '/cotizaciones',
    '/clientes',
    '/caja',
    '/ingresos-egresos',
  ]) {
    revalidatePath(path);
  }
}

function parseDetail(details: string | null | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(details ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Traduce los errores de las RPCs de venta; algunos llevan datos en `detail`. */
async function saleFailure(
  supabase: Supabase,
  error: RpcError,
  warehouseId?: string,
): Promise<ActionResult<never>> {
  const detail = parseDetail(error.details);

  if (error.message === 'insufficient_stock') {
    const warehouse = warehouseId
      ? (await supabase.from('warehouses').select('name').eq('id', warehouseId).maybeSingle()).data
      : null;
    const available = Number(detail.available ?? 0);
    const needed = Number(detail.needed ?? 0);
    const unit = typeof detail.unit === 'string' ? detail.unit : 'pieza';
    const message = `No alcanza la existencia de ${String(detail.product ?? 'ese producto')}: en ${
      warehouse?.name ?? 'ese almacén'
    } hay ${formatNumber(available)} ${unitLabel(unit, available)} y la venta pide ${formatNumber(needed)}.`;
    return fail(message, { lines: message });
  }

  if (error.message === 'credit_limit_exceeded') {
    const message = `Rebasa el límite de crédito: al cliente le quedan ${formatCurrency(
      Number(detail.available ?? 0),
    )} y esta venta deja ${formatCurrency(Number(detail.owed ?? 0))} a crédito. Cobra un pago inicial o pide que la autorice alguien con permiso.`;
    return fail(message, { paymentMethod: message });
  }

  if (error.message === 'permission_denied' && error.details === 'ventas.cancelar') {
    const message =
      'Bajar el total de lo ya cobrado regresa dinero al cliente y requiere el permiso de cancelar ventas.';
    return fail(message, { lines: message });
  }

  const message = rpcErrorMessage(error);
  const field = FIELD_BY_ERROR[error.message];
  return field ? fail(message, { [field]: message }) : fail(message);
}

function outcomeFrom(data: Json | null): SaleOutcome {
  const result =
    data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : ({} as Record<string, Json | undefined>);
  return {
    status: 'done',
    id: String(result.sale_id ?? ''),
    folio: String(result.folio ?? ''),
    total: Number(result.total ?? 0),
    balance: Number(result.balance ?? 0),
  };
}

function confirmOutcome(error: RpcError): SaleOutcome {
  const detail = parseDetail(error.details);
  return {
    status: 'confirm_credit',
    limit: Number(detail.limit ?? 0),
    available: Number(detail.available ?? 0),
    owed: Number(detail.owed ?? 0),
  };
}

/** Registra una venta (RPC `register_sale`). */
export async function registerSaleAction(input: SaleInput): Promise<ActionResult<SaleOutcome>> {
  const auth = await requirePermission('ventas.crear');
  if (!auth.ok) return auth;

  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;
  const onCredit = v.paymentMethod === 'credito';

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('register_sale', {
    payload: {
      customer_id: v.customerId,
      warehouse_id: v.warehouseId,
      payment_method: v.paymentMethod,
      initial_payment: onCredit ? v.initialPayment : 0,
      initial_payment_method: onCredit && v.initialPayment > 0 ? v.initialPaymentMethod : null,
      global_discount: v.globalDiscount,
      notes: v.notes ?? null,
      allow_over_credit: v.allowOverCredit ?? false,
      lines: v.lines.map((l) => ({
        presentation_id: l.presentationId,
        qty: l.qty,
        unit_price: l.unitPrice ?? null,
        line_discount_pct: l.lineDiscountPct,
      })),
    } as Json,
  });
  if (error) {
    if (error.message === 'credit_limit_confirm') return ok(confirmOutcome(error));
    return saleFailure(supabase, error, v.warehouseId);
  }

  revalidateSales();
  return ok(outcomeFrom(data));
}

/** Convierte una cotización vigente en venta con sus precios (RPC `convert_quote_to_sale`). */
export async function convertQuoteAction(
  input: ConvertQuoteInput,
): Promise<ActionResult<SaleOutcome>> {
  const auth = await requirePermission('cotizaciones.convertir');
  if (!auth.ok) return auth;

  const parsed = convertQuoteSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;
  const onCredit = v.paymentMethod === 'credito';

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('convert_quote_to_sale', {
    p_quote_id: v.quoteId,
    p_warehouse_id: v.warehouseId,
    p_payment: {
      payment_method: v.paymentMethod,
      initial_payment: onCredit ? v.initialPayment : 0,
      initial_payment_method: onCredit && v.initialPayment > 0 ? v.initialPaymentMethod : null,
      allow_over_credit: v.allowOverCredit ?? false,
    } as Json,
  });
  if (error) {
    if (error.message === 'credit_limit_confirm') return ok(confirmOutcome(error));
    return saleFailure(supabase, error, v.warehouseId);
  }

  revalidateSales();
  return ok(outcomeFrom(data));
}

/** Modifica líneas, descuento y notas de una venta activa (RPC `update_sale`). */
export async function updateSaleAction(
  input: UpdateSaleInput,
): Promise<
  ActionResult<{ id: string; folio: string; total: number; refund: RefundOutcome; charged: number }>
> {
  const auth = await requirePermission('ventas.modificar');
  if (!auth.ok) return auth;

  const parsed = updateSaleSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('update_sale', {
    payload: {
      id: v.id,
      global_discount: v.globalDiscount,
      notes: v.notes ?? null,
      reason: v.reason ?? null,
      refund_method: v.refundMethod,
      lines: v.lines.map((l) => ({
        presentation_id: l.presentationId,
        qty: l.qty,
        unit_price: l.unitPrice ?? null,
        line_discount_pct: l.lineDiscountPct,
      })),
    } as Json,
  });
  if (error) {
    const { data: sale } = await supabase
      .from('sales')
      .select('warehouse_id')
      .eq('id', v.id)
      .maybeSingle();
    return saleFailure(supabase, error, sale?.warehouse_id);
  }

  const result = outcomeFrom(data);
  const raw =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, Json | undefined>)
      : {};
  revalidateSales();
  return ok({
    id: result.status === 'done' ? result.id : v.id,
    folio: result.status === 'done' ? result.folio : '',
    total: result.status === 'done' ? result.total : 0,
    refund: refundFrom(raw, 'refund_mode'),
    charged: Number(raw.charged ?? 0),
  });
}

/** Abono a una venta a crédito (RPC `register_payment`). */
export async function registerPaymentAction(
  input: PaymentInput,
): Promise<ActionResult<{ balance: number }>> {
  const auth = await requirePermission('cobranza.registrar_abono');
  if (!auth.ok) return auth;

  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('register_payment', {
    p_sale_id: v.saleId,
    p_amount: v.amount,
    p_method: v.method,
    p_notes: v.notes,
  });
  if (error) {
    if (error.message === 'payment_exceeds_balance') {
      const message = `El abono no puede ser mayor que el saldo (${formatCurrency(
        Number(error.details ?? 0),
      )}).`;
      return fail(message, { amount: message });
    }
    const message = rpcErrorMessage(error);
    return error.message === 'invalid_amount' ? fail(message, { amount: message }) : fail(message);
  }

  revalidateSales();
  const result = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  return ok({ balance: Number((result as Record<string, Json | undefined>).balance ?? 0) });
}

/**
 * Cancela una venta activa (RPC `cancel_sale`): regresa el inventario y, si
 * estaba cobrada, anula o devuelve el dinero. Con `damaged` el producto sale
 * enseguida como merma.
 */
export async function cancelSaleAction(
  input: CancelSaleInput,
): Promise<ActionResult<RefundOutcome & { shrinkage: number }>> {
  const auth = await requirePermission('ventas.cancelar');
  if (!auth.ok) return auth;

  const parsed = cancelSaleSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cancel_sale', {
    p_sale_id: parsed.data.saleId,
    p_reason: parsed.data.reason,
    p_refund_method: parsed.data.refundMethod ?? undefined,
    p_damaged: parsed.data.damaged ?? false,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    const field = FIELD_BY_ERROR[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }

  const raw =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, Json | undefined>)
      : {};
  revalidateSales();
  return ok({ ...refundFrom(raw, 'mode'), shrinkage: Number(raw.shrinkage ?? 0) });
}

/** Historial y adeudos de un cliente para las tabs de su ficha (lectura bajo demanda). */
export async function getCustomerHistoryAction(
  customerId: string,
): Promise<ActionResult<CustomerHistory>> {
  const auth = await requireAnyPermission([
    'ventas.ver',
    'cobranza.ver',
    'cotizaciones.ver',
    'clientes.ver',
  ]);
  if (!auth.ok) return auth;
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) return fail('El cliente no existe.');

  try {
    return ok(await getCustomerHistory(customerId));
  } catch {
    return fail('No se pudo cargar el historial del cliente.');
  }
}
