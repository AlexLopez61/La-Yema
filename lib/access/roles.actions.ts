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
import { roleSchema, type RoleInput } from '@/lib/access/schemas';
import { createClient } from '@/lib/supabase/server';

const ROLES_PATH = '/configuracion/roles';

/**
 * Crea o edita un rol con su matriz de permisos (RPC `save_role`). La
 * jerarquía y la regla «solo asignas permisos que tienes» viven en SQL.
 */
export async function saveRoleAction(input: RoleInput): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('configuracion.roles');
  if (!auth.ok) return auth;

  const parsed = roleSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, name, level, permissionKeys } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_role', {
    p_id: id ?? undefined,
    p_name: name,
    p_level: level,
    p_permission_keys: permissionKeys,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    if (error.message === 'role_name_taken') return fail(message, { name: message });
    if (error.message === 'hierarchy_violation') return fail(message, { level: message });
    return fail(message);
  }

  revalidatePath(ROLES_PATH);
  revalidatePath('/', 'layout');
  return ok({ id: data });
}

/** Desactiva (sin usuarios activos) o reactiva un rol no de sistema. */
export async function setRoleActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('configuracion.roles');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_role_active', { p_id: id, p_active: active });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(ROLES_PATH);
  return ok(undefined);
}
