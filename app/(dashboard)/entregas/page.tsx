import * as React from 'react';
import type { Metadata } from 'next';

import { DeliveryBoardView } from '@/components/deliveries/DeliveryBoardView';
import { MyRouteView } from '@/components/deliveries/MyRouteView';
import { VehiclesView } from '@/components/deliveries/VehiclesView';
import { ModuleTabs } from '@/components/shared/ModuleTabs';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { getDeliveryBoard, listDriverOptions, listVehicles } from '@/lib/deliveries/queries';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';

export const metadata: Metadata = { title: 'Entregas' };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Entregas · M0 con tabs de módulo (`?tab=`), un día en la URL (`?fecha=`, hoy
 * por defecto) y la parada abierta en `?parada=`:
 *   · **Tablero** (`entregas.ver` o `entregas.despachar`): indicadores que
 *     filtran, la lista de paradas por camioneta y el mapa con la parada
 *     encima (orden, conductor del día, liquidación, reprogramar en lote).
 *   · **Mi ruta** (`entregas.marcar`): el celular del conductor por etapas.
 *     El Repartidor (sin `entregas.ver`) solo tiene esta tab y no ve la fila.
 *   · **Vehículos**: camionetas con foto, datos y conductor
 *     (`entregas.vehiculos` para editarlas).
 */
export default async function EntregasPage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string }>;
}) {
  const profile = await requirePagePermission(
    'entregas.ver',
    'entregas.marcar',
    'entregas.despachar',
    'entregas.vehiculos',
  );
  const has = (key: (typeof profile.permissions)[number]) => profile.permissions.includes(key);
  const { fecha } = await searchParams;
  const date = fecha && ISO_DATE.test(fecha) ? fecha : todayIsoEnMexico();

  const canBoard = has('entregas.ver') || has('entregas.despachar');
  const canVehicles = canBoard || has('entregas.vehiculos');
  const canEditVehicles = has('entregas.vehiculos');
  const needsDrivers = canEditVehicles || has('entregas.despachar');

  const [board, vehicles, drivers] = await Promise.all([
    canBoard || has('entregas.marcar') ? getDeliveryBoard(date) : null,
    canVehicles ? listVehicles() : [],
    needsDrivers ? listDriverOptions() : [],
  ]);

  const permissions = {
    canMark: has('entregas.marcar') || has('entregas.despachar'),
    canCollect: has('entregas.cobrar'),
    canDispatch: has('entregas.despachar'),
    canSeeSale: has('ventas.ver'),
  };
  // Sin `entregas.ver` la RPC ya devuelve solo lo suyo; con él, lo que maneja ese día.
  const myRoutes = board
    ? canBoard
      ? board.routes.filter((r) => r.driver?.id === profile.id)
      : board.routes
    : [];
  const showMyRoute = has('entregas.marcar') && (!canBoard || myRoutes.length > 0);

  return (
    <React.Suspense fallback={null}>
      <ModuleTabs
        hideSingleTab
        tabs={[
          { value: 'tablero', label: 'Tablero', visible: canBoard && board !== null },
          { value: 'mi-ruta', label: 'Mi ruta', visible: showMyRoute && board !== null },
          { value: 'vehiculos', label: 'Vehículos', visible: canVehicles },
        ]}
        panels={{
          tablero: board ? (
            <DeliveryBoardView
              board={board}
              drivers={drivers}
              permissions={permissions}
              userId={profile.id}
            />
          ) : null,
          'mi-ruta': board ? (
            <MyRouteView
              board={board}
              routes={myRoutes}
              permissions={permissions}
              userId={profile.id}
            />
          ) : null,
          vehiculos: (
            <VehiclesView vehicles={vehicles} drivers={drivers} canEdit={canEditVehicles} />
          ),
        }}
      />
    </React.Suspense>
  );
}
