import * as React from 'react';
import type { Metadata } from 'next';

import { ActivityView } from '@/components/activity/ActivityView';
import { listUsers } from '@/lib/access/queries';
import { listActivity, listActivityFacets } from '@/lib/activity/queries';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { ALL_TIME_FROM, ALL_TIME_TO, resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Actividad' };

/**
 * Configuración › Actividad: M1 sobre `activity_log`, filtros por periodo,
 * usuario, entidad y acción en la URL
 * (`?desde&hasta&preset&usuario&entidad&accion`), server-driven. Sin periodo
 * en la URL no se filtra por fecha: se muestran las 200 entradas más recientes.
 */
export default async function ActividadPage({
  searchParams,
}: {
  searchParams: Promise<{
    desde?: string;
    hasta?: string;
    preset?: string;
    usuario?: string;
    entidad?: string;
    accion?: string;
  }>;
}) {
  await requirePagePermission('configuracion.actividad');
  const params = await searchParams;
  const { usuario, entidad, accion } = params;

  // El periodo solo aplica si la URL lo trae; «Todo el tiempo» equivale a no filtrar.
  const hasRangeParams = Boolean(params.preset || params.desde || params.hasta);
  const dateWindow = hasRangeParams ? resolveDateWindow(params) : null;
  const range = dateWindow && !dateWindow.isAllTime ? dateWindow : null;

  const [rows, facets, users] = await Promise.all([
    listActivity({
      userId: usuario,
      entity: entidad,
      action: accion,
      from: range?.from,
      to: range?.to,
      limit: 200,
    }),
    listActivityFacets(),
    listUsers(),
  ]);

  return (
    <React.Suspense fallback={null}>
      <ActivityView
        rows={rows}
        facets={facets}
        users={users.map((u) => ({ id: u.id, fullName: u.fullName }))}
        filters={{
          range: range
            ? { from: range.from, to: range.to, preset: range.preset }
            : { from: ALL_TIME_FROM, to: ALL_TIME_TO, preset: 'all_time' },
          isDefaultRange: range === null,
          userId: usuario,
          entity: entidad,
          action: accion,
        }}
      />
    </React.Suspense>
  );
}
