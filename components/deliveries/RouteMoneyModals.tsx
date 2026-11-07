'use client';

/**
 * El dinero del repartidor (0033), en M8:
 *   · «Fondo de cambio»: lo que la oficina le da al salir (sale de la caja y
 *     regresa al liquidar).
 *   · «Registrar gasto»: gasolina, casetas, comida o una reparación pagadas con
 *     lo cobrado, con la foto del ticket (obligatoria).
 *   · «Quitar gasto»: uno capturado por error, con motivo.
 *   · «Registrar pago» de un adeudo: efectivo (entra a la caja), descuento de
 *     nómina o se le perdona (con motivo).
 *   · «Quitar pago»: uno capturado por error, con motivo.
 */

import * as React from 'react';
import { Ban, Camera, ImagePlus, Receipt, Wallet, X } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import {
  registerDriverDebtPaymentAction,
  registerRouteExpenseAction,
  setRouteFloatAction,
  voidDriverDebtPaymentAction,
  voidRouteExpenseAction,
} from '@/lib/deliveries/actions';
import {
  DEBT_PAYMENT_LABEL,
  DEBT_PAYMENT_METHODS,
  ROUTE_EXPENSE_KINDS,
  ROUTE_EXPENSE_LABEL,
  type DebtEntry,
  type DebtPaymentMethod,
  type DeliveryRoute,
  type RouteExpense,
  type RouteExpenseKind,
} from '@/lib/deliveries/model';
import { formatCurrency } from '@/lib/i18n/formatters';
import { compressImage } from '@/lib/utils/image';
import { cn } from '@/lib/utils';

const CHIP =
  'h-10 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none focus-visible:border-ring/50 focus-visible:shadow-focus';

function Footer({
  busy,
  formId,
  label,
  onCancel,
}: {
  busy: boolean;
  formId: string;
  label: string;
  onCancel: () => void;
}) {
  return (
    <>
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        Cancelar
      </Button>
      <Button type="submit" form={formId} disabled={busy}>
        {busy ? 'Guardando…' : label}
      </Button>
    </>
  );
}

function Chips<T extends string>({
  label,
  options,
  value,
  invalid,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | '';
  invalid?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            CHIP,
            value === o.value ? CHIP_ACTIVE : CHIP_IDLE,
            invalid && value !== o.value && 'border-destructive/50',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fondo de cambio
// ---------------------------------------------------------------------------

export function RouteFloatModal({
  route,
  date,
  dayText,
  onOpenChange,
  onDone,
}: {
  /** null = cerrado. */
  route: DeliveryRoute | null;
  date: string;
  /** «hoy», «mañana» o la fecha, para el texto. */
  dayText: string;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const current = route?.route?.floatAmount ?? 0;
  const [amount, setAmount] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [busy, setBusy] = React.useState(false);

  // Cada camioneta abre con su fondo actual.
  const [lastId, setLastId] = React.useState<string | null>(null);
  const id = route?.vehicle.id ?? null;
  if (id !== lastId) {
    setLastId(id);
    setAmount(current > 0 ? String(current) : '');
    setError(undefined);
    setAlert({ status: 'success' });
  }

  const value = Number(amount);
  const valid = amount.trim() !== '' && Number.isFinite(value) && value >= 0;
  const label =
    valid && value > 0
      ? `Dar ${formatCurrency(value)}`
      : current > 0
        ? 'Quitar el fondo'
        : 'Dar fondo';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!route) return;
    if (!valid) {
      setError('Escribe cuánto le das (0 para quitarlo).');
      return;
    }
    setBusy(true);
    const res = await setRouteFloatAction({ date, vehicleId: route.vehicle.id, amount: value });
    setBusy(false);
    if (!res.ok) {
      setError(res.fieldErrors?.amount);
      if (!res.fieldErrors?.amount) setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      value > 0
        ? `Fondo de ${formatCurrency(value)} para ${route.vehicle.name}`
        : `${route.vehicle.name} sin fondo de cambio`,
    );
    onOpenChange(false);
    onDone();
  }

  return (
    <NajaModal
      open={route !== null}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="sm"
      headerAlign="center"
      footerMuted
      icon={Wallet}
      title="Fondo de cambio"
      description={
        route
          ? `${route.vehicle.name}${route.driver ? ` · ${route.driver.name}` : ''} · ${dayText}`
          : undefined
      }
      footer={
        <Footer
          busy={busy}
          formId="route-float-form"
          label={label}
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      <form id="route-float-form" onSubmit={submit} noValidate className="space-y-3">
        <Field
          label="¿Cuánto le das?"
          required
          error={error}
          hint="Sale de la caja ahora y regresa cuando se hacen cuentas."
        >
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="1"
            placeholder="0.00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(undefined);
            }}
            className="bg-recessed h-11 text-base tabular-nums"
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </Field>
        <ActionErrorAlert state={alert} />
      </form>
    </NajaModal>
  );
}

// ---------------------------------------------------------------------------
// Gasto en ruta
// ---------------------------------------------------------------------------

const EXPENSE_OPTIONS = ROUTE_EXPENSE_KINDS.map((k) => ({
  value: k,
  label: ROUTE_EXPENSE_LABEL[k],
}));

export function RouteExpenseModal({
  route,
  date,
  open,
  onOpenChange,
  onDone,
}: {
  route: DeliveryRoute;
  date: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <NajaModal
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Receipt}
      title="Registrar gasto"
      description={`Pagado con lo cobrado en ${route.vehicle.name}. Se descuenta de lo que entregas.`}
      footer={
        <Footer
          busy={busy}
          formId="route-expense-form"
          label="Registrar gasto"
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      {open && (
        <ExpenseForm
          route={route}
          date={date}
          onBusy={setBusy}
          onDone={() => {
            onOpenChange(false);
            onDone();
          }}
        />
      )}
    </NajaModal>
  );
}

function ExpenseForm({
  route,
  date,
  onBusy,
  onDone,
}: {
  route: DeliveryRoute;
  date: string;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const photoInput = React.useRef<HTMLInputElement>(null);
  const [kind, setKind] = React.useState<RouteExpenseKind | ''>('');
  const [amount, setAmount] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [photo, setPhoto] = React.useState<Blob | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  React.useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    const compressed = await compressImage(file);
    setPhoto(compressed);
    setPreview(URL.createObjectURL(compressed));
    setErrors((e) => ({ ...e, receipt: undefined }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    const next: Record<string, string | undefined> = {};
    if (!kind) next.kind = 'Elige en qué se gastó.';
    if (!(value > 0)) next.amount = 'Escribe cuánto pagaste.';
    if (kind === 'otro' && notes.trim().length === 0) next.notes = 'Escribe en qué se gastó.';
    if (!photo) next.receipt = 'Toma la foto del ticket.';
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      return;
    }
    const form = new FormData();
    form.set('date', date);
    form.set('vehicleId', route.vehicle.id);
    form.set('amount', String(value));
    form.set('kind', kind);
    form.set('notes', notes);
    form.set('receipt', new File([photo!], 'ticket.jpg', { type: photo!.type || 'image/jpeg' }));
    onBusy(true);
    const res = await registerRouteExpenseAction(form);
    onBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      `Gasto registrado · ${ROUTE_EXPENSE_LABEL[kind as RouteExpenseKind]} · ${formatCurrency(value)}`,
    );
    onDone();
  }

  return (
    <form id="route-expense-form" onSubmit={submit} noValidate className="space-y-4">
      <Field label="¿En qué?" required error={errors.kind}>
        <Chips
          label="En qué se gastó"
          options={EXPENSE_OPTIONS}
          value={kind}
          invalid={Boolean(errors.kind)}
          onChange={(k) => {
            setKind(k);
            setErrors((x) => ({ ...x, kind: undefined, notes: undefined }));
          }}
        />
      </Field>
      <Field label="¿Cuánto pagaste?" required error={errors.amount}>
        <Input
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          placeholder="0.00"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setErrors((x) => ({ ...x, amount: undefined }));
          }}
          className="bg-recessed h-11 text-base tabular-nums"
          aria-invalid={Boolean(errors.amount)}
        />
      </Field>
      <Field
        label="Nota"
        required={kind === 'otro'}
        hint={kind === 'otro' ? undefined : 'Opcional'}
        error={errors.notes}
      >
        <Input
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setErrors((x) => ({ ...x, notes: undefined }));
          }}
          maxLength={300}
          placeholder={kind === 'otro' ? 'Ej. Ponchadura en Periférico' : 'Ej. Gasolinera de la 60'}
          className="bg-recessed"
          aria-invalid={Boolean(errors.notes)}
        />
      </Field>
      <Field label="Foto del ticket" required error={errors.receipt}>
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void pickPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {preview ? (
          <div className="relative w-fit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview}
              alt="Foto del ticket"
              className="border-border-subtle max-h-48 rounded-lg border object-contain"
            />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Quitar la foto"
              onClick={() => {
                setPhoto(null);
                setPreview(null);
              }}
              className="absolute top-2 right-2"
            >
              <X className="size-4" />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => photoInput.current?.click()}
            className={cn(
              'text-soft-foreground hover:text-foreground hover:bg-row-hover focus-visible:border-ring/50 focus-visible:shadow-focus flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 text-base transition-colors duration-150 outline-none',
              errors.receipt ? 'border-destructive' : 'border-border',
            )}
          >
            {photo ? (
              <ImagePlus className="size-4" strokeWidth={1.5} />
            ) : (
              <Camera className="size-4" strokeWidth={1.5} />
            )}
            Tomar foto del ticket
          </button>
        )}
      </Field>
      <ActionErrorAlert state={alert} />
    </form>
  );
}

export function VoidRouteExpenseModal({
  expense,
  onOpenChange,
  onDone,
}: {
  /** null = cerrado. */
  expense: RouteExpense | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [lastId, setLastId] = React.useState<string | null>(null);
  if ((expense?.id ?? null) !== lastId) {
    setLastId(expense?.id ?? null);
    setReason('');
    setError(undefined);
  }

  async function confirm() {
    if (!expense) return;
    if (reason.trim().length < 3) {
      setError('Explica por qué se quita');
      return;
    }
    setBusy(true);
    const res = await voidRouteExpenseAction({ expenseId: expense.id, reason });
    setBusy(false);
    if (!res.ok) {
      setError(res.fieldErrors?.reason ?? res.error);
      return;
    }
    toast.success(`Gasto quitado · ${expense.label} · ${formatCurrency(expense.amount)}`);
    onOpenChange(false);
    onDone();
  }

  return (
    <ConfirmActionModal
      open={expense !== null}
      icon={Ban}
      tone="danger"
      title="¿Quitar este gasto?"
      description={
        expense
          ? `${expense.label} · ${formatCurrency(expense.amount)}. Ya no se descuenta de lo que entrega el repartidor.`
          : undefined
      }
      confirmLabel="Quitar gasto"
      busyLabel="Quitando…"
      busy={busy}
      onOpenChange={onOpenChange}
      onConfirm={confirm}
      detail={
        <Field label="Motivo" required error={error}>
          <Textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(undefined);
            }}
            placeholder="Ej. Lo capturé dos veces"
            className="bg-recessed min-h-20"
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </Field>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Adeudos del repartidor
// ---------------------------------------------------------------------------

const DEBT_OPTIONS = DEBT_PAYMENT_METHODS.map((m) => ({ value: m, label: DEBT_PAYMENT_LABEL[m] }));

export function DebtPaymentModal({
  debt,
  onOpenChange,
  onDone,
}: {
  /** null = cerrado. */
  debt: { driver: { id: string; name: string }; balance: number } | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = React.useState('');
  const [method, setMethod] = React.useState<DebtPaymentMethod | ''>('');
  const [notes, setNotes] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [busy, setBusy] = React.useState(false);
  const [lastId, setLastId] = React.useState<string | null>(null);
  if ((debt?.driver.id ?? null) !== lastId) {
    setLastId(debt?.driver.id ?? null);
    setAmount(debt ? String(debt.balance) : '');
    setMethod('');
    setNotes('');
    setErrors({});
    setAlert({ status: 'success' });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!debt) return;
    const value = Number(amount);
    const next: Record<string, string | undefined> = {};
    if (!(value > 0)) next.amount = 'Escribe cuánto paga.';
    else if (value > debt.balance) next.amount = `Debe ${formatCurrency(debt.balance)}.`;
    if (!method) next.method = 'Elige cómo paga.';
    if (method === 'perdon' && notes.trim().length < 3)
      next.notes = 'Explica por qué se le perdona.';
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      return;
    }
    setBusy(true);
    const res = await registerDriverDebtPaymentAction({
      driverId: debt.driver.id,
      amount: value,
      method: method as DebtPaymentMethod,
      notes,
    });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `${debt.driver.name} todavía debe ${formatCurrency(res.data.balance)}`
        : `${debt.driver.name} ya no debe nada`,
    );
    onOpenChange(false);
    onDone();
  }

  return (
    <NajaModal
      open={debt !== null}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="sm"
      headerAlign="center"
      footerMuted
      icon={Wallet}
      title="Registrar pago"
      description={
        debt ? `${debt.driver.name} debe ${formatCurrency(debt.balance)} de faltantes.` : undefined
      }
      footer={
        <Footer
          busy={busy}
          formId="debt-payment-form"
          label="Registrar pago"
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      <form id="debt-payment-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="¿Cómo paga?" required error={errors.method}>
          <Chips
            label="Cómo paga"
            options={DEBT_OPTIONS}
            value={method}
            invalid={Boolean(errors.method)}
            onChange={(m) => {
              setMethod(m);
              setErrors((x) => ({ ...x, method: undefined, notes: undefined }));
            }}
          />
        </Field>
        <Field
          label="Monto"
          required
          error={errors.amount}
          hint={method === 'efectivo' ? 'Entra a la caja en el corte de hoy.' : undefined}
        >
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setErrors((x) => ({ ...x, amount: undefined }));
            }}
            className="bg-recessed h-11 text-base tabular-nums"
            aria-invalid={Boolean(errors.amount)}
          />
        </Field>
        <Field
          label={method === 'perdon' ? 'Motivo' : 'Nota'}
          required={method === 'perdon'}
          hint={method === 'perdon' ? undefined : 'Opcional'}
          error={errors.notes}
        >
          <Textarea
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setErrors((x) => ({ ...x, notes: undefined }));
            }}
            maxLength={300}
            placeholder={
              method === 'perdon' ? 'Ej. Eran centavos de cambio' : 'Ej. Quincena del 15'
            }
            className="bg-recessed min-h-16"
            aria-invalid={Boolean(errors.notes)}
          />
        </Field>
        <ActionErrorAlert state={alert} />
      </form>
    </NajaModal>
  );
}

export function VoidDebtPaymentModal({
  entry,
  driverName,
  onOpenChange,
  onDone,
}: {
  /** null = cerrado. */
  entry: DebtEntry | null;
  driverName: string;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [lastId, setLastId] = React.useState<string | null>(null);
  if ((entry?.id ?? null) !== lastId) {
    setLastId(entry?.id ?? null);
    setReason('');
    setError(undefined);
  }

  async function confirm() {
    if (!entry) return;
    if (reason.trim().length < 3) {
      setError('Explica por qué se quita');
      return;
    }
    setBusy(true);
    const res = await voidDriverDebtPaymentAction({ id: entry.id, reason });
    setBusy(false);
    if (!res.ok) {
      setError(res.fieldErrors?.reason ?? res.error);
      return;
    }
    toast.success(`Pago quitado · ${driverName} · ${formatCurrency(entry.amount)}`);
    onOpenChange(false);
    onDone();
  }

  return (
    <ConfirmActionModal
      open={entry !== null}
      icon={Ban}
      tone="danger"
      title="¿Quitar este pago?"
      description={
        entry
          ? `${entry.method ? DEBT_PAYMENT_LABEL[entry.method] : 'Pago'} · ${formatCurrency(entry.amount)}. ${driverName} vuelve a deberlo.`
          : undefined
      }
      confirmLabel="Quitar pago"
      busyLabel="Quitando…"
      busy={busy}
      onOpenChange={onOpenChange}
      onConfirm={confirm}
      detail={
        <Field label="Motivo" required error={error}>
          <Textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(undefined);
            }}
            placeholder="Ej. No se descontó en la quincena"
            className="bg-recessed min-h-20"
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </Field>
      }
    />
  );
}
