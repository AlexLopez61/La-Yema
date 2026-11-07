import * as React from 'react';
import type { Metadata } from 'next';

import { DeliveryBoardView } from '@/components/deliveries/DeliveryBoardView';
import { DeliveryInboxView } from '@/components/deliveries/DeliveryInboxView';
import { MyRouteView } from '@/components/deliveries/MyRouteView';
import { SettlementsView } from '@/components/deliveries/SettlementsView';
import { VehiclesView } from '@/components/deliveries/VehiclesView';
import { ModuleTabs } from '@/components/shared/ModuleTabs';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import {
  getDeliveryBoard,
  getDeliveryInbox,
  getRouteSettlements,
  listDriverOptions,
  listVehicles,
} from '@/lib/deliveries/queries';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Entregas' };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Entregas · M0 con tabs de módulo (`?tab=`), un día en la URL (`?fecha=`, hoy
 * por defecto) y la parada abierta en `?parada=`:
 *   · **Tablero** (`entregas.ver` o `entregas.despachar`): indicadores que
 *     filtran, la lista de paradas por camioneta y el mapa con la parada
 *     encima (orden, conductor del día, liquidación, reprogramar en lote).
 *   · **Por asignar** (`entregas.ver` o `entregas.despachar`, 0034): el
 *     buzón de pedidos a domicilio que esperan repartidor; asignar pide
 *     `entregas.despachar`. Al crear el pedido solo se elige el día.
 *   · **Mi ruta** (`entregas.marcar`): el celular del conductor por etapas.
 *     El Repartidor (sin `entregas.ver`) solo tiene esta tab y no ve la fila.
 *   · **Vehículos**: camionetas con foto, datos y conductor
 *     (`entregas.vehiculos` para editarlas).
 *   · **Liquidaciones** (`entregas.despachar` o `caja.ver`, 0033): lo que
 *     traen los repartidores, los adeudos y las cuentas de cada ruta del
 *     periodo (`?desde&hasta&preset`, mes en curso por defecto).
 */
export default async function EntregasPage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string; desde?: string; hasta?: string; preset?: string }>;
}) {
  const profile = await requirePagePermission(
    'entregas.ver',
    'entregas.marcar',
    'entregas.despachar',
    'entregas.vehiculos',
    'caja.ver',
  );
  const has = (key: (typeof profile.permissions)[number]) => profile.permissions.includes(key);
  const params = await searchParams;
  const { fecha } = params;
  const date = fecha && ISO_DATE.test(fecha) ? fecha : todayIsoEnMexico();

  const canBoard = has('entregas.ver') || has('entregas.despachar');
  const canVehicles = canBoard || has('entregas.vehiculos');
  const canEditVehicles = has('entregas.vehiculos');
  const needsDrivers = canEditVehicles || has('entregas.despachar');
  const canSettlements = has('entregas.despachar') || has('caja.ver');
  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const range = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);

  const [board, vehicles, drivers, settlements, inbox] = await Promise.all([
    canBoard || has('entregas.marcar') ? getDeliveryBoard(date) : null,
    canVehicles ? listVehicles() : [],
    needsDrivers ? listDriverOptions() : [],
    canSettlements ? getRouteSettlements(range.from, range.to) : null,
    canBoard ? getDeliveryInbox() : null,
  ]);
  const unassigned = inbox ? inbox.orders.filter((o) => !o.vehicle) : [];
  const unassignedSummary = inbox
    ? {
        total: unassigned.length,
        due: unassigned.filter((o) => o.deliveryDate <= inbox.today).length,
      }
    : null;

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
          {
            value: 'por-asignar',
            label: unassigned.length > 0 ? `Por asignar · ${unassigned.length}` : 'Por asignar',
            visible: canBoard && inbox !== null,
          },
          { value: 'mi-ruta', label: 'Mi ruta', visible: showMyRoute && board !== null },
          { value: 'vehiculos', label: 'Vehículos', visible: canVehicles },
          { value: 'liquidaciones', label: 'Liquidaciones', visible: settlements !== null },
        ]}
        panels={{
          tablero: board ? (
            <DeliveryBoardView
              board={board}
              drivers={drivers}
              permissions={permissions}
              userId={profile.id}
              unassigned={unassignedSummary}
            />
          ) : null,
          'por-asignar': inbox ? (
            <DeliveryInboxView
              inbox={inbox}
              canDispatch={has('entregas.despachar')}
              drivers={drivers}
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
          liquidaciones: settlements ? (
            <SettlementsView
              data={settlements}
              range={{ from: range.from, to: range.to, preset: range.preset }}
              today={todayIsoEnMexico()}
              canDispatch={has('entregas.despachar')}
            />
          ) : null,
        }}
      />
    </React.Suspense>
  );
}
