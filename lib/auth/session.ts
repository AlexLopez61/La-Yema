import 'server-only';

import { cache } from 'react';

import { getInventoryEnabled } from '@/lib/inventory/settings';
import { isPermissionKey, type PermissionKey } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';

export type CurrentProfile = {
  id: string;
  fullName: string;
  email: string;
  roleId: string;
  roleName: string;
  roleLevel: number;
  defaultWarehouseId: string | null;
  /**
   * Lo que el usuario puede hacer hoy. Con el control de inventario apagado
   * (Configuración › Inventario, 0039) no trae ningún `inventario.*`: así todo
   * lo de existencias se esconde y sus acciones se niegan sin tocar cada
   * pantalla.
   */
  permissions: PermissionKey[];
  /** Los permisos de su rol, tal cual: el editor de roles los ofrece aunque el inventario esté apagado. */
  rolePermissions: PermissionKey[];
  /** ¿La app cuenta inventario? */
  inventoryEnabled: boolean;
};

/** Usuario de auth de la sesión actual (o null). Cacheado por request. */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Perfil activo del usuario actual con su rol y permisos. `null` si no hay
 * sesión, el perfil no existe o está desactivado (RLS ya oculta perfiles a
 * usuarios inactivos, así que un usuario desactivado también recibe null).
 */
export const getCurrentProfile = cache(async (): Promise<CurrentProfile | null> => {
  const user = await getSession();
  if (!user) return null;

  const supabase = await createClient();
  const [profileRes, permsRes, inventoryEnabled] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, full_name, email, role_id, default_warehouse_id, is_active, roles ( name, level )',
      )
      .eq('id', user.id)
      .maybeSingle(),
    supabase.rpc('my_permissions'),
    getInventoryEnabled(),
  ]);

  const p = profileRes.data;
  if (!p || !p.is_active || !p.roles) return null;

  const rolePermissions = (permsRes.data ?? []).filter(isPermissionKey);

  return {
    id: p.id,
    fullName: p.full_name,
    email: p.email,
    roleId: p.role_id,
    roleName: p.roles.name,
    roleLevel: p.roles.level,
    defaultWarehouseId: p.default_warehouse_id,
    permissions: inventoryEnabled
      ? rolePermissions
      : rolePermissions.filter((key) => !key.startsWith('inventario.')),
    rolePermissions,
    inventoryEnabled,
  };
});

export function hasPermission(
  profile: CurrentProfile | null,
  key: PermissionKey | readonly PermissionKey[],
): boolean {
  if (!profile) return false;
  const keys = Array.isArray(key) ? key : [key as PermissionKey];
  return keys.some((k) => profile.permissions.includes(k));
}
