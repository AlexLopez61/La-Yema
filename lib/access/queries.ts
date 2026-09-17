import 'server-only';

import { createClient } from '@/lib/supabase/server';

export type UserRow = {
  id: string;
  fullName: string;
  email: string;
  roleId: string;
  roleName: string;
  roleLevel: number;
  defaultWarehouseId: string | null;
  isActive: boolean;
  createdAt: string;
};

export async function listUsers(): Promise<UserRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, full_name, email, role_id, default_warehouse_id, is_active, created_at, roles ( name, level )',
    )
    .order('full_name', { ascending: true });
  if (error) throw new Error(`profiles: ${error.message}`);

  return (data ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name,
    email: p.email,
    roleId: p.role_id,
    roleName: p.roles?.name ?? '—',
    roleLevel: p.roles?.level ?? Number.MAX_SAFE_INTEGER,
    defaultWarehouseId: p.default_warehouse_id,
    isActive: p.is_active,
    createdAt: p.created_at,
  }));
}

export type RoleRow = {
  id: string;
  code: string | null;
  name: string;
  level: number;
  isSystem: boolean;
  isActive: boolean;
  /** Usuarios activos con este rol. */
  activeUsers: number;
  permissionKeys: string[];
};

export async function listRoles(): Promise<RoleRow[]> {
  const supabase = await createClient();
  const [rolesRes, profilesRes, rpRes] = await Promise.all([
    supabase
      .from('roles')
      .select('id, code, name, level, is_system, is_active')
      .order('level', { ascending: true })
      .order('name', { ascending: true }),
    supabase.from('profiles').select('role_id').eq('is_active', true),
    supabase.from('role_permissions').select('role_id, permission_key'),
  ]);
  if (rolesRes.error) throw new Error(`roles: ${rolesRes.error.message}`);

  const counts = new Map<string, number>();
  for (const p of profilesRes.data ?? []) {
    counts.set(p.role_id, (counts.get(p.role_id) ?? 0) + 1);
  }
  const perms = new Map<string, string[]>();
  for (const rp of rpRes.data ?? []) {
    const list = perms.get(rp.role_id) ?? [];
    list.push(rp.permission_key);
    perms.set(rp.role_id, list);
  }

  return (rolesRes.data ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    level: r.level,
    isSystem: r.is_system,
    isActive: r.is_active,
    activeUsers: counts.get(r.id) ?? 0,
    permissionKeys: (perms.get(r.id) ?? []).sort(),
  }));
}

export type PermissionRow = {
  key: string;
  module: string;
  action: string;
  label: string;
  sortOrder: number;
};

export async function listPermissions(): Promise<PermissionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('permissions')
    .select('key, module, action, label, sort_order')
    .order('sort_order', { ascending: true });
  if (error) throw new Error(`permissions: ${error.message}`);
  return (data ?? []).map((p) => ({
    key: p.key,
    module: p.module,
    action: p.action,
    label: p.label,
    sortOrder: p.sort_order,
  }));
}
