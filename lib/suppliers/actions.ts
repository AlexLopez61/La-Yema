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
import { requirePermission } from '@/lib/auth/requirePermission';
import { toNull } from '@/lib/forms';
import {
  supplierProductsSchema,
  supplierSchema,
  updateSupplierSchema,
  type SupplierInput,
  type SupplierProductsInput,
  type UpdateSupplierInput,
} from '@/lib/suppliers/schemas';
import { createClient } from '@/lib/supabase/server';

const PATH = '/proveedores';

function toRow(s: ReturnType<typeof supplierSchema.parse>) {
  return {
    name: s.name,
    company: toNull(s.company),
    phone: toNull(s.phone),
    email: toNull(s.email),
    address: toNull(s.address),
    notes: toNull(s.notes),
  };
}

/** Alta de proveedor (RLS `proveedores.crear`; folio por trigger). */
export async function createSupplierAction(
  input: SupplierInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('proveedores.crear');
  if (!auth.ok) return auth;

  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('suppliers')
    // El trigger assign_folio sustituye la cadena vacía por el folio consecutivo.
    .insert({ ...toRow(parsed.data), folio: '' })
    .select('id, folio')
    .single();
  if (error || !data) return fail(rpcErrorMessage(error));

  await logActivity(supabase, 'proveedor.creado', 'supplier', data.id, {
    name: parsed.data.name,
    folio: data.folio,
  });
  revalidatePath(PATH);
  return ok({ id: data.id });
}

/** Edición de proveedor (RLS `proveedores.editar`). */
export async function updateSupplierAction(
  input: UpdateSupplierInput,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('proveedores.editar');
  if (!auth.ok) return auth;

  const parsed = updateSupplierSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, ...rest } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('suppliers')
    .update(toRow(rest))
    .eq('id', id)
    .select('id');
  if (error) return fail(rpcErrorMessage(error));
  if (!data || data.length === 0)
    return fail('El proveedor no existe o no tienes permiso para editarlo.');

  await logActivity(supabase, 'proveedor.editado', 'supplier', id, { name: rest.name });
  revalidatePath(PATH);
  return ok(undefined);
}

/** Desactiva o reactiva un proveedor (`proveedores.desactivar`). */
export async function setSupplierActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('proveedores.desactivar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('suppliers')
    .update({ is_active: active })
    .eq('id', id)
    .select('id, name');
  if (error) return fail(rpcErrorMessage(error));
  const row = data?.[0];
  if (!row) return fail('El proveedor no existe o no tienes permiso para cambiarlo.');

  await logActivity(
    supabase,
    active ? 'proveedor.reactivado' : 'proveedor.desactivado',
    'supplier',
    id,
    {
      name: row.name,
    },
  );
  revalidatePath(PATH);
  return ok(undefined);
}

/** Reemplaza los productos que surte el proveedor (RPC `set_supplier_products`). */
export async function setSupplierProductsAction(
  input: SupplierProductsInput,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('proveedores.editar');
  if (!auth.ok) return auth;

  const parsed = supplierProductsSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_supplier_products', {
    p_supplier_id: parsed.data.supplierId,
    p_product_ids: parsed.data.productIds,
  });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(PATH);
  return ok(undefined);
}
