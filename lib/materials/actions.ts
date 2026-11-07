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
import { materialSchema, type MaterialInput } from '@/lib/materials/schemas';
import { createClient } from '@/lib/supabase/server';

const PATH = '/inventario';

/**
 * Alta o edición de un material (RPC `save_material`, `productos.editar`). Si
 * cambia el costo, la base recalcula el de las presentaciones que lo llevan;
 * sus precios no se mueven solos.
 */
export async function saveMaterialAction(
  input: MaterialInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const parsed = materialSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const m = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_material', {
    payload: {
      id: m.id ?? null,
      name: m.name,
      unit: m.unit,
      cost: m.cost,
      notes: m.notes ?? null,
    },
  });
  if (error) {
    const message = rpcErrorMessage(error);
    if (error.message === 'material_name_taken') return fail(message, { name: message });
    if (error.message === 'invalid_cost') return fail(message, { cost: message });
    return fail(message);
  }

  revalidatePath(PATH);
  return ok({ id: data });
}

/** Desactiva o reactiva un material (RPC `set_material_active`, `productos.desactivar`). */
export async function setMaterialActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.desactivar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_material_active', { p_id: id, p_active: active });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(PATH);
  return ok(undefined);
}
