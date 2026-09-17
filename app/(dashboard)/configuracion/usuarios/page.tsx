import * as React from 'react';
import type { Metadata } from 'next';

import { UsersView } from '@/components/access/UsersView';
import { listRoles, listUsers } from '@/lib/access/queries';
import { requirePagePermission } from '@/lib/auth/requirePermission';

export const metadata: Metadata = { title: 'Usuarios' };

/**
 * Configuración › Usuarios: M2 lista + ficha en panel (`?ver=`), alta y
 * edición en drawer M6. Solo se ofrecen acciones sobre usuarios de nivel
 * inferior; el servidor lo vuelve a verificar.
 */
export default async function UsuariosPage() {
  const profile = await requirePagePermission('configuracion.usuarios');
  const [users, roles] = await Promise.all([listUsers(), listRoles()]);
  const canResetPasswords = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  return (
    <React.Suspense fallback={null}>
      <UsersView
        users={users}
        roles={roles
          .filter((r) => r.isActive)
          .map((r) => ({ id: r.id, name: r.name, level: r.level, isSystem: r.isSystem }))}
        me={{ id: profile.id, roleLevel: profile.roleLevel }}
        canManageAccounts={canResetPasswords}
      />
    </React.Suspense>
  );
}
