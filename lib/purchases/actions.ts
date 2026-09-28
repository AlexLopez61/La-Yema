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

/** Costo que la compra movió (para ofrecer «Ajustar precios»). */
export type PurchaseCostChange = {
  productId: string;
  label: string;
  from: number;
  to: number;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function readCosts(supabase: Supabase, ids: string[]) {
  const { data } = await supabase
    .from('product_presentations')
    .select('id, name, purchase_price, product_id, products ( name )')
    .in('id', ids);
  return new Map((data ?? []).map((p) => [p.id, p]));
}

/**
 * Registra una compra (RPC `receive_purchase`): compra y líneas, entradas al
 * inventario, precio de compra, historial de precios y egreso automático.
 * Devuelve los costos que cambió (un costo que estaba en 0 no cuenta: no hay
 * nada que trasladar a los precios).
 */
export async function receivePurchaseAction(input: PurchaseInput): Promise<
  ActionResult<{
    id: string;
    folio: string;
    total: number;
    qtyBase: number;
    costChanges: PurchaseCostChange[];
  }>
> {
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
  const presentationIds = v.lines.map((l) => l.presentationId);
  const before = await readCosts(supabase, presentationIds);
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

  const after = await readCosts(supabase, presentationIds);
  const costChanges = presentationIds.flatMap((id) => {
    const from = Number(before.get(id)?.purchase_price ?? 0);
    const now = after.get(id);
    const to = Number(now?.purchase_price ?? 0);
    return now && from > 0 && to !== from
      ? [{ productId: now.product_id, label: `${now.products.name} · ${now.name}`, from, to }]
      : [];
  });

  revalidatePath('/compras');
  revalidatePath('/inventario');
  revalidatePath('/proveedores');
  return ok({
    id: String(result.purchase_id ?? ''),
    folio: String(result.folio ?? ''),
    total: Number(result.total ?? 0),
    qtyBase: Number(result.qty_base ?? 0),
    costChanges,
  });
}
