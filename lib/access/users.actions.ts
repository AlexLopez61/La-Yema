'use server';

import { revalidatePath } from 'next/cache';

import { z } from 'zod';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { USER_PHOTO_BUCKET } from '@/lib/access/photos';
import { logActivity } from '@/lib/activity/log';
import { rpcErrorMessage } from '@/lib/auth/errors';
import {
  PERMISSION_DENIED_MESSAGE,
  requirePermission,
  requireSession,
} from '@/lib/auth/requirePermission';
import { hasPermission } from '@/lib/auth/session';
import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  type ResetPasswordInput,
} from '@/lib/access/schemas';
import { imageProblem, removeImage, uploadImage } from '@/lib/storage/images';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const USERS_PATH = '/configuracion/usuarios';

const HIERARCHY_MESSAGE = rpcErrorMessage({ message: 'hierarchy_violation' });

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Campo de texto del FormData (los formularios mandan siempre strings). */
function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

/**
 * Sube la foto nueva del FormData (`image`) a la carpeta del usuario. `changes`
 * dice si hay algo que guardar: una foto nueva o `removeImage=1` (quitarla).
 */
async function uploadUserPhoto(
  supabase: Supabase,
  formData: FormData,
  userId: string,
): Promise<ActionResult<{ path: string | null; changes: boolean }>> {
  const image = await uploadImage(supabase, formData.get('image'), {
    bucket: USER_PHOTO_BUCKET,
    folder: `usuario/${userId}`,
    name: 'foto',
  });
  if (!image.ok) return image;
  return ok({
    path: image.data,
    changes: Boolean(image.data) || formData.get('removeImage') === '1',
  });
}

/**
 * Deja la foto en el perfil (`set_profile_photo`, que vuelve a revisar quién
 * puede) y limpia Storage: la anterior si se reemplazó o se quitó, o la recién
 * subida si el perfil no la aceptó.
 */
async function applyUserPhoto(
  supabase: Supabase,
  userId: string,
  path: string | null,
): Promise<ActionResult<void>> {
  const { data: previous, error } = await supabase.rpc('set_profile_photo', {
    p_user_id: userId,
    p_path: path ?? undefined,
  });
  if (error) {
    await removeImage(supabase, USER_PHOTO_BUCKET, path);
    return fail(rpcErrorMessage(error));
  }
  if (previous && previous !== path) await removeImage(supabase, USER_PHOTO_BUCKET, previous);
  return ok(undefined);
}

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
 * Admin API corre fuera de la sesión del usuario. FormData: los campos del
 * formulario y, opcional, la foto `image`, que se sube cuando la cuenta ya
 * existe; si eso falla la cuenta se queda y `photoError` dice por qué.
 */
export async function createUserAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; photoError: string | null }>> {
  const auth = await requirePermission('configuracion.usuarios');
  if (!auth.ok) return auth;

  const parsed = createUserSchema.safeParse({
    fullName: text(formData, 'fullName'),
    email: text(formData, 'email'),
    roleId: text(formData, 'roleId'),
    password: text(formData, 'password'),
    defaultWarehouseId: text(formData, 'defaultWarehouseId') || null,
  });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { fullName, email, roleId, password, defaultWarehouseId } = parsed.data;
  // La foto se revisa antes de crear la cuenta, que ya no se deshace.
  const photoProblem = imageProblem(formData.get('image'));
  if (photoProblem) return fail(photoProblem);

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

  let photoError: string | null = null;
  const photo = await uploadUserPhoto(supabase, formData, created.user.id);
  if (!photo.ok) photoError = photo.error;
  else if (photo.data.path) {
    const saved = await applyUserPhoto(supabase, created.user.id, photo.data.path);
    if (!saved.ok) photoError = saved.error;
  }

  revalidatePath(USERS_PATH);
  return ok({ id: created.user.id, photoError });
}

/**
 * Edita nombre, rol y almacén por defecto (RPC `admin_update_user`, con
 * jerarquía en SQL). FormData: los campos del formulario, la foto `image` si
 * cambió y `removeImage=1` para quitarla. La foto se sube antes que los datos,
 * así una imagen que no sirve no deja nada a medias; si los datos se guardan y
 * la foto no, `photoError` dice por qué.
 */
export async function updateUserAction(
  formData: FormData,
): Promise<ActionResult<{ photoError: string | null }>> {
  const auth = await requirePermission('configuracion.usuarios');
  if (!auth.ok) return auth;

  const parsed = updateUserSchema.safeParse({
    id: text(formData, 'id'),
    fullName: text(formData, 'fullName'),
    roleId: text(formData, 'roleId'),
    defaultWarehouseId: text(formData, 'defaultWarehouseId') || null,
  });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, fullName, roleId, defaultWarehouseId } = parsed.data;

  const supabase = await createClient();
  const photo = await uploadUserPhoto(supabase, formData, id);
  if (!photo.ok) return photo;

  const { error } = await supabase.rpc('admin_update_user', {
    p_user_id: id,
    p_full_name: fullName,
    p_role_id: roleId,
    p_default_warehouse_id: defaultWarehouseId ?? undefined,
  });
  if (error) {
    await removeImage(supabase, USER_PHOTO_BUCKET, photo.data.path);
    return fail(rpcErrorMessage(error));
  }

  let photoError: string | null = null;
  if (photo.data.changes) {
    const saved = await applyUserPhoto(supabase, id, photo.data.path);
    if (!saved.ok) photoError = saved.error;
  }

  revalidatePath(USERS_PATH);
  return ok({ photoError });
}

/**
 * Pone, cambia o quita la foto de perfil. La propia la cambia cualquier usuario
 * activo; la de otra persona pide `configuracion.usuarios` y que su rol sea de
 * nivel inferior (lo vuelven a revisar la RPC y las políticas del bucket).
 * FormData: `userId`, la foto `image` o `removeImage=1`.
 */
export async function setUserPhotoAction(formData: FormData): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;

  const parsed = z.uuid().safeParse(text(formData, 'userId'));
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);
  const userId = parsed.data;
  if (userId !== auth.data.userId && !hasPermission(auth.data.profile, 'configuracion.usuarios')) {
    return fail(PERMISSION_DENIED_MESSAGE);
  }

  const supabase = await createClient();
  const photo = await uploadUserPhoto(supabase, formData, userId);
  if (!photo.ok) return photo;
  if (!photo.data.changes) return ok(undefined);
  const saved = await applyUserPhoto(supabase, userId, photo.data.path);
  if (!saved.ok) return saved;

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
