import * as React from 'react';
import type { Metadata } from 'next';

import { RolesView } from '@/components/access/RolesView';
import { listPermissions, listRoles } from '@/lib/access/queries';
import { requirePagePermission } from '@/lib/auth/requirePermission';

export const metadata: Metadata = { title: 'Roles y permisos' };

/**
 * Configuración › Roles y permisos (M10): tabla de roles con alta en M8 y
 * matriz módulo × acción con switches para el rol elegido (`?rol=`).
 */
export default async function RolesPage() {
  const profile = await requirePagePermission('configuracion.roles');
  const [roles, permissions] = await Promise.all([listRoles(), listPermissions()]);

  return (
    <React.Suspense fallback={null}>
      <RolesView
        roles={roles}
        permissions={permissions}
        // Los del rol, sin filtrar: con el inventario apagado se pueden seguir dando los de inventario.
        me={{ roleLevel: profile.roleLevel, permissions: profile.rolePermissions }}
      />
    </React.Suspense>
  );
}
