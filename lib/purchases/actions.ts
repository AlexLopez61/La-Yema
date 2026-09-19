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
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { purchaseSchema, type PurchaseInput } from '@/lib/purchases/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

/** Errores de la RPC que pertenecen a un campo del formulario. */
const FIELD_BY_ERROR: Record<string, string> = {
  supplier_not_found: 'supplierId',
  supplier_inactive: 'supplierId',
  warehouse_not_found: 'warehouseId',
  invalid_payment_method: 'paymentMethod',
  invalid_date: 'date',
  lines_required: 'lines',
};

/**
 * Registra una compra (RPC `receive_purchase`): compra y líneas, entradas al
 * inventario, precio de compra, historial de precios y egreso automático.
 */
export async function receivePurchaseAction(
  input: PurchaseInput,
): Promise<ActionResult<{ id: string; folio: string; total: number; qtyBase: number }>> {
  const auth = await requirePermission('compras.registrar');
  if (!auth.ok) return auth;

  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  if (v.date > todayIsoEnMexico()) {
    const message = rpcErrorMessage({ message: 'invalid_date' });
    return fail(message, { date: message });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('receive_purchase', {
    payload: {
      supplier_id: v.supplierId,
      warehouse_id: v.warehouseId,
      payment_method: v.paymentMethod,
      date: v.date,
      notes: v.notes ?? null,
      lines: v.lines.map((l) => ({
        presentation_id: l.presentationId,
        qty: l.qty,
        unit_price: l.unitPrice,
      })),
    } as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    const field = FIELD_BY_ERROR[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }

  const result =
    data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : ({} as Record<string, Json | undefined>);

  revalidatePath('/compras');
  revalidatePath('/inventario');
  revalidatePath('/proveedores');
  return ok({
    id: String(result.purchase_id ?? ''),
    folio: String(result.folio ?? ''),
    total: Number(result.total ?? 0),
    qtyBase: Number(result.qty_base ?? 0),
  });
}
