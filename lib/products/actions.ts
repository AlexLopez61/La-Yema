'use server';

import { revalidatePath } from 'next/cache';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { logActivity } from '@/lib/activity/log';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requireAnyPermission, requirePermission } from '@/lib/auth/requirePermission';
import {
  createProductSchema,
  savePresentationSchema,
  updateProductSchema,
  type CreateProductInput,
  type SavePresentationInput,
  type UpdateProductInput,
} from '@/lib/products/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const PATH = '/inventario';

/** Alta de producto con su presentación inicial (RPC `create_product`). */
export async function createProductAction(
  input: CreateProductInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('productos.crear');
  if (!auth.ok) return auth;

  const parsed = createProductSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { name, baseUnit, minStock, notes, presentation } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_product', {
    p_name: name,
    p_base_unit: baseUnit,
    p_min_stock: minStock,
    p_notes: notes ?? undefined,
    p_presentations: [
      {
        name: presentation.name,
        factor: presentation.factor,
        purchase_price: presentation.purchasePrice,
        general_price: presentation.generalPrice,
        wholesale_price: presentation.wholesalePrice,
        wholesale_min_qty: presentation.wholesaleMinQty ?? null,
        is_default: true,
      },
    ] as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    if (error.message === 'product_name_taken') return fail(message, { name: message });
    return fail(message);
  }

  revalidatePath(PATH);
  return ok({ id: data });
}

/** Edita los datos base del producto (tabla; RLS + trigger de permisos). */
export async function updateProductAction(input: UpdateProductInput): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const parsed = updateProductSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, name, baseUnit, minStock, notes } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .update({ name, base_unit: baseUnit, min_stock: minStock, notes: notes ?? null })
    .eq('id', id)
    .select('id');
  if (error) {
    const message =
      error.code === '23505'
        ? rpcErrorMessage({ message: 'product_name_taken' })
        : rpcErrorMessage(error);
    return error.code === '23505' ? fail(message, { name: message }) : fail(message);
  }
  if (!data || data.length === 0)
    return fail('El producto no existe o no tienes permiso para editarlo.');

  await logActivity(supabase, 'producto.editado', 'product', id, { name });
  revalidatePath(PATH);
  return ok(undefined);
}

/** Desactiva o reactiva un producto (`productos.desactivar`, validado también por trigger). */
export async function setProductActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.desactivar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: active })
    .eq('id', id)
    .select('id, name');
  if (error) return fail(rpcErrorMessage(error));
  const row = data?.[0];
  if (!row) return fail('El producto no existe o no tienes permiso para cambiarlo.');

  await logActivity(
    supabase,
    active ? 'producto.reactivado' : 'producto.desactivado',
    'product',
    id,
    {
      name: row.name,
    },
  );
  revalidatePath(PATH);
  return ok(undefined);
}

/** Alta o edición de una presentación (RPC `save_presentation`). */
export async function savePresentationAction(
  input: SavePresentationInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requireAnyPermission(['productos.editar']);
  if (!auth.ok) return auth;

  const parsed = savePresentationSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const p = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_presentation', {
    p_product_id: p.productId,
    p_id: p.id ?? undefined,
    p_name: p.name,
    p_factor: p.factor,
    p_purchase_price: p.purchasePrice,
    p_general_price: p.generalPrice,
    p_wholesale_price: p.wholesalePrice,
    p_wholesale_min_qty: p.wholesaleMinQty ?? undefined,
    p_is_default: p.isDefault ?? false,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    if (error.message === 'presentation_name_taken') return fail(message, { name: message });
    if (error.message === 'default_required') return fail(message, { isDefault: message });
    return fail(message);
  }

  revalidatePath(PATH);
  return ok({ id: data });
}

/** Desactiva o reactiva una presentación (RPC `set_presentation_active`). */
export async function setPresentationActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_presentation_active', { p_id: id, p_active: active });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(PATH);
  return ok(undefined);
}
