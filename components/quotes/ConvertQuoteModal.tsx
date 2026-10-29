'use client';

/**
 * M8 · Convertir una cotización en pedido (o confirmar la que el cliente ya
 * aceptó): `NajaModal` md con dos `StepCard` (Entrega · Pago). La venta
 * respeta los precios cotizados y sale de la bodega. La entrega llega con la
 * que se capturó en la cotización (cómo,
 * camioneta, fecha y dirección) y el pago es el mismo de la nota: De contado
 * (contra entrega si va a domicilio) · A crédito, sin nada preseleccionado, y
 * el botón nombra lo que pasa con el dinero. Si el cliente tiene atrasos o
 * rebasa su crédito, el servidor bloquea o pide confirmar
 * (`ventas.exceder_credito`).
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Receipt, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import {
  deliveryProblems,
  DeliveryFields,
  saleDeliveryInput,
  type DeliveryDraft,
  type DeliveryErrors,
} from '@/components/sales/DeliveryFields';
import { SalePaymentFields, useSalePayment } from '@/components/sales/SalePayment';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field } from '@/components/shared/SettingsCard';
import { StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCurrency, todayIsoEnMexico } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { quoteToDeliveryInitial } from '@/lib/quotes/formValues';
import type { QuoteRow } from '@/lib/quotes/model';
import { convertQuoteAction } from '@/lib/sales/actions';
import { creditConfirmText, type CreditConfirm, type NoteCustomerCredit } from '@/lib/sales/model';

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
            {pending ? 'Registrando…' : confirming ? 'Sí, vender de todos modos' : label}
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
    vehicleId:
      vehicles.find((w) => w.id === initial.vehicleId)?.id ??
      vehicles.find((w) => w.id === defaultWarehouseId)?.id ??
      (vehicles.length === 1 ? vehicles[0]!.id : ''),
    date: initial.date,
    address: null,
  }));
  const [deliveryErrors, setDeliveryErrors] = React.useState<DeliveryErrors>({});
  const [warehouseError, setWarehouseError] = React.useState<string | undefined>();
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
    setDeliveryErrors(nextDelivery);
    setWarehouseError(warehouseId ? undefined : 'Elige la bodega de donde sale');
    if (Object.keys(nextDelivery).length > 0 || !payOk || !warehouseId) return;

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
        vehicleId: fieldErrors.vehicleId,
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
    );
    onDone();
    router.push(`/pedidos?ver=${res.data.id}` as Route);
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      {bodegas.length === 0 && (
        <p role="alert" className="text-warning-text text-sm">
          No hay bodegas activas. Configura una antes de registrar la venta.
        </p>
      )}
      <StepCard step={1} title="Entrega" hint="Sale de la bodega al vender">
        {bodegas.length > 1 && (
          <Field label="Bodega" required error={warehouseError}>
            <Select value={warehouseId} onValueChange={setWarehouseId}>
              <SelectTrigger className="w-full" aria-label="Bodega">
                <SelectValue placeholder="Elige la bodega" />
              </SelectTrigger>
              <SelectContent>
                {bodegas.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <DeliveryFields
          draft={delivery}
          onChange={(patch, clear) => {
            setDelivery((d) => ({ ...d, ...patch }));
            setDeliveryErrors((e) => ({ ...e, [clear]: undefined }));
          }}
          errors={deliveryErrors}
          required
          vehicles={vehicles}
          today={todayIso}
          customerId={quote.customer.id}
          zones={zones}
          canEditAddresses={permissions.has('clientes.editar') || permissions.has('ventas.crear')}
          initialAddress={
            initial.address ? { customerId: initial.customerId, address: initial.address } : null
          }
        />
      </StepCard>

      <StepCard step={2} title="Pago" hint="Nada viene marcado de antemano">
        <SalePaymentFields payment={payment} />
      </StepCard>

      {activeConfirm && (
        <div
          role="alert"
          className="border-warning/40 bg-warning-subtle text-warning-text flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <p className="tabular-nums">
            {creditConfirmText(activeConfirm)} Confirma para registrarla de todos modos.
          </p>
        </div>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
