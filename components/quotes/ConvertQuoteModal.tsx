'use client';

/**
 * M8 · Convertir una cotización vigente en venta: `NajaModal` md con dos
 * `StepCard` (Entrega · Pago). La venta respeta los precios cotizados y sale
 * de la bodega; aquí se elige si se la lleva o va a domicilio (camioneta y
 * fecha; la dirección sale de la cotización) y cómo se paga. Si rebasa el límite de
 * crédito, el servidor bloquea o pide confirmar (`ventas.exceder_credito`).
 * La forma de pago nunca llega preseleccionada (la propuesta de la cotización
 * solo se sugiere) y el botón nombra lo que pasa con el dinero.
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Receipt, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  MONEY_METHOD_LABEL,
  MONEY_METHODS,
  roundMoney,
  type MoneyMethod,
} from '@/lib/finance/money';
import { formatCurrency, todayIsoEnMexico } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import {
  SALE_PAYMENT_METHOD_LABEL,
  SALE_PAYMENT_METHODS,
  type QuoteRow,
  type SalePaymentMethod,
} from '@/lib/quotes/model';
import { convertQuoteAction } from '@/lib/sales/actions';
import { creditConfirmText, type CreditConfirm } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'convert-quote-form';

const CHIP =
  'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 rounded-md border px-3 text-sm transition-colors outline-none';

export function ConvertQuoteModal({
  quote,
  warehouses,
  defaultWarehouseId,
  onOpenChange,
}: {
  /** null = cerrado. */
  quote: QuoteRow | null;
  /** Almacenes activos. */
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [label, setLabel] = React.useState('Confirmar venta');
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
      title="Confirmar venta"
      description={
        quote
          ? `${quote.folio} · ${quote.customer.name} · ${formatCurrency(quote.total)}. La venta respeta los precios cotizados.`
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
            {pending ? 'Registrando…' : confirming ? 'Sí, vender sobre el límite' : label}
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
          onPending={setPending}
          onConfirming={setConfirming}
          onLabel={setLabel}
        />
      )}
    </NajaModal>
  );
}

function ConvertForm({
  quote,
  warehouses,
  defaultWarehouseId,
  onPending,
  onConfirming,
  onLabel,
}: {
  quote: QuoteRow;
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  onPending: (pending: boolean) => void;
  onConfirming: (confirming: boolean) => void;
  /** Texto del botón de confirmar según lo que pasa con el dinero. */
  onLabel: (label: string) => void;
}) {
  const router = useRouter();
  const [todayIso] = React.useState(todayIsoEnMexico);
  const bodegas = warehouses.filter((w) => w.kind === 'bodega');
  const vehicles = warehouses.filter((w) => w.kind === 'vehiculo');
  const [warehouseId, setWarehouseId] = React.useState(
    bodegas.find((w) => w.id === defaultWarehouseId)?.id ?? bodegas[0]?.id ?? '',
  );
  const [deliveryKind, setDeliveryKind] = React.useState<'mostrador' | 'domicilio' | ''>('');
  const [vehicleId, setVehicleId] = React.useState(
    vehicles.find((w) => w.id === defaultWarehouseId)?.id ??
      (vehicles.length === 1 ? vehicles[0]!.id : ''),
  );
  const [deliveryDate, setDeliveryDate] = React.useState(todayIso);
  const [method, setMethod] = React.useState<SalePaymentMethod | ''>('');
  const [initialPayment, setInitialPayment] = React.useState('');
  const [initialMethod, setInitialMethod] = React.useState<MoneyMethod | ''>('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [credit, setCredit] = React.useState<CreditConfirm | null>(null);
  const submitting = React.useRef(false);

  const onCredit = method === 'credito';
  const initial = onCredit ? Math.max(Number(initialPayment) || 0, 0) : 0;
  const owed = roundMoney(Math.max(quote.total - initial, 0));
  const label = !method
    ? 'Confirmar venta'
    : onCredit
      ? initial > 0
        ? `Recibir ${formatCurrency(initial)} y dejar ${formatCurrency(owed)} a crédito`
        : `Vender a crédito · ${formatCurrency(quote.total)}`
      : `Cobrar ${formatCurrency(quote.total)} en ${SALE_PAYMENT_METHOD_LABEL[method].toLowerCase()}`;
  React.useEffect(() => onLabel(label), [label, onLabel]);

  function resetConfirm() {
    setCredit(null);
    onConfirming(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current) return;
    const next: Record<string, string> = {};
    if (!warehouseId) next.warehouseId = 'Elige la bodega de donde sale';
    if (!deliveryKind) next.deliveryKind = 'Elige si se la lleva o va a domicilio';
    if (deliveryKind === 'domicilio' && !vehicleId) next.vehicleId = 'Elige la camioneta';
    if (deliveryKind === 'domicilio' && (!deliveryDate || deliveryDate < todayIso)) {
      next.deliveryDate = 'La entrega no puede ser antes de hoy';
    }
    if (!method) next.paymentMethod = 'Elige la forma de pago';
    if (initial > quote.total) next.initialPayment = 'No puede ser mayor que el total';
    if (initial > 0 && !initialMethod) next.initialPaymentMethod = 'Elige cómo se recibió';
    setErrors(next);
    if (Object.keys(next).length > 0 || !method) return;

    submitting.current = true;
    onPending(true);
    setAlert({ status: 'success' });
    const payment = {
      warehouseId,
      paymentMethod: method,
      initialPayment,
      initialPaymentMethod: initialMethod,
      allowOverCredit: credit !== null,
      deliveryKind: deliveryKind || 'mostrador',
      vehicleId: deliveryKind === 'domicilio' ? vehicleId : undefined,
      deliveryDate: deliveryKind === 'domicilio' ? deliveryDate : undefined,
    };
    let res;
    try {
      res = await convertQuoteAction({ quoteId: quote.id, ...payment });
    } catch {
      submitting.current = false;
      onPending(false);
      setAlert({
        status: 'error',
        message:
          'No se pudo confirmar el resultado. Revisa Ventas antes de volver a registrar la nota.',
      });
      return;
    }
    if (!res.ok) {
      onPending(false);
      submitting.current = false;
      resetConfirm();
      setErrors(res.fieldErrors ?? {});
      // `lines` (existencia) no es un campo de este modal: va como alerta general.
      const inline = [
        'warehouseId',
        'paymentMethod',
        'initialPayment',
        'initialPaymentMethod',
        'vehicleId',
        'deliveryDate',
      ];
      const hasInline = Object.keys(res.fieldErrors ?? {}).some((k) => inline.includes(k));
      setAlert({
        status: 'error',
        message: res.error,
        fieldErrors: hasInline ? res.fieldErrors : undefined,
      });
      return;
    }
    if (res.data.status === 'confirm_credit') {
      onPending(false);
      submitting.current = false;
      setCredit(res.data);
      onConfirming(true);
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `Venta ${res.data.folio} registrada · ${formatCurrency(res.data.balance)} a crédito`
        : `Venta ${res.data.folio} registrada por ${formatCurrency(res.data.total)}`,
    );
    router.push(`/ventas?ver=${res.data.id}` as Route);
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      {!warehouses.some((w) => w.kind === 'bodega') && (
        <p role="alert" className="text-warning-text text-sm">
          No hay bodegas activas. Configura una antes de registrar la venta.
        </p>
      )}
      <StepCard step={1} title="Entrega" hint="Sale de la bodega al vender">
        {bodegas.length > 1 && (
          <Field label="Bodega" required error={errors.warehouseId}>
            <Select value={warehouseId} onValueChange={setWarehouseId}>
              <SelectTrigger className="bg-bg-base w-full" aria-label="Bodega">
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
        <Field label="¿Cómo se entrega?" required error={errors.deliveryKind}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cómo se entrega">
            {(
              [
                ['mostrador', 'Se la lleva'],
                ...(vehicles.length > 0 ? [['domicilio', 'A domicilio']] : []),
              ] as ['mostrador' | 'domicilio', string][]
            ).map(([value, text]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={deliveryKind === value}
                onClick={() => setDeliveryKind(value)}
                className={cn(CHIP, deliveryKind === value ? CHIP_ACTIVE : CHIP_IDLE)}
              >
                {text}
              </button>
            ))}
          </div>
        </Field>
        {deliveryKind === 'domicilio' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Camioneta" required error={errors.vehicleId}>
              <Select value={vehicleId} onValueChange={setVehicleId}>
                <SelectTrigger
                  className="bg-bg-base w-full"
                  aria-label="Camioneta"
                  aria-invalid={Boolean(errors.vehicleId)}
                >
                  <SelectValue placeholder="Elige la camioneta" />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Fecha de entrega" required error={errors.deliveryDate}>
              <DatePicker
                value={deliveryDate}
                min={todayIso}
                onChange={setDeliveryDate}
                aria-label="Fecha de entrega"
                aria-invalid={Boolean(errors.deliveryDate)}
                className="bg-bg-base"
              />
            </Field>
          </div>
        )}
      </StepCard>

      <StepCard step={2} title="Pago" hint="De contado se cobra completo ahora">
        <Field
          label="Forma de pago"
          required
          error={errors.paymentMethod}
          hint={
            quote.proposedPayment
              ? `Propuesta en la cotización: ${SALE_PAYMENT_METHOD_LABEL[quote.proposedPayment].toLowerCase()}.`
              : undefined
          }
        >
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Forma de pago">
            {SALE_PAYMENT_METHODS.map((m) => {
              const active = method === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setMethod(m);
                    resetConfirm();
                  }}
                  className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
                >
                  {SALE_PAYMENT_METHOD_LABEL[m]}
                </button>
              );
            })}
          </div>
        </Field>

        {onCredit && (
          <>
            <Field label="Pago inicial" hint="Opcional" error={errors.initialPayment}>
              <Input
                value={initialPayment}
                onChange={(e) => {
                  setInitialPayment(e.target.value);
                  resetConfirm();
                }}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="0.00"
                className="bg-bg-base tabular-nums"
                aria-invalid={Boolean(errors.initialPayment)}
              />
            </Field>
            {initial > 0 && (
              <Field label="¿Cómo se recibió?" required error={errors.initialPaymentMethod}>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label="Forma del pago inicial"
                >
                  {MONEY_METHODS.map((m) => {
                    const active = initialMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setInitialMethod(m)}
                        className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
                      >
                        {MONEY_METHOD_LABEL[m]}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}
          </>
        )}
      </StepCard>

      {credit && (
        <div
          role="alert"
          className="border-warning/40 bg-warning-subtle text-warning-text flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <p className="tabular-nums">
            {creditConfirmText(credit)} Confirma para registrarla de todos modos.
          </p>
        </div>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
