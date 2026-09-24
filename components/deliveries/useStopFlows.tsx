'use client';

/**
 * Flujos de una parada, compartidos por el Tablero y «Mi ruta»: detalle,
 * entregar, no entregada, cobrar, reprogramar y deshacer. El hook guarda qué
 * panel está abierto (por id de venta, así sigue fresco tras `router.refresh`)
 * y devuelve los handlers y el nodo con los paneles para montarlo una vez.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { DeliverSheet } from '@/components/deliveries/DeliverSheet';
import { FailStopModal, RescheduleStopModal } from '@/components/deliveries/RouteModals';
import {
  StopSheet,
  type StopHandlers,
  type StopPermissions,
} from '@/components/deliveries/StopSheet';
import { PaymentSheet } from '@/components/receivables/PaymentSheet';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { collectDeliveryPaymentAction, setDeliveryStatusAction } from '@/lib/deliveries/actions';
import {
  onTheWayMessage,
  whatsappUrl,
  type DeliveryBoard,
  type DeliveryRoute,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import { currentPosition } from '@/lib/utils/geolocation';

type Located = { stop: DeliveryStop; route: DeliveryRoute; number: number };

/** Parada por id de venta, con su ruta y su número en la ruta (1…n). */
function locate(board: DeliveryBoard, saleId: string | null): Located | null {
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
}: {
  board: DeliveryBoard;
  permissions: StopPermissions;
}) {
  const router = useRouter();
  const [detailId, setDetailId] = React.useState<string | null>(null);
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

  const setStatus = React.useCallback(
    async (stop: DeliveryStop, status: 'en_camino' | 'por_entregar', driverName: string | null) => {
      setBusy(true);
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
        void setStatus(stop, 'en_camino', driverName).then((done) => done && setDetailId(null));
      },
      onDeliver: (stop) => {
        setDetailId(null);
        setDeliverId(stop.saleId);
      },
      onFail: (stop) => {
        setDetailId(null);
        setFailId(stop.saleId);
      },
      onCollect: (stop) => {
        setDetailId(null);
        setCollectId(stop.saleId);
      },
      onReschedule: (stop) => {
        setDetailId(null);
        setRescheduleId(stop.saleId);
      },
      onReset: (stop) => {
        if (stop.status === 'entregada') {
          setDetailId(null);
          setUndoId(stop.saleId);
          return;
        }
        void setStatus(stop, 'por_entregar', null);
      },
    }),
    [board, setStatus],
  );

  const activeVehicles = board.routes
    .filter((r) => r.vehicle.isActive)
    .map((r) => ({ id: r.vehicle.id, name: r.vehicle.name }));

  const element = (
    <>
      <StopSheet
        stop={detail?.stop ?? null}
        number={detail?.number ?? null}
        driverName={detail?.route.driver?.name ?? null}
        permissions={permissions}
        handlers={handlers}
        busy={busy}
        onOpenChange={(o) => !o && setDetailId(null)}
      />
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
    openStop: (saleId: string) => setDetailId(saleId),
    selectedId: detailId,
  };
}
