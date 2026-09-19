'use client';

/**
 * M8 · Convertir una cotización vigente en venta: `NajaModal` md con dos
 * `StepCard` (Entrega · Pago). La venta respeta los precios cotizados; aquí
 * solo se elige el almacén que entrega y cómo se paga. Si rebasa el límite de
 * crédito, el servidor bloquea o pide confirmar (`ventas.exceder_credito`).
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
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MONEY_METHOD_LABEL, MONEY_METHODS, type MoneyMethod } from '@/lib/finance/money';
import { formatCurrency } from '@/lib/i18n/formatters';
import { WAREHOUSE_KIND_LABEL, type WarehouseRow } from '@/lib/inventory/model';
import {
  SALE_PAYMENT_METHOD_LABEL,
  SALE_PAYMENT_METHODS,
  type QuoteRow,
  type SalePaymentMethod,
} from '@/lib/quotes/model';
import { convertQuoteAction } from '@/lib/sales/actions';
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

  return (
    <NajaModal
      open={quote !== null}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Receipt}
      title="Convertir en venta"
      description={
        quote
          ? `${quote.folio} · ${quote.customer.name} · ${formatCurrency(quote.total)}. La venta respeta los precios cotizados.`
          : undefined
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending
              ? 'Registrando…'
              : confirming
                ? 'Sí, vender sobre el límite'
                : 'Convertir en venta'}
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
}: {
  quote: QuoteRow;
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  onPending: (pending: boolean) => void;
  onConfirming: (confirming: boolean) => void;
}) {
  const router = useRouter();
  const mine = warehouses.find((w) => w.id === defaultWarehouseId);
  const [warehouseId, setWarehouseId] = React.useState(
    mine?.id ?? (warehouses.length === 1 ? warehouses[0]!.id : ''),
  );
  const [method, setMethod] = React.useState<SalePaymentMethod | ''>(quote.proposedPayment ?? '');
  const [initialPayment, setInitialPayment] = React.useState('');
  const [initialMethod, setInitialMethod] = React.useState<MoneyMethod | ''>('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [credit, setCredit] = React.useState<{
    available: number;
    owed: number;
    limit: number;
  } | null>(null);

  const onCredit = method === 'credito';
  const initial = onCredit ? Math.max(Number(initialPayment) || 0, 0) : 0;

  function resetConfirm() {
    setCredit(null);
    onConfirming(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!warehouseId) next.warehouseId = 'Elige el almacén que entrega';
    if (!method) next.paymentMethod = 'Elige la forma de pago';
    if (initial > quote.total) next.initialPayment = 'No puede ser mayor que el total';
    if (initial > 0 && !initialMethod) next.initialPaymentMethod = 'Elige cómo se recibió';
    setErrors(next);
    if (Object.keys(next).length > 0 || !method) return;

    onPending(true);
    setAlert({ status: 'success' });
    const res = await convertQuoteAction({
      quoteId: quote.id,
      warehouseId,
      paymentMethod: method,
      initialPayment,
      initialPaymentMethod: initialMethod,
      allowOverCredit: credit !== null,
    });
    onPending(false);

    if (!res.ok) {
      resetConfirm();
      setErrors(res.fieldErrors ?? {});
      // `lines` (existencia) no es un campo de este modal: va como alerta general.
      const inline = ['warehouseId', 'paymentMethod', 'initialPayment', 'initialPaymentMethod'];
      const hasInline = Object.keys(res.fieldErrors ?? {}).some((k) => inline.includes(k));
      setAlert({
        status: 'error',
        message: res.error,
        fieldErrors: hasInline ? res.fieldErrors : undefined,
      });
      return;
    }
    if (res.data.status === 'confirm_credit') {
      setCredit({ available: res.data.available, owed: res.data.owed, limit: res.data.limit });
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
      <StepCard step={1} title="Entrega" hint="La venta descuenta de este almacén">
        <Field label="Almacén que entrega" required error={errors.warehouseId}>
          <Select
            value={warehouseId}
            onValueChange={(v) => {
              setWarehouseId(v);
              resetConfirm();
            }}
          >
            <SelectTrigger
              className="bg-bg-base w-full"
              aria-label="Almacén que entrega"
              aria-invalid={Boolean(errors.warehouseId)}
            >
              <SelectValue placeholder="Elige un almacén" />
            </SelectTrigger>
            <SelectContent>
              {warehouses.map((w) => (
                <SelectItem key={w.id} value={w.id} textValue={w.name}>
                  {w.name}
                  <span className="text-muted-foreground text-xs">
                    {WAREHOUSE_KIND_LABEL[w.kind].toLowerCase()}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </StepCard>

      <StepCard step={2} title="Pago" hint="De contado se cobra completo ahora">
        <Field label="Forma de pago" required error={errors.paymentMethod}>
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
            Rebasa el límite de crédito: al cliente le quedan {formatCurrency(credit.available)} de{' '}
            {formatCurrency(credit.limit)} y esta venta deja {formatCurrency(credit.owed)} a
            crédito. Confirma para registrarla de todos modos.
          </p>
        </div>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
