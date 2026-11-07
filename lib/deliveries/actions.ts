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
import { DELIVERY_BUCKET } from '@/lib/deliveries/queries';
import {
  collectPaymentSchema,
  completeDeliverySchema,
  deliverySettingsSchema,
  deliveryStatusSchema,
  assignDeliveriesSchema,
  driverDebtPaymentSchema,
  rescheduleDeliverySchema,
  routeDriverSchema,
  routeExpenseSchema,
  routeFloatSchema,
  routeKeySchema,
  routeOrderSchema,
  settleRouteSchema,
  vehicleSchema,
  voidDebtPaymentSchema,
  voidRouteExpenseSchema,
  type CollectPaymentInput,
  type AssignDeliveriesInput,
  type DeliverySettingsInput,
  type DeliveryStatusInput,
  type DriverDebtPaymentInput,
  type RescheduleDeliveryInput,
  type RouteDriverInput,
  type RouteFloatInput,
  type RouteKeyInput,
  type RouteOrderInput,
  type SettleRouteInput,
  type VoidDebtPaymentInput,
  type VoidRouteExpenseInput,
} from '@/lib/deliveries/schemas';
import { formatCurrency } from '@/lib/i18n/formatters';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Quien opera paradas: el conductor, la oficina o el despacho (la RPC afina). */
const STOP_PERMISSIONS = ['entregas.marcar', 'entregas.despachar'] as const;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function revalidateDeliveries(money = false) {
  const paths = ['/entregas', '/pedidos', '/ventas'];
  if (money) {
    paths.push('/cuentas-por-cobrar', '/caja', '/ingresos-egresos', '/clientes', '/actividad');
  }
  for (const path of paths) revalidatePath(path);
}

function paymentError(error: { message: string; details?: string | null }): string {
  if (error.message === 'payment_exceeds_balance') {
    return `El cobro no puede ser mayor que el saldo (${formatCurrency(Number(error.details ?? 0))}).`;
  }
  return rpcErrorMessage(error);
}

/** Sube una imagen del FormData al bucket; null si no vino. */
async function uploadImage(
  supabase: Supabase,
  file: FormDataEntryValue | null,
  folder: string,
  name: string,
): Promise<ActionResult<string | null>> {
  if (!(file instanceof Blob) || file.size === 0) return ok(null);
  if (!IMAGE_TYPES.has(file.type)) return fail('La imagen debe ser PNG, JPG o WebP.');
  if (file.size > MAX_IMAGE_BYTES) return fail('La imagen pesa más de 5 MB.');
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${folder}/${name}-${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(DELIVERY_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    console.error('deliveries: upload', path, error.message);
    return fail('No se pudo guardar la imagen. Revisa la conexión e inténtalo de nuevo.');
  }
  return ok(path);
}

// ---------------------------------------------------------------------------
// Paradas
// ---------------------------------------------------------------------------

/** En camino, no entregada (con motivo) o de regreso a por entregar. */
export async function setDeliveryStatusAction(
  input: DeliveryStatusInput,
): Promise<ActionResult<{ folio: string }>> {
  const auth = await requireAnyPermission(STOP_PERMISSIONS);
  if (!auth.ok) return auth;

  const parsed = deliveryStatusSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('set_delivery_status', {
    p_sale_id: v.saleId,
    p_status: v.status,
    payload: {
      reason: v.reason ?? null,
      notes: v.notes ?? null,
      lat: v.point?.lat ?? null,
      lng: v.point?.lng ?? null,
      accuracy: v.point?.accuracy ?? null,
    },
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateDeliveries();
  return ok({ folio: String((data as { folio?: string } | null)?.folio ?? '') });
}

/**
 * Entrega con su prueba. FormData: saleId, receivedBy, notes, paymentAmount,
 * paymentMethod, lat, lng, accuracy, y las imágenes `signature` y `photo`.
 */
export async function completeDeliveryAction(
  formData: FormData,
): Promise<ActionResult<{ folio: string; paid: number; balance: number }>> {
  const auth = await requireAnyPermission(STOP_PERMISSIONS);
  if (!auth.ok) return auth;

  const parsed = completeDeliverySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;
  const collect = (v.paymentAmount ?? 0) > 0;
  if (collect && !v.paymentMethod) {
    return fail(INVALID_DATA_MESSAGE, { paymentMethod: 'Elige cómo pagó' });
  }

  const supabase = await createClient();
  const folder = `pruebas/${v.saleId}`;
  const signature = await uploadImage(supabase, formData.get('signature'), folder, 'firma');
  if (!signature.ok) return signature;
  const photo = await uploadImage(supabase, formData.get('photo'), folder, 'foto');
  if (!photo.ok) return photo;

  const payload: Json = {
    received_by: v.receivedBy ?? null,
    notes: v.notes ?? null,
    signature_path: signature.data,
    photo_path: photo.data,
    lat: v.lat ?? null,
    lng: v.lng ?? null,
    accuracy: v.accuracy ?? null,
    payment: collect ? { amount: v.paymentAmount ?? 0, method: v.paymentMethod ?? null } : null,
  };
  const { data, error } = await supabase.rpc('complete_delivery', {
    p_sale_id: v.saleId,
    payload,
  });
  if (error) {
    const message = paymentError(error);
    if (error.message === 'received_by_required' || error.message === 'invalid_received_by') {
      return fail(message, { receivedBy: message });
    }
    if (error.message === 'payment_exceeds_balance' || error.message === 'invalid_amount') {
      return fail(message, { paymentAmount: message });
    }
    return fail(message);
  }
  const r = (data ?? {}) as { folio?: string; paid?: number; balance?: number };
  revalidateDeliveries(collect);
  return ok({ folio: r.folio ?? '', paid: Number(r.paid ?? 0), balance: Number(r.balance ?? 0) });
}

/** Cobro en la ruta sin cambiar el estado de la parada. */
export async function collectDeliveryPaymentAction(
  input: CollectPaymentInput,
): Promise<ActionResult<{ balance: number }>> {
  const auth = await requirePermission('entregas.cobrar');
  if (!auth.ok) return auth;

  const parsed = collectPaymentSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('collect_delivery_payment', {
    p_sale_id: v.saleId,
    p_amount: v.amount,
    p_method: v.method,
    p_notes: v.notes,
  });
  if (error) {
    const message = paymentError(error);
    return error.message === 'payment_exceeds_balance' || error.message === 'invalid_amount'
      ? fail(message, { amount: message })
      : fail(message);
  }
  revalidateDeliveries(true);
  return ok({ balance: Number((data as { balance?: number } | null)?.balance ?? 0) });
}

/** Otra fecha u otra camioneta para una parada que no se entregó. */
export async function rescheduleDeliveryAction(
  input: RescheduleDeliveryInput,
): Promise<ActionResult<{ folio: string }>> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;

  const parsed = rescheduleDeliverySchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('reschedule_delivery', {
    p_sale_id: v.saleId,
    p_date: v.date,
    p_vehicle_id: v.vehicleId,
    p_reason: v.reason,
  });
  if (error) {
    if (error.message === 'invalid_delivery_date') {
      const message = 'Elige hoy o un día posterior.';
      return fail(message, { date: message });
    }
    return fail(rpcErrorMessage(error));
  }
  revalidateDeliveries();
  return ok({ folio: String((data as { folio?: string } | null)?.folio ?? '') });
}

// ---------------------------------------------------------------------------
// Ruta
// ---------------------------------------------------------------------------

export async function setRouteOrderAction(input: RouteOrderInput): Promise<ActionResult<null>> {
  const auth = await requireAnyPermission(STOP_PERMISSIONS);
  if (!auth.ok) return auth;
  const parsed = routeOrderSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_route_order', {
    p_date: parsed.data.date,
    p_vehicle: parsed.data.vehicleId,
    p_sale_ids: parsed.data.saleIds,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateDeliveries();
  return ok(null);
}

export async function assignRouteDriverAction(
  input: RouteDriverInput,
): Promise<ActionResult<null>> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;
  const parsed = routeDriverSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('assign_route_driver', {
    p_date: parsed.data.date,
    p_vehicle: parsed.data.vehicleId,
    // La RPC acepta null («sin conductor»); los tipos generados no lo reflejan.
    p_driver: parsed.data.driverId as string,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateDeliveries();
  return ok(null);
}

export async function startRouteAction(input: RouteKeyInput): Promise<ActionResult<null>> {
  const auth = await requireAnyPermission(STOP_PERMISSIONS);
  if (!auth.ok) return auth;
  const parsed = routeKeySchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('start_delivery_route', {
    p_date: parsed.data.date,
    p_vehicle: parsed.data.vehicleId,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateDeliveries();
  return ok(null);
}

export async function finishRouteAction(input: RouteKeyInput): Promise<ActionResult<null>> {
  const auth = await requireAnyPermission(STOP_PERMISSIONS);
  if (!auth.ok) return auth;
  const parsed = routeKeySchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('finish_delivery_route', {
    p_date: parsed.data.date,
    p_vehicle: parsed.data.vehicleId,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateDeliveries();
  return ok(null);
}

/**
 * Hacer cuentas: esperado = fondo + cobrado en efectivo − gastos. Si no cuadra
 * el motivo es obligatorio y un faltante queda a cargo del conductor. Antes de
 * que un corte la tome, la misma acción corrige la liquidación.
 */
export async function settleRouteAction(input: SettleRouteInput): Promise<
  ActionResult<{
    expected: number;
    counted: number;
    difference: number;
    debt: number;
    driver: string | null;
    corrected: boolean;
  }>
> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;
  const parsed = settleRouteSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('settle_delivery_route', {
    p_date: v.date,
    p_vehicle: v.vehicleId,
    p_counted: v.counted,
    p_notes: v.notes,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    if (error.message === 'invalid_counted_cash') return fail(message, { counted: message });
    if (error.message === 'settle_reason_required' || error.message === 'invalid_notes') {
      return fail(message, { notes: message });
    }
    return fail(message);
  }
  const r = (data ?? {}) as {
    expected?: number;
    counted?: number;
    difference?: number;
    debt?: number;
    driver?: string | null;
    corrected?: boolean;
  };
  revalidateDeliveries(true);
  return ok({
    expected: Number(r.expected ?? 0),
    counted: Number(r.counted ?? 0),
    difference: Number(r.difference ?? 0),
    debt: Number(r.debt ?? 0),
    driver: r.driver ?? null,
    corrected: r.corrected === true,
  });
}

// ---------------------------------------------------------------------------
// Por asignar (0034)
// ---------------------------------------------------------------------------

/**
 * Asigna pedidos a una camioneta (su repartidor del día) o los regresa al
 * buzón (`vehicleId: null`); con `date`, también les cambia el día.
 */
export async function assignDeliveriesAction(
  input: AssignDeliveriesInput,
): Promise<ActionResult<{ assigned: number; vehicle: string | null; driver: string | null }>> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;
  const parsed = assignDeliveriesSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('assign_deliveries', {
    p_sale_ids: v.saleIds,
    // La RPC acepta null (de regreso al buzón); los tipos generados no lo reflejan.
    p_vehicle: v.vehicleId as string,
    p_date: v.date,
  });
  if (error) {
    const folio = error.details ? ` (${error.details})` : '';
    if (error.message === 'route_finished') {
      return fail(
        `Esa camioneta ya terminó su ruta de ese día${folio}: elige otra o cambia el día.`,
      );
    }
    if (error.message === 'delivery_not_assignable') {
      return fail(`Un pedido ya salió o no se entregó${folio}: muévelo desde el Tablero.`);
    }
    return fail(rpcErrorMessage(error));
  }
  const r = (data ?? {}) as { assigned?: number; vehicle?: string | null; driver?: string | null };
  revalidateDeliveries();
  return ok({
    assigned: Number(r.assigned ?? 0),
    vehicle: r.vehicle ?? null,
    driver: r.driver ?? null,
  });
}

// ---------------------------------------------------------------------------
// El dinero del repartidor: fondo, gastos y adeudos (0033)
// ---------------------------------------------------------------------------

/** Fondo de cambio de una ruta de hoy en adelante (0 = quitarlo). */
export async function setRouteFloatAction(input: RouteFloatInput): Promise<ActionResult<null>> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;
  const parsed = routeFloatSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_route_float', {
    p_date: v.date,
    p_vehicle: v.vehicleId,
    p_amount: v.amount,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    return error.message === 'invalid_amount' ? fail(message, { amount: message }) : fail(message);
  }
  revalidateDeliveries(true);
  return ok(null);
}

/**
 * Gasto pagado con lo cobrado en la ruta. FormData: `date`, `vehicleId`,
 * `amount`, `kind`, `notes` y la foto del ticket en `receipt` (obligatoria).
 */
export async function registerRouteExpenseAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('entregas.cobrar');
  if (!auth.ok) return auth;
  const parsed = routeExpenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;
  const file = formData.get('receipt');
  if (!(file instanceof Blob) || file.size === 0) {
    return fail(INVALID_DATA_MESSAGE, { receipt: 'Toma la foto del ticket' });
  }

  const supabase = await createClient();
  const receipt = await uploadImage(supabase, file, `gastos/${v.vehicleId}/${v.date}`, 'ticket');
  if (!receipt.ok) return fail(receipt.error, { receipt: receipt.error });

  const { data, error } = await supabase.rpc('register_route_expense', {
    p_date: v.date,
    p_vehicle: v.vehicleId,
    payload: {
      amount: v.amount,
      kind: v.kind,
      notes: v.notes ?? null,
      receipt_path: receipt.data,
    },
  });
  if (error) {
    // El ticket no sirve sin su gasto.
    if (receipt.data) await supabase.storage.from(DELIVERY_BUCKET).remove([receipt.data]);
    const message = rpcErrorMessage(error);
    if (error.message === 'invalid_amount') return fail(message, { amount: message });
    if (error.message === 'expense_notes_required' || error.message === 'invalid_notes') {
      return fail(message, { notes: message });
    }
    return fail(message);
  }
  revalidateDeliveries(true);
  return ok({ id: String((data as { id?: string } | null)?.id ?? '') });
}

/** Quita un gasto capturado por error (con motivo) mientras la ruta no se liquide. */
export async function voidRouteExpenseAction(
  input: VoidRouteExpenseInput,
): Promise<ActionResult<null>> {
  const auth = await requireAnyPermission(['entregas.cobrar', 'entregas.despachar']);
  if (!auth.ok) return auth;
  const parsed = voidRouteExpenseSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { error } = await supabase.rpc('void_route_expense', {
    p_expense: parsed.data.expenseId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    return error.message === 'void_reason_required'
      ? fail(message, { reason: message })
      : fail(message);
  }
  revalidateDeliveries(true);
  return ok(null);
}

/** Pago de lo que debe un repartidor: efectivo (entra a la caja), nómina o se le perdona. */
export async function registerDriverDebtPaymentAction(
  input: DriverDebtPaymentInput,
): Promise<ActionResult<{ balance: number }>> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;
  const parsed = driverDebtPaymentSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('register_driver_debt_payment', {
    p_driver: v.driverId,
    p_amount: v.amount,
    p_method: v.method,
    p_notes: v.notes ?? undefined,
  });
  if (error) {
    if (error.message === 'payment_exceeds_balance') {
      const message = `No puede pagar más de lo que debe (${formatCurrency(Number(error.details ?? 0))}).`;
      return fail(message, { amount: message });
    }
    const message = rpcErrorMessage(error);
    if (error.message === 'debt_reason_required' || error.message === 'invalid_notes') {
      return fail(message, { notes: message });
    }
    return fail(message);
  }
  revalidateDeliveries(true);
  return ok({ balance: Number((data as { balance?: number } | null)?.balance ?? 0) });
}

/** Quita un pago de adeudo capturado por error, mientras no esté en un corte. */
export async function voidDriverDebtPaymentAction(
  input: VoidDebtPaymentInput,
): Promise<ActionResult<null>> {
  const auth = await requirePermission('entregas.despachar');
  if (!auth.ok) return auth;
  const parsed = voidDebtPaymentSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { error } = await supabase.rpc('void_driver_debt_payment', {
    p_id: parsed.data.id,
    p_reason: parsed.data.reason,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    return error.message === 'void_reason_required'
      ? fail(message, { reason: message })
      : fail(message);
  }
  revalidateDeliveries(true);
  return ok(null);
}

// ---------------------------------------------------------------------------
// Camionetas y reglas
// ---------------------------------------------------------------------------

/**
 * Alta o edición de una camioneta. FormData: los campos de `vehicleSchema` y,
 * si cambia, la imagen `photo`.
 */
export async function saveVehicleAction(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('entregas.vehiculos');
  if (!auth.ok) return auth;

  const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const photo = await uploadImage(
    supabase,
    formData.get('photo'),
    `vehiculos/${v.id ?? crypto.randomUUID()}`,
    'foto',
  );
  if (!photo.ok) return photo;

  const { data, error } = await supabase.rpc('save_vehicle', {
    payload: {
      id: v.id ?? null,
      name: v.name,
      brand: v.brand ?? null,
      model: v.model ?? null,
      year: v.year ?? null,
      plates: v.plates ?? null,
      color: v.color ?? null,
      driver_id: v.driverId ?? null,
      notes: v.notes ?? null,
      photo_path: photo.data,
      is_active: v.isActive,
    },
  });
  if (error) {
    const message = rpcErrorMessage(error);
    const field = {
      plates_taken: 'plates',
      driver_taken: 'driverId',
      driver_not_found: 'driverId',
      vehicle_name_taken: 'name',
      invalid_name: 'name',
      invalid_vehicle_year: 'year',
    }[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }
  revalidateDeliveries();
  revalidatePath('/configuracion/catalogos');
  revalidatePath('/inventario');
  return ok({ id: String(data) });
}

export async function saveDeliverySettingsAction(
  input: DeliverySettingsInput,
): Promise<ActionResult<null>> {
  const auth = await requirePermission('configuracion.entregas');
  if (!auth.ok) return auth;
  const parsed = deliverySettingsSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('save_delivery_settings', {
    payload: {
      photo_required: parsed.data.photoRequired,
      signature_required: parsed.data.signatureRequired,
    },
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidatePath('/configuracion/entregas');
  revalidateDeliveries();
  return ok(null);
}
