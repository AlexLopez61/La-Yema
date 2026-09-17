import * as React from 'react';
import type { Metadata } from 'next';

import { ActivityView } from '@/components/activity/ActivityView';
import { listUsers } from '@/lib/access/queries';
import { listActivity, listActivityFacets } from '@/lib/activity/queries';
import { requirePagePermission } from '@/lib/auth/requirePermission';

export const metadata: Metadata = { title: 'Actividad' };

/**
 * Configuración › Actividad: M1 sobre `activity_log`, filtros por usuario,
 * entidad y acción en la URL (`?usuario=&entidad=&accion=`), server-driven.
 */
export default async function ActividadPage({
  searchParams,
}: {
  searchParams: Promise<{ usuario?: string; entidad?: string; accion?: string }>;
}) {
  await requirePagePermission('configuracion.actividad');
  const { usuario, entidad, accion } = await searchParams;

  const [rows, facets, users] = await Promise.all([
    listActivity({ userId: usuario, entity: entidad, action: accion, limit: 200 }),
    listActivityFacets(),
    listUsers(),
  ]);

  return (
    <React.Suspense fallback={null}>
      <ActivityView
        rows={rows}
        facets={facets}
        users={users.map((u) => ({ id: u.id, fullName: u.fullName }))}
        filters={{ userId: usuario, entity: entidad, action: accion }}
      />
    </React.Suspense>
  );
}
