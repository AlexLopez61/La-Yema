'use client';

/**
 * Flujos de una parada, compartidos por el Tablero y «Mi ruta»: detalle,
 * entregar, no entregada, cobrar, reprogramar y deshacer. La parada abierta
 * vive en la URL (`?parada=`, como `?ver=` en las listas), así el botón atrás
 * la cierra y sigue fresca tras `router.refresh`. El hook devuelve los
 * handlers y el nodo con los paneles para montarlo una vez.
 *
 * Dónde se ve el detalle: en celular, a pantalla completa (`StopScreen`); en
 * escritorio, «Mi ruta» usa el cajón (`StopSheet`) y el Tablero pone la
 * tarjeta encima de su mapa con `detail` (aquí no se monta nada).
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { DeliverSheet } from '@/components/deliveries/DeliverSheet';
import { FailStopModal, RescheduleStopModal } from '@/components/deliveries/RouteModals';
import {
  StopScreen,
  StopSheet,
  type StopHandlers,
  type StopMode,
  type StopPermissions,
} from '@/components/deliveries/StopSheet';
import { PaymentSheet } from '@/components/receivables/PaymentSheet';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { useIsDesktop } from '@/hooks/use-mobile';
import { collectDeliveryPaymentAction, setDeliveryStatusAction } from '@/lib/deliveries/actions';
import {
  onTheWayMessage,
  whatsappUrl,
  type DeliveryBoard,
  type DeliveryRoute,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import { currentPosition } from '@/lib/utils/geolocation';

export type LocatedStop = { stop: DeliveryStop; route: DeliveryRoute; number: number };

/** Parada por id de venta, con su ruta y su número en la ruta (1…n). */
function locate(board: DeliveryBoard, saleId: string | null): LocatedStop | null {
  if (!saleId) return null;
  for (const route of board.routes) {
    const index = route.stops.findIndex((s) => s.saleId === saleId);
    if (index >= 0) return { stop: route.stops[index]!, route, number: index + 1 };
  }
  return null;
}

export function useStopFlows({
  board,
  permissions,
  surface,
  userId,
}: {
  board: DeliveryBoard;
  permissions: StopPermissions;
  /** `route` = Mi ruta (siempre como conductor); `board` = el Tablero de la oficina. */
  surface: 'board' | 'route';
  /** Quien ve la pantalla: en el Tablero, la ruta que él maneja se opera como conductor. */
  userId: string;
}) {
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const [detailId, setDetailParam] = useShallowSearchParam('parada');
  const [deliverId, setDeliverId] = React.useState<string | null>(null);
  const [failId, setFailId] = React.useState<string | null>(null);
  const [collectId, setCollectId] = React.useState<string | null>(null);
  const [rescheduleId, setRescheduleId] = React.useState<string | null>(null);
  const [undoId, setUndoId] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const refresh = React.useCallback(() => router.refresh(), [router]);
  const detail = locate(board, detailId);
  const deliver = locate(board, deliverId);
  const fail = locate(board, failId);
  const collect = locate(board, collectId);
  const reschedule = locate(board, rescheduleId);
  const undo = locate(board, undoId);

  const modeFor = React.useCallback(
    (route: DeliveryRoute): StopMode =>
      surface === 'route' || route.driver?.id === userId ? 'driver' : 'office',
    [surface, userId],
  );
  const closeStop = React.useCallback(() => setDetailParam(null), [setDetailParam]);
  const openStop = React.useCallback((saleId: string) => setDetailParam(saleId), [setDetailParam]);

  const setStatus = React.useCallback(
    async (stop: DeliveryStop, status: 'en_camino' | 'por_entregar', driverName: string | null) => {
      setBusy(true);
      // Una parada que quedó «en camino» desde otro día ya cuenta como por
      // entregar, pero en la base sigue en camino y el servidor ignora un «en
      // camino» repetido: primero regresa, luego sale de nuevo.
      if (status === 'en_camino' && stop.staleTransit) {
        const reset = await setDeliveryStatusAction({
          saleId: stop.saleId,
          status: 'por_entregar',
        });
        if (!reset.ok) {
          setBusy(false);
          toast.error(reset.error);
          return false;
        }
      }
      const point = status === 'en_camino' ? await currentPosition(4000) : null;
      const res = await setDeliveryStatusAction({
        saleId: stop.saleId,
        status,
        point: point ?? undefined,
      });
      setBusy(false);
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      if (status === 'en_camino') {
        const wa = whatsappUrl(stop.customer.phone, onTheWayMessage(stop, driverName));
        toast.success(`En camino a ${stop.customer.name}`, {
          action: wa
            ? { label: 'Avisar por WhatsApp', onClick: () => window.open(wa, '_blank', 'noopener') }
            : undefined,
        });
      } else {
        toast.success(`${stop.folio} regresó a por entregar`);
      }
      refresh();
      return true;
    },
    [refresh],
  );

  const handlers: StopHandlers = React.useMemo(
    () => ({
      onOnTheWay: (stop) => {
        const driverName = locate(board, stop.saleId)?.route.driver?.name ?? null;
        void setStatus(stop, 'en_camino', driverName).then((done) => done && closeStop());
      },
      onDeliver: (stop) => {
        closeStop();
        setDeliverId(stop.saleId);
      },
      onFail: (stop) => {
        closeStop();
        setFailId(stop.saleId);
      },
      onCollect: (stop) => {
        closeStop();
        setCollectId(stop.saleId);
      },
      onReschedule: (stop) => {
        closeStop();
        setRescheduleId(stop.saleId);
      },
      onReset: (stop) => {
        if (stop.status === 'entregada') {
          closeStop();
          setUndoId(stop.saleId);
          return;
        }
        void setStatus(stop, 'por_entregar', null);
      },
    }),
    [board, setStatus, closeStop],
  );

  const activeVehicles = board.routes
    .filter((r) => r.vehicle.isActive)
    .map((r) => ({ id: r.vehicle.id, name: r.vehicle.name }));

  const detailProps = {
    number: detail?.number ?? null,
    driverName: detail?.route.driver?.name ?? null,
    mode: detail ? modeFor(detail.route) : ('office' as StopMode),
    permissions,
    handlers,
    busy,
  };

  const element = (
    <>
      {!isDesktop ? (
        <StopScreen
          {...detailProps}
          open={detail !== null}
          stop={detail?.stop ?? null}
          onClose={closeStop}
        />
      ) : surface === 'route' ? (
        <StopSheet
          {...detailProps}
          stop={detail?.stop ?? null}
          onOpenChange={(o) => !o && closeStop()}
        />
      ) : null}
      <DeliverSheet
        open={deliver !== null}
        stop={deliver?.stop ?? null}
        settings={board.settings}
        canCollect={permissions.canCollect}
        onOpenChange={(o) => !o && setDeliverId(null)}
        onDone={refresh}
      />
      <FailStopModal
        stop={fail?.stop ?? null}
        onOpenChange={(o) => !o && setFailId(null)}
        onDone={refresh}
      />
      <PaymentSheet
        open={collect !== null}
        target={
          collect
            ? {
                saleId: collect.stop.saleId,
                folio: collect.stop.folio,
                customerName: collect.stop.customer.name,
                total: collect.stop.total,
                paidAmount: collect.stop.paid,
                balance: collect.stop.balance,
              }
            : null
        }
        title="Cobrar en la ruta"
        submitLabel="Registrar cobro"
        submit={collectDeliveryPaymentAction}
        onOpenChange={(o) => !o && setCollectId(null)}
        onSaved={refresh}
      />
      <RescheduleStopModal
        stop={reschedule?.stop ?? null}
        vehicles={activeVehicles}
        currentVehicleId={reschedule?.route.vehicle.id ?? null}
        today={board.today}
        onOpenChange={(o) => !o && setRescheduleId(null)}
        onDone={refresh}
      />
      <ConfirmActionModal
        open={undo !== null}
        title="¿Deshacer la entrega?"
        description={undo ? `${undo.stop.folio} · ${undo.stop.customer.name}` : undefined}
        detail="Vuelve a «por entregar» y se borra quién recibió, la firma y la foto. Lo cobrado se queda registrado."
        confirmLabel="Deshacer entrega"
        busyLabel="Deshaciendo…"
        icon={Undo2}
        busy={busy}
        onOpenChange={(o) => !o && setUndoId(null)}
        onConfirm={async () => {
          if (!undo) return;
          const done = await setStatus(undo.stop, 'por_entregar', null);
          if (done) setUndoId(null);
        }}
      />
    </>
  );

  return {
    handlers,
    busy,
    element,
    openStop,
    closeStop,
    selectedId: detail ? detailId : null,
    /** La parada abierta con su ruta (el Tablero de escritorio la pone encima del mapa). */
    detail,
    detailProps,
    isDesktop,
  };
}
