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
 * Costo por unidad que la compra movió (para ofrecer «Ajustar precios»). Desde
 * la 0025 la compra cambia el costo del producto y con él el de todas sus
 * presentaciones.
 */
export type PurchaseCostChange = {
  productId: string;
  productName: string;
  /** Unidad base: «pieza», «litro». */
  baseUnit: string;
  from: number;
  to: number;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Costo por unidad de los productos de las presentaciones compradas. */
async function readUnitCosts(supabase: Supabase, presentationIds: string[]) {
  const { data } = await supabase
    .from('product_presentations')
    .select('product_id, products ( name, base_unit, unit_cost )')
    .in('id', presentationIds);
  return new Map(
    (data ?? []).map((p) => [
      p.product_id,
      { name: p.products.name, baseUnit: p.products.base_unit, cost: Number(p.products.unit_cost) },
    ]),
  );
}

/**
 * Registra una compra (RPC `receive_purchase`): compra y líneas, entradas al
 * inventario, costo por unidad de cada producto, historial de precios y egreso
 * automático. Devuelve los costos por unidad que cambió (uno que estaba en 0
 * no cuenta: no hay nada que trasladar a los precios).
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
  const before = await readUnitCosts(supabase, presentationIds);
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

  const after = await readUnitCosts(supabase, presentationIds);
  const costChanges = [...after].flatMap(([productId, now]) => {
    const from = before.get(productId)?.cost ?? 0;
    return from > 0 && now.cost !== from
      ? [{ productId, productName: now.name, baseUnit: now.baseUnit, from, to: now.cost }]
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
