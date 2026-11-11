'use client';

/**
 * M8 · Convertir una cotización en pedido (o confirmar la que el cliente ya
 * aceptó): `NajaModal` md con el paso de pedido compartido
 * (`OrderCheckoutFields`: Entrega · Pago), el mismo de «Generar pedido» al
 * terminar la captura. La venta respeta los precios cotizados y sale de la
 * bodega. La entrega llega con la que se capturó en la cotización (cómo,
 * día y dirección; el repartidor se asigna en Entregas) y el pago es el del paso compartido: a
 * domicilio llega «Al entregar» (lo cobra el repartidor), con «A crédito» y
 * «Ya pagó»; en mostrador, De contado · A crédito sin nada preseleccionado. El
 * botón nombra lo que pasa con el dinero. Si el cliente tiene atrasos o
 * rebasa su crédito, el servidor bloquea o pide confirmar
 * (`ventas.exceder_credito`).
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Receipt } from 'lucide-react';
import { toast } from 'sonner';

import {
  assignedToast,
  assignProblem,
  useAssignChoices,
} from '@/components/deliveries/AssignDriverField';
import {
  deliveryProblems,
  saleDeliveryInput,
  type DeliveryDraft,
  type DeliveryErrors,
} from '@/components/sales/DeliveryFields';
import { OrderCheckoutFields, OrderSubmitLabel } from '@/components/sales/OrderCheckout';
import { useSalePayment } from '@/components/sales/SalePayment';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import { formatCurrency, todayIsoEnMexico } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { quoteToDeliveryInitial } from '@/lib/quotes/formValues';
import type { QuoteRow } from '@/lib/quotes/model';
import { convertQuoteAction } from '@/lib/sales/actions';
import { type CreditConfirm, type NoteCustomerCredit } from '@/lib/sales/model';

const FORM_ID = 'convert-quote-form';

export function ConvertQuoteModal({
  quote,
  warehouses,
  defaultWarehouseId,
  credit,
  canExceedCredit,
  zones,
  onOpenChange,
}: {
  /** null = cerrado. */
  quote: QuoteRow | null;
  /** Almacenes activos. */
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  /** Zonas activas, para una dirección nueva. */
  zones: { id: string; name: string }[];
  /** Crédito del cliente de la cotización. */
  credit: NoteCustomerCredit | undefined;
  canExceedCredit: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [label, setLabel] = React.useState('Confirmar pedido');
  function changeOpen(open: boolean) {
    if (pending) return;
    if (!open) setConfirming(false);
    onOpenChange(open);
  }

  return (
    <NajaModal
      open={quote !== null}
      onOpenChange={changeOpen}
      dismissable={!pending}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Receipt}
      title={quote?.orderedAt ? 'Confirmar pedido' : 'Convertir en pedido'}
      description={
        quote
          ? `${quote.folio} · ${quote.customer.name} · ${formatCurrency(quote.total)}. Respeta los precios cotizados y sale de la bodega.`
          : undefined
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => changeOpen(false)}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form={FORM_ID}
            disabled={pending || !warehouses.some((w) => w.kind === 'bodega')}
          >
            {pending ? (
              'Registrando…'
            ) : confirming ? (
              'Sí, vender de todos modos'
            ) : (
              <OrderSubmitLabel action="Confirmar pedido" label={label} />
            )}
          </Button>
        </>
      }
    >
      {quote && (
        <ConvertForm
          key={quote.id}
          quote={quote}
          warehouses={warehouses}
          defaultWarehouseId={defaultWarehouseId}
          credit={credit}
          canExceedCredit={canExceedCredit}
          zones={zones}
          onPending={setPending}
          onConfirming={setConfirming}
          onLabel={setLabel}
          onDone={() => {
            setConfirming(false);
            onOpenChange(false);
          }}
        />
      )}
    </NajaModal>
  );
}

function ConvertForm({
  quote,
  warehouses,
  defaultWarehouseId,
  credit,
  canExceedCredit,
  zones,
  onPending,
  onConfirming,
  onLabel,
  onDone,
}: {
  quote: QuoteRow;
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  credit: NoteCustomerCredit | undefined;
  canExceedCredit: boolean;
  zones: { id: string; name: string }[];
  onPending: (pending: boolean) => void;
  onConfirming: (confirming: boolean) => void;
  /** Texto del botón de confirmar según lo que pasa con el dinero. */
  onLabel: (label: string) => void;
  /** La venta quedó registrada: el modal se cierra (antes se quedaba abierto encima de la venta). */
  onDone: () => void;
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const [todayIso] = React.useState(todayIsoEnMexico);
  const bodegas = warehouses.filter((w) => w.kind === 'bodega');
  const vehicles = warehouses.filter((w) => w.kind === 'vehiculo');
  const [warehouseId, setWarehouseId] = React.useState(
    bodegas.find((w) => w.id === defaultWarehouseId)?.id ?? bodegas[0]?.id ?? '',
  );
  const [initial] = React.useState(() => quoteToDeliveryInitial(quote, todayIso));
  const [delivery, setDelivery] = React.useState<DeliveryDraft>(() => ({
    kind: initial.kind,
    date: initial.date,
    address: null,
  }));
  const [deliveryErrors, setDeliveryErrors] = React.useState<DeliveryErrors>({});
  const [warehouseError, setWarehouseError] = React.useState<string | undefined>();
  // Quién lo entrega, si ya se sabe (Alex 10/11/2026): solo quien despacha.
  const canAssign = permissions.has('entregas.despachar');
  const [assignVehicleId, setAssignVehicleId] = React.useState('');
  const [assignError, setAssignError] = React.useState<string | undefined>();
  const assignChoices = useAssignChoices(canAssign && delivery.kind === 'domicilio');
  const payment = useSalePayment({
    total: quote.total,
    today: todayIso,
    credit,
    canExceedCredit,
    toDeliver: delivery.kind === 'domicilio',
  });
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  // La confirmación de crédito vale solo para el pago con el que se pidió.
  const [creditConfirm, setCreditConfirm] = React.useState<{
    confirm: CreditConfirm;
    key: string;
  } | null>(null);
  const submitting = React.useRef(false);

  const label = payment.payMode ? payment.label.long : 'Confirmar pedido';
  React.useEffect(() => onLabel(label), [label, onLabel]);

  const paymentKey = JSON.stringify(payment.toInput());
  const activeConfirm = creditConfirm?.key === paymentKey ? creditConfirm.confirm : null;
  React.useEffect(() => onConfirming(activeConfirm !== null), [activeConfirm, onConfirming]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current) return;
    const nextDelivery = deliveryProblems(delivery, todayIso, true);
    const payOk = payment.validate();
    const assignTo =
      canAssign && delivery.kind === 'domicilio' && assignVehicleId ? assignVehicleId : undefined;
    const assignBlocked = assignTo
      ? assignProblem(assignChoices.choices, delivery.date, assignTo)
      : undefined;
    setDeliveryErrors(nextDelivery);
    setWarehouseError(warehouseId ? undefined : 'Elige la bodega de donde sale');
    setAssignError(assignBlocked);
    if (Object.keys(nextDelivery).length > 0 || !payOk || !warehouseId || assignBlocked) return;

    submitting.current = true;
    onPending(true);
    setAlert({ status: 'success' });
    let res;
    try {
      res = await convertQuoteAction({
        quoteId: quote.id,
        warehouseId,
        ...payment.toInput(),
        allowOverCredit: activeConfirm !== null,
        ...saleDeliveryInput(delivery),
        assignVehicleId: assignTo,
      });
    } catch {
      submitting.current = false;
      onPending(false);
      setAlert({
        status: 'error',
        message: 'No se pudo confirmar el resultado. Revisa Pedidos antes de volver a intentarlo.',
      });
      return;
    }
    if (!res.ok || res.data.status === 'confirm_credit') {
      submitting.current = false;
      onPending(false);
    }
    if (!res.ok) {
      setCreditConfirm(null);
      const fieldErrors = res.fieldErrors ?? {};
      payment.setServerErrors(fieldErrors);
      setWarehouseError(fieldErrors.warehouseId);
      setDeliveryErrors({
        deliveryDate: fieldErrors.deliveryDate,
        deliveryAddress: fieldErrors.deliveryAddressId ?? fieldErrors.deliveryZoneId,
      });
      setAlert({ status: 'error', message: res.error });
      return;
    }
    if (res.data.status === 'confirm_credit') {
      setCreditConfirm({ confirm: res.data, key: paymentKey });
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `Pedido ${res.data.folio} confirmado · ${formatCurrency(res.data.balance)} por cobrar`
        : `Pedido ${res.data.folio} confirmado y cobrado por ${formatCurrency(res.data.total)}`,
      assignedToast(res.data.assigned),
    );
    if (res.data.assignError) toast.warning(res.data.assignError);
    onDone();
    router.push(`/pedidos?ver=${res.data.id}` as Route);
  }

  return (
    <OrderCheckoutFields
      formId={FORM_ID}
      onSubmit={submit}
      bodegas={bodegas}
      warehouseId={warehouseId}
      onWarehouseChange={setWarehouseId}
      warehouseError={warehouseError}
      delivery={delivery}
      onDeliveryChange={(patch, clear) => {
        setDelivery((d) => ({ ...d, ...patch }));
        setDeliveryErrors((e) => ({ ...e, [clear]: undefined }));
      }}
      deliveryErrors={deliveryErrors}
      canDeliver={vehicles.length > 0}
      today={todayIso}
      customerId={quote.customer.id}
      zones={zones}
      canEditAddresses={permissions.has('clientes.editar') || permissions.has('ventas.crear')}
      initialAddress={
        initial.address ? { customerId: initial.customerId, address: initial.address } : null
      }
      assign={
        canAssign
          ? {
              choices: assignChoices.choices,
              failed: assignChoices.failed,
              value: assignVehicleId,
              onChange: (id) => {
                setAssignVehicleId(id);
                setAssignError(undefined);
              },
              error: assignError,
            }
          : undefined
      }
      payment={payment}
      creditConfirm={activeConfirm}
      alert={alert}
    />
  );
}
