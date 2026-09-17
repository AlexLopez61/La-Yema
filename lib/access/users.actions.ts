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
import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  type CreateUserInput,
  type ResetPasswordInput,
  type UpdateUserInput,
} from '@/lib/access/schemas';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const USERS_PATH = '/configuracion/usuarios';

const HIERARCHY_MESSAGE = rpcErrorMessage({ message: 'hierarchy_violation' });

function adminClientOrFail() {
  try {
    return { ok: true as const, admin: createAdminClient() };
  } catch {
    return {
      ok: false as const,
      result: fail(
        'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor para administrar cuentas.',
      ),
    };
  }
}

/**
 * Alta de usuario: crea la cuenta en auth (Admin API, ya confirmada, con la
 * contraseña inicial que define quien la crea) y el trigger `on_auth_user_created`
 * crea el perfil con el rol elegido. La jerarquía se valida aquí porque la
 * Admin API corre fuera de la sesión del usuario.
 */
export async function createUserAction(
  input: CreateUserInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('configuracion.usuarios');
  if (!auth.ok) return auth;

  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { fullName, email, roleId, password, defaultWarehouseId } = parsed.data;

  const supabase = await createClient();

  const { data: role } = await supabase
    .from('roles')
    .select('id, level, is_active')
    .eq('id', roleId)
    .maybeSingle();
  if (!role || !role.is_active) {
    return fail(INVALID_DATA_MESSAGE, { roleId: 'El rol no existe o está inactivo.' });
  }
  if (role.level <= auth.data.profile.roleLevel) {
    return fail(HIERARCHY_MESSAGE, { roleId: 'Elige un rol de nivel inferior al tuyo.' });
  }

  const { data: existing } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle();
  if (existing) {
    return fail(INVALID_DATA_MESSAGE, { email: 'Ya existe un usuario con ese correo.' });
  }

  const adminRes = adminClientOrFail();
  if (!adminRes.ok) return adminRes.result;
  const admin = adminRes.admin;

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      role_id: roleId,
      default_warehouse_id: defaultWarehouseId ?? null,
    },
  });
  if (createError || !created?.user) {
    const message = createError?.message ?? '';
    if (/already|exists|registered/i.test(message)) {
      return fail(INVALID_DATA_MESSAGE, { email: 'Ese correo ya está registrado.' });
    }
    if (/password/i.test(message)) {
      return fail(INVALID_DATA_MESSAGE, { password: 'La contraseña no cumple los requisitos.' });
    }
    return fail(`No se pudo crear la cuenta: ${message || 'error desconocido'}.`);
  }

  // El trigger debió crear el perfil; si no, no dejamos una cuenta huérfana.
  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('id', created.user.id)
    .maybeSingle();
  if (!profile) {
    await admin.auth.admin.deleteUser(created.user.id);
    return fail('No se pudo crear el perfil del usuario. Inténtalo de nuevo.');
  }

  await logActivity(supabase, 'usuario.creado', 'profile', created.user.id, {
    full_name: fullName,
    email,
    role_id: roleId,
  });

  revalidatePath(USERS_PATH);
  return ok({ id: created.user.id });
}

/** Edita nombre, rol y almacén por defecto (RPC `admin_update_user`, con jerarquía en SQL). */
export async function updateUserAction(input: UpdateUserInput): Promise<ActionResult<void>> {
  const auth = await requirePermission('configuracion.usuarios');
  if (!auth.ok) return auth;

  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, fullName, roleId, defaultWarehouseId } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_update_user', {
    p_user_id: id,
    p_full_name: fullName,
    p_role_id: roleId,
    p_default_warehouse_id: defaultWarehouseId ?? undefined,
  });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(USERS_PATH);
  return ok(undefined);
}

/** Desactiva o reactiva un usuario (RPC `admin_set_user_active`). */
export async function setUserActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('configuracion.usuarios');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_user_active', {
    p_user_id: id,
    p_active: active,
  });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(USERS_PATH);
  return ok(undefined);
}

/**
 * Fija una contraseña nueva a un usuario de nivel inferior (Admin API). No
 * hay forma de "recuperar" la anterior: quien administra define una nueva y
 * la entrega.
 */
export async function resetUserPasswordAction(
  input: ResetPasswordInput,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('configuracion.usuarios');
  if (!auth.ok) return auth;

  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, password } = parsed.data;

  if (id === auth.data.userId) return fail(rpcErrorMessage({ message: 'self_edit' }));

  const supabase = await createClient();
  const { data: target } = await supabase
    .from('profiles')
    .select('id, full_name, roles ( level )')
    .eq('id', id)
    .maybeSingle();
  if (!target) return fail(rpcErrorMessage({ message: 'user_not_found' }));
  if ((target.roles?.level ?? 0) <= auth.data.profile.roleLevel) return fail(HIERARCHY_MESSAGE);

  const adminRes = adminClientOrFail();
  if (!adminRes.ok) return adminRes.result;

  const { error } = await adminRes.admin.auth.admin.updateUserById(id, { password });
  if (error) return fail(`No se pudo restablecer la contraseña: ${error.message}.`);

  await logActivity(supabase, 'usuario.contrasena_restablecida', 'profile', id, {
    full_name: target.full_name,
  });

  return ok(undefined);
}
