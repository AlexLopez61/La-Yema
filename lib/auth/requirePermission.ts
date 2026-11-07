import 'server-only';

import { redirect } from 'next/navigation';

import { fail, ok, type ActionResult } from '@/lib/actionResult';
import { getCurrentProfile, hasPermission, type CurrentProfile } from '@/lib/auth/session';
import type { PermissionKey } from '@/lib/permissions';

export type AuthContext = { userId: string; profile: CurrentProfile };

export const SESSION_INVALID_MESSAGE = 'Tu sesión no es válida. Vuelve a iniciar sesión.';
export const PERMISSION_DENIED_MESSAGE = 'No tienes permiso para realizar esta acción.';

/**
 * Guard de Server Actions (PLAN.md §2): va al inicio de toda action que
 * escribe. Devuelve `ActionResult` con error si falta el permiso; nunca lanza.
 */
export async function requirePermission(key: PermissionKey): Promise<ActionResult<AuthContext>> {
  return requireAnyPermission([key]);
}

/**
 * Guard de lo que cualquier usuario activo hace sobre sí mismo (su foto de
 * perfil): solo exige sesión y perfil activo.
 */
export async function requireSession(): Promise<ActionResult<AuthContext>> {
  const profile = await getCurrentProfile();
  if (!profile) return fail(SESSION_INVALID_MESSAGE);
  return ok({ userId: profile.id, profile });
}

/** Igual que `requirePermission`, pero basta con uno de los permisos. */
export async function requireAnyPermission(
  keys: readonly PermissionKey[],
): Promise<ActionResult<AuthContext>> {
  const profile = await getCurrentProfile();
  if (!profile) return fail(SESSION_INVALID_MESSAGE);
  if (!hasPermission(profile, keys)) return fail(PERMISSION_DENIED_MESSAGE);
  return ok({ userId: profile.id, profile });
}

/**
 * Guard de páginas: sin sesión → /login; sin ninguno de los permisos → Inicio.
 * Sin claves, solo exige sesión activa.
 */
export async function requirePagePermission(...keys: PermissionKey[]): Promise<CurrentProfile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect('/login');
  if (keys.length > 0 && !hasPermission(profile, keys)) redirect('/');
  return profile;
}
