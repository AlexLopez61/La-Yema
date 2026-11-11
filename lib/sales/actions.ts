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
import {
  requireAnyPermission,
  requirePermission,
  type AuthContext,
} from '@/lib/auth/requirePermission';
import { hasPermission } from '@/lib/auth/session';
import type { MoneyMethod } from '@/lib/finance/money';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import type { CreditConfirm, CreditReason, CustomerHistory } from '@/lib/sales/model';
import { getCustomerHistory } from '@/lib/sales/queries';
import { quoteDeliveryPayload } from '@/lib/quotes/schemas';
import {
  cancelSaleSchema,
  confirmNoteSchema,
  convertQuoteSchema,
  dueDateSchema,
  paymentSchema,
  saleDeliverySchema,
  saleSchema,
  updateSaleSchema,
  type CancelSaleInput,
  type ConfirmNoteInput,
  type ConvertQuoteInput,
  type DueDateInput,
  type PaymentInput,
  type SaleDeliveryInput,
  type SaleInput,
  type UpdateSaleInput,
} from '@/lib/sales/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

type Supabase = Awaited<ReturnType<typeof createClient>>;
type RpcError = { message: string; code?: string; details?: string | null };

/**
 * Venta registrada, o el servidor pide confirmar: el cliente tiene pagos
 * atrasados o el saldo rebasa su límite de crédito. Al generar un pedido con
 * repartidor elegido, `assigned` dice a quién quedó o `assignError` por qué
 * se quedó en Entregas › Por asignar (la venta ya está registrada).
 */
export type SaleOutcome =
  | {
      status: 'done';
      id: string;
      folio: string;
      total: number;
      balance: number;
      assigned?: { vehicle: string | null; driver: string | null };
      assignError?: string;
    }
  | CreditConfirm;

const FIELD_BY_ERROR: Record<string, string> = {
  customer_not_found: 'customerId',
  customer_inactive: 'customerId',
  warehouse_not_found: 'warehouseId',
  invalid_payment_method: 'paymentMethod',
  invalid_initial_payment: 'initialPayment',
  invalid_initial_method: 'initialPaymentMethod',
  invalid_schedule: 'dueDate',
  vehicle_required: 'vehicleId',
  vehicle_not_found: 'vehicleId',
  invalid_delivery_date: 'deliveryDate',
  warehouse_not_sellable: 'warehouseId',
  address_not_found: 'deliveryAddressId',
  zone_not_found: 'deliveryZoneId',
  invalid_address_label: 'saveAddressLabel',
  invalid_valid_until: 'validUntil',
  schedule_date_invalid: 'dueDate',
  reschedule_reason_required: 'reason',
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
    '/pedidos',
    '/ventas',
    '/cuentas-por-cobrar',
    '/entregas',
    '/inventario',
    '/cotizaciones',
    '/clientes',
    '/ubicaciones',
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
    )} y esta venta deja ${formatCurrency(Number(detail.owed ?? 0))} a crédito. Deja un anticipo mayor, véndele de contado o pide que la autorice alguien con permiso.`;
    return fail(message, { paymentMethod: message });
  }

  if (error.message === 'customer_overdue') {
    const days = Number(detail.days ?? 0);
    const message = `El cliente tiene ${formatCurrency(Number(detail.overdue ?? 0))} atrasados (${days} ${
      days === 1 ? 'día' : 'días'
    }). Cóbrale en el momento o pide que la autorice alguien con permiso.`;
    return fail(message, { paymentMethod: message });
  }

  if (error.message === 'credit_terms_exceeded') {
    const message = `Esa fecha queda a ${Number(detail.days ?? 0)} días de la venta y el crédito del cliente es de ${Number(
      detail.credit_days ?? 0,
    )}. Elige una fecha anterior o pide que lo autorice alguien con permiso.`;
    return fail(message, { dueDate: message });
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
  const reasons = (Array.isArray(detail.reasons) ? detail.reasons : ['limit']).filter(
    (r): r is CreditReason => r === 'overdue' || r === 'limit' || r === 'terms',
  );
  return {
    status: 'confirm_credit',
    reasons,
    limit: Number(detail.limit ?? 0),
    available: Number(detail.available ?? 0),
    owed: Number(detail.owed ?? 0),
    overdue: Number(detail.overdue ?? 0),
    overdueDays: Number(detail.overdue_days ?? 0),
    creditDays: Number(detail.credit_days ?? 0),
    days: Number(detail.days ?? 0),
  };
}

/** Campos de entrega del payload de las RPCs. */
function deliveryPayload(v: {
  deliveryKind?: 'mostrador' | 'domicilio';
  vehicleId?: string;
  deliveryDate?: string;
  deliveryAddress?: string | null;
  deliveryReferences?: string | null;
  deliveryLocation?: string | null;
  deliveryAddressId?: string;
  deliveryZoneId?: string;
  saveAddressLabel?: string | null;
}) {
  if (v.deliveryKind !== 'domicilio') return { delivery_kind: 'mostrador' };
  // Sin camioneta la venta queda por asignar (0034); al editar, se conserva la que tenía.
  const vehicle = v.vehicleId ? { vehicle_id: v.vehicleId } : {};
  if (v.deliveryAddressId) {
    return {
      delivery_kind: 'domicilio',
      ...vehicle,
      delivery_date: v.deliveryDate ?? null,
      delivery_address_id: v.deliveryAddressId,
    };
  }
  return {
    delivery_kind: 'domicilio',
    ...vehicle,
    delivery_date: v.deliveryDate ?? null,
    delivery_address: v.deliveryAddress ?? null,
    delivery_references: v.deliveryReferences ?? null,
    delivery_location: v.deliveryLocation ?? null,
    delivery_zone_id: v.deliveryZoneId ?? null,
    save_address_label: v.saveAddressLabel ?? null,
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
      pending_payment: onCredit && (v.pendingPayment ?? false),
      ...deliveryPayload(v),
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

/**
 * Repartidor elegido al generar el pedido (Alex 10/11/2026). La venta nace
 * por asignar y aquí se le asigna con la RPC del buzón (`assign_deliveries`):
 * pide `entregas.despachar`, no deja una ruta que ya terminó ese día y deja
 * «Repartidor asignado» en el historial, después de «venta registrada». Si
 * no se puede, el pedido ya quedó registrado: se avisa y queda en Por asignar.
 */
async function assignOnCreate(
  supabase: Supabase,
  auth: AuthContext,
  outcome: SaleOutcome,
  vehicleId: string | undefined,
): Promise<SaleOutcome> {
  if (!vehicleId || outcome.status !== 'done') return outcome;
  const pending = 'El pedido quedó en Entregas › Por asignar.';
  if (!hasPermission(auth.profile, ['entregas.despachar'])) {
    return { ...outcome, assignError: `No tienes permiso para asignar repartidor. ${pending}` };
  }
  const { data, error } = await supabase.rpc('assign_deliveries', {
    p_sale_ids: [outcome.id],
    p_vehicle: vehicleId,
  });
  if (error) {
    return {
      ...outcome,
      assignError:
        error.message === 'route_finished'
          ? `Esa camioneta ya terminó su ruta de ese día. ${pending}`
          : `No se pudo asignar el repartidor: ${rpcErrorMessage(error)} ${pending}`,
    };
  }
  const r = (data ?? {}) as { vehicle?: string | null; driver?: string | null };
  revalidatePath('/entregas');
  return { ...outcome, assigned: { vehicle: r.vehicle ?? null, driver: r.driver ?? null } };
}

/**
 * Confirma la nota como venta (RPC `confirm_note`): guarda la cotización con
 * los precios de hoy y la convierte en la misma transacción, así un crédito
 * por confirmar o la falta de existencia no dejan una cotización a medias.
 */
export async function confirmNoteAction(
  input: ConfirmNoteInput,
): Promise<ActionResult<SaleOutcome>> {
  const auth = await requirePermission('ventas.crear');
  if (!auth.ok) return auth;

  const parsed = confirmNoteSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;
  const onCredit = v.paymentMethod === 'credito';

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('confirm_note', {
    payload: {
      id: v.id ?? null,
      customer_id: v.customerId,
      date: v.date,
      valid_until: v.validUntil,
      proposed_payment: v.proposedPayment,
      global_discount: v.globalDiscount,
      // La camioneta solo entra por `assignOnCreate`, con su permiso y sus reglas.
      ...quoteDeliveryPayload({ ...v, vehicleId: undefined }),
      notes: v.notes ?? null,
      requires_invoice: v.requiresInvoice ?? null,
      lines: v.lines.map((l) => ({
        presentation_id: l.presentationId,
        qty: l.qty,
        unit_price: l.unitPrice ?? null,
        line_discount_pct: l.lineDiscountPct,
      })),
      warehouse_id: v.warehouseId,
      payment_method: v.paymentMethod,
      initial_payment: onCredit ? v.initialPayment : 0,
      initial_payment_method: onCredit && v.initialPayment > 0 ? v.initialPaymentMethod : null,
      pending_payment: onCredit && (v.pendingPayment ?? false),
      allow_over_credit: v.allowOverCredit ?? false,
    } as Json,
  });
  if (error) {
    if (error.message === 'credit_limit_confirm') return ok(confirmOutcome(error));
    return saleFailure(supabase, error, v.warehouseId);
  }

  revalidateSales();
  return ok(await assignOnCreate(supabase, auth.data, outcomeFrom(data), v.assignVehicleId));
}

/**
 * Confirma una cotización guardada como venta, con los precios cotizados
 * (RPC `convert_quote_to_sale`). Confirmar es vender: pide `ventas.crear`.
 */
export async function convertQuoteAction(
  input: ConvertQuoteInput,
): Promise<ActionResult<SaleOutcome>> {
  const auth = await requirePermission('ventas.crear');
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
      pending_payment: onCredit && (v.pendingPayment ?? false),
      // La camioneta solo entra por `assignOnCreate`, con su permiso y sus reglas.
      ...deliveryPayload({ ...v, vehicleId: undefined }),
      allow_over_credit: v.allowOverCredit ?? false,
    } as Json,
  });
  if (error) {
    if (error.message === 'credit_limit_confirm') return ok(confirmOutcome(error));
    return saleFailure(supabase, error, v.warehouseId);
  }

  revalidateSales();
  return ok(await assignOnCreate(supabase, auth.data, outcomeFrom(data), v.assignVehicleId));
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

/** Cambia cómo se entrega una venta que todavía no se entrega (RPC `update_sale_delivery`). */
export async function updateSaleDeliveryAction(
  input: SaleDeliveryInput,
): Promise<ActionResult<null>> {
  const auth = await requirePermission('ventas.modificar');
  if (!auth.ok) return auth;

  const parsed = saleDeliverySchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { error } = await supabase.rpc('update_sale_delivery', {
    p_sale_id: parsed.data.saleId,
    payload: deliveryPayload(parsed.data) as Json,
  });
  if (error) return saleFailure(supabase, error);
  revalidateSales();
  return ok(null);
}

/** Marca (o desmarca) como entregada una venta a domicilio (RPC `set_sale_delivered`). */
export async function setSaleDeliveredAction(
  saleId: string,
  delivered: boolean,
): Promise<ActionResult<null>> {
  const auth = await requirePermission('entregas.marcar');
  if (!auth.ok) return auth;
  if (!/^[0-9a-f-]{36}$/i.test(saleId)) return fail('La venta no existe.');

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_sale_delivered', {
    p_sale_id: saleId,
    p_delivered: delivered,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateSales();
  return ok(null);
}

/**
 * Cambia el vencimiento de una venta a crédito (RPC `reschedule_sale` con un
 * solo pago por el total: lo pagado lo sigue cubriendo y el saldo vence en la
 * fecha nueva). Una venta contra entrega pasa a crédito y deja de cobrarse al
 * entregar; un plan viejo de varias fechas queda en una sola.
 */
export async function changeDueDateAction(
  input: DueDateInput,
): Promise<ActionResult<{ folio: string; dueDate: string }>> {
  const auth = await requirePermission('ventas.modificar');
  if (!auth.ok) return auth;

  const parsed = dueDateSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data: sale } = await supabase
    .from('sales')
    .select('total')
    .eq('id', v.saleId)
    .maybeSingle();
  if (!sale) return fail('La venta no existe.');

  const { data, error } = await supabase.rpc('reschedule_sale', {
    p_sale_id: v.saleId,
    p_schedule: [{ due_date: v.dueDate, amount: Number(sale.total) }] as Json,
    p_reason: v.reason,
  });
  if (error) return saleFailure(supabase, error);

  const raw =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, Json | undefined>)
      : {};
  revalidateSales();
  return ok({ folio: String(raw.folio ?? ''), dueDate: String(raw.due_date ?? v.dueDate) });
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

/** El último pedido de un cliente, para «Repetir» en la nota (RLS de ventas). */
export async function getLastOrderAction(customerId: string): Promise<
  ActionResult<{
    folio: string;
    date: string;
    lines: { presentationId: string; qty: number; label: string }[];
  } | null>
> {
  const auth = await requireAnyPermission(['ventas.crear', 'cotizaciones.crear']);
  if (!auth.ok) return auth;
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) return fail('El cliente no existe.');

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('sales')
    .select(
      'folio, date, sale_lines ( qty, sort_order, presentation_id, products ( name ), product_presentations ( name ) )',
    )
    .eq('customer_id', customerId)
    .eq('status', 'activa')
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return fail('No se pudo cargar el último pedido.');
  if (!data) return ok(null);
  return ok({
    folio: data.folio,
    date: data.date,
    lines: [...(data.sale_lines ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({
        presentationId: l.presentation_id,
        qty: Number(l.qty),
        label: `${l.products.name} · ${l.product_presentations.name}`,
      })),
  });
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
