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
import { formatNumber } from '@/lib/i18n/formatters';
import {
  adjustStockSchema,
  shrinkageSchema,
  transferStockSchema,
  type AdjustStockInput,
  type ShrinkageInput,
  type TransferStockInput,
} from '@/lib/inventory/schemas';
import { unitLabel } from '@/lib/products/model';
import { createClient } from '@/lib/supabase/server';

const PATH = '/inventario';

type Supabase = Awaited<ReturnType<typeof createClient>>;
type RpcError = { message: string; code?: string; details?: string | null };

/** Cantidad capturada → unidad base, con el factor que hoy tiene la presentación. */
async function toBaseQty(
  supabase: Supabase,
  productId: string,
  presentationId: string | null,
  qty: number,
): Promise<ActionResult<number>> {
  if (!presentationId) return ok(round3(qty));
  const { data } = await supabase
    .from('product_presentations')
    .select('factor')
    .eq('id', presentationId)
    .eq('product_id', productId)
    .maybeSingle();
  if (!data) {
    const message = 'La presentación no pertenece a este producto.';
    return fail(message, { presentationId: message });
  }
  return ok(round3(qty * Number(data.factor)));
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Traduce el error de la RPC; la existencia insuficiente dice cuánto hay y dónde. */
async function stockFailure(
  supabase: Supabase,
  error: RpcError,
  productId: string,
  warehouseId: string,
): Promise<ActionResult<never>> {
  if (error.message !== 'insufficient_stock') return fail(rpcErrorMessage(error));

  const available = Number(error.details ?? 0);
  const [product, warehouse] = await Promise.all([
    supabase.from('products').select('base_unit').eq('id', productId).maybeSingle(),
    supabase.from('warehouses').select('name').eq('id', warehouseId).maybeSingle(),
  ]);
  const unit = unitLabel(product.data?.base_unit ?? 'pieza', available);
  const where = warehouse.data?.name ?? 'ese almacén';
  const message =
    available > 0
      ? `No alcanza la existencia: en ${where} solo hay ${formatNumber(available)} ${unit}.`
      : `No alcanza la existencia: en ${where} no hay ${unitLabel(product.data?.base_unit ?? 'pieza', 2)} de este producto.`;
  return fail(message, { qty: message });
}

/** Ajuste de existencias (RPC `adjust_stock`). */
export async function adjustStockAction(
  input: AdjustStockInput,
): Promise<ActionResult<{ qtyBase: number }>> {
  const auth = await requirePermission('inventario.ajustar');
  if (!auth.ok) return auth;

  const parsed = adjustStockSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const base = await toBaseQty(supabase, v.productId, v.presentationId, v.qty);
  if (!base.ok) return base;
  const qtyBase = v.direction === 'out' ? -base.data : base.data;

  const { error } = await supabase.rpc('adjust_stock', {
    p_warehouse_id: v.warehouseId,
    p_product_id: v.productId,
    p_qty_base: qtyBase,
    p_reason: v.reason,
    p_notes: v.notes,
  });
  if (error) return stockFailure(supabase, error, v.productId, v.warehouseId);

  revalidatePath(PATH);
  return ok({ qtyBase });
}

/** Traslado entre almacenes (RPC `transfer_stock`; falla si el origen no alcanza). */
export async function transferStockAction(
  input: TransferStockInput,
): Promise<ActionResult<{ qtyBase: number }>> {
  const auth = await requirePermission('inventario.trasladar');
  if (!auth.ok) return auth;

  const parsed = transferStockSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const base = await toBaseQty(supabase, v.productId, v.presentationId, v.qty);
  if (!base.ok) return base;

  const { error } = await supabase.rpc('transfer_stock', {
    p_from_warehouse_id: v.warehouseId,
    p_to_warehouse_id: v.toWarehouseId,
    p_product_id: v.productId,
    p_qty_base: base.data,
    p_notes: v.notes,
  });
  if (error) {
    if (error.message === 'same_warehouse') {
      const message = rpcErrorMessage(error);
      return fail(message, { toWarehouseId: message });
    }
    return stockFailure(supabase, error, v.productId, v.warehouseId);
  }

  revalidatePath(PATH);
  return ok({ qtyBase: base.data });
}

/** Merma (RPC `register_shrinkage`): movimiento + egreso automático por el costo. */
export async function registerShrinkageAction(
  input: ShrinkageInput,
): Promise<ActionResult<{ qtyBase: number; amount: number }>> {
  const auth = await requirePermission('inventario.merma');
  if (!auth.ok) return auth;

  const parsed = shrinkageSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const base = await toBaseQty(supabase, v.productId, v.presentationId, v.qty);
  if (!base.ok) return base;

  const { data, error } = await supabase.rpc('register_shrinkage', {
    p_warehouse_id: v.warehouseId,
    p_product_id: v.productId,
    p_qty_base: base.data,
    p_notes: v.notes,
    p_reason: v.reason,
  });
  if (error) return stockFailure(supabase, error, v.productId, v.warehouseId);

  const amount =
    data && typeof data === 'object' && !Array.isArray(data) ? Number(data.amount ?? 0) : 0;

  revalidatePath(PATH);
  return ok({ qtyBase: base.data, amount });
}

/**
 * Configuración › Inventario (0039): prende o apaga el control de inventario.
 * Cambia el menú y lo que ve cada pantalla, así que se revalida todo el layout.
 */
export async function saveInventorySettingsAction(enabled: boolean): Promise<ActionResult<null>> {
  const auth = await requirePermission('configuracion.inventario');
  if (!auth.ok) return auth;
  if (typeof enabled !== 'boolean') return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('save_inventory_settings', { p_enabled: enabled });
  if (error) return fail(rpcErrorMessage(error));
  revalidatePath('/', 'layout');
  return ok(null);
}
