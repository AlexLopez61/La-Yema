'use client';

/**
 * M8 de Entregas: «No se pudo entregar» (motivo), «Reprogramar» (otro día u
 * otra camioneta) y «Liquidar ruta» (el efectivo que cobró el conductor contra
 * el que entrega al volver, y lo que regresa a la bodega).
 */

import * as React from 'react';
import { CalendarClock, CircleX, HandCoins } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import {
  rescheduleDeliveryAction,
  setDeliveryStatusAction,
  settleRouteAction,
} from '@/lib/deliveries/actions';
import {
  FAILED_REASON_LABEL,
  FAILED_REASONS,
  formatQty,
  loadSheet,
  stopsToReturn,
  type DeliveryRoute,
  type DeliveryStop,
  type FailedReason,
} from '@/lib/deliveries/model';
import { MONEY_METHOD_LABEL, MONEY_METHODS, roundMoney } from '@/lib/finance/money';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import { currentPosition } from '@/lib/utils/geolocation';
import { cn } from '@/lib/utils';

const CHIP =
  'rounded-md border px-3 py-1.5 text-sm transition-colors duration-150 outline-none focus-visible:border-ring/50 focus-visible:shadow-focus cursor-pointer';

function ModalFooter({
  busy,
  formId,
  label,
  busyLabel = 'Guardando…',
  onCancel,
}: {
  busy: boolean;
  formId: string;
  label: string;
  busyLabel?: string;
  onCancel: () => void;
}) {
  return (
    <>
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        Cancelar
      </Button>
      <Button type="submit" form={formId} disabled={busy}>
        {busy ? busyLabel : label}
      </Button>
    </>
  );
}

// ---------------------------------------------------------------------------
// No se pudo entregar
// ---------------------------------------------------------------------------

export function FailStopModal({
  stop,
  onOpenChange,
  onDone,
}: {
  stop: DeliveryStop | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <NajaModal
      open={stop !== null}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={CircleX}
      iconTone="danger"
      title="No se pudo entregar"
      description={stop ? `${stop.folio} · ${stop.customer.name}` : undefined}
      footer={
        <ModalFooter
          busy={busy}
          formId="fail-stop-form"
          label="Marcar no entregada"
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      {stop && (
        <FailForm
          key={stop.saleId}
          stop={stop}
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

function FailForm({
  stop,
  onBusy,
  onDone,
}: {
  stop: DeliveryStop;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const [reason, setReason] = React.useState<FailedReason | null>(null);
  const [notes, setNotes] = React.useState('');
  const [errors, setErrors] = React.useState<{ reason?: string; notes?: string }>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!reason) next.reason = 'Elige qué pasó';
    else if (reason === 'otro' && !notes.trim()) next.notes = 'Cuenta brevemente qué pasó';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    onBusy(true);
    const point = await currentPosition();
    const res = await setDeliveryStatusAction({
      saleId: stop.saleId,
      status: 'no_entregada',
      reason: reason!,
      notes,
      point: point ?? undefined,
    });
    onBusy(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`${stop.folio} quedó como no entregada`);
    onDone();
  }

  return (
    <form id="fail-stop-form" onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="¿Qué pasó?" hint="La oficina la reprograma para otro día.">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Motivo">
          {FAILED_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={cn(CHIP, reason === r ? CHIP_ACTIVE : CHIP_IDLE)}
            >
              {FAILED_REASON_LABEL[r]}
            </button>
          ))}
        </div>
        {errors.reason && (
          <p className="text-danger-text text-xs" role="alert">
            {errors.reason}
          </p>
        )}
        <Field label="Notas" required={reason === 'otro'} error={errors.notes}>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            placeholder="Ej. Abre hasta las 10"
            className="bg-bg-base min-h-20"
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Reprogramar
// ---------------------------------------------------------------------------

export function RescheduleStopModal({
  stop,
  vehicles,
  currentVehicleId,
  today,
  onOpenChange,
  onDone,
}: {
  stop: DeliveryStop | null;
  vehicles: { id: string; name: string }[];
  currentVehicleId: string | null;
  today: string;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <NajaModal
      open={stop !== null}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={CalendarClock}
      title="Reprogramar entrega"
      description={stop ? `${stop.folio} · ${stop.customer.name}` : undefined}
      footer={
        <ModalFooter
          busy={busy}
          formId="reschedule-stop-form"
          label="Reprogramar"
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      {stop && (
        <RescheduleForm
          key={stop.saleId}
          stop={stop}
          vehicles={vehicles}
          currentVehicleId={currentVehicleId}
          today={today}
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

function RescheduleForm({
  stop,
  vehicles,
  currentVehicleId,
  today,
  onBusy,
  onDone,
}: {
  stop: DeliveryStop;
  vehicles: { id: string; name: string }[];
  currentVehicleId: string | null;
  today: string;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const tomorrow = toIsoDate(addDays(parseIsoDate(today), 1));
  const [date, setDate] = React.useState(stop.deliveryDate > today ? stop.deliveryDate : tomorrow);
  const [vehicleId, setVehicleId] = React.useState(currentVehicleId ?? vehicles[0]?.id ?? '');
  const [reason, setReason] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    onBusy(true);
    const res = await rescheduleDeliveryAction({ saleId: stop.saleId, date, vehicleId, reason });
    onBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`${stop.folio} reprogramada`);
    onDone();
  }

  return (
    <form id="reschedule-stop-form" onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="¿Cuándo y en qué camioneta?">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha" required error={errors.date}>
            <div className="flex flex-wrap gap-2">
              <DatePicker
                min={today}
                value={date}
                onChange={setDate}
                aria-label="Fecha"
                aria-invalid={Boolean(errors.date)}
                className="bg-bg-base"
              />
            </div>
          </Field>
          <Field label="Camioneta" required error={errors.vehicleId}>
            <Select value={vehicleId} onValueChange={setVehicleId}>
              <SelectTrigger className="bg-bg-base w-full">
                <SelectValue placeholder="Elige la camioneta" />
              </SelectTrigger>
              <SelectContent>
                {vehicles.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { label: 'Hoy', value: today },
            { label: 'Mañana', value: tomorrow },
          ].map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setDate(o.value)}
              className={cn(CHIP, date === o.value ? CHIP_ACTIVE : CHIP_IDLE)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <Field label="Motivo" hint="Opcional: queda en el historial de la entrega.">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="Ej. El cliente pidió que fuera mañana"
            className="bg-bg-base min-h-16"
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Reprogramar varias
// ---------------------------------------------------------------------------

type BulkItem = { stop: DeliveryStop; route: DeliveryRoute };

/**
 * Reprograma de un jalón las atrasadas y las no entregadas (con
 * `entregas.despachar`): llegan todas marcadas, se elige el día (hoy por
 * omisión) y la camioneta, y cada una pasa por `reschedule_delivery` igual que
 * una sola. Si alguna falla, el modal se queda con las que faltan.
 */
export function BulkRescheduleModal({
  open,
  items,
  vehicles,
  today,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  items: BulkItem[];
  vehicles: { id: string; name: string }[];
  today: string;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [count, setCount] = React.useState(items.length);
  return (
    <NajaModal
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={CalendarClock}
      title="Reprogramar entregas"
      description="Las atrasadas y las que no se entregaron"
      footer={
        <ModalFooter
          busy={busy}
          formId="bulk-reschedule-form"
          label={count === 1 ? 'Reprogramar 1' : `Reprogramar ${count}`}
          busyLabel="Reprogramando…"
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      {open && (
        <BulkRescheduleForm
          items={items}
          vehicles={vehicles}
          today={today}
          onBusy={setBusy}
          onCount={setCount}
          onPartial={onDone}
          onDone={() => {
            onOpenChange(false);
            onDone();
          }}
        />
      )}
    </NajaModal>
  );
}

function BulkRescheduleForm({
  items,
  vehicles,
  today,
  onBusy,
  onCount,
  onPartial,
  onDone,
}: {
  items: BulkItem[];
  vehicles: { id: string; name: string }[];
  today: string;
  onBusy: (busy: boolean) => void;
  onCount: (count: number) => void;
  /** Algunas sí se reprogramaron: refresca el tablero sin cerrar. */
  onPartial: () => void;
  onDone: () => void;
}) {
  const tomorrow = toIsoDate(addDays(parseIsoDate(today), 1));
  const [selected, setSelected] = React.useState<Set<string>>(
    () => new Set(items.map((i) => i.stop.saleId)),
  );
  const [date, setDate] = React.useState(today);
  const [vehicleId, setVehicleId] = React.useState('same');
  const [reason, setReason] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const chosen = items.filter((i) => selected.has(i.stop.saleId));
  const allChecked = chosen.length === items.length && items.length > 0;
  React.useEffect(() => onCount(chosen.length), [chosen.length, onCount]);

  function toggle(saleId: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(saleId);
      else next.delete(saleId);
      return next;
    });
    setErrors((e) => ({ ...e, stops: '' }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (chosen.length === 0) {
      setErrors({ stops: 'Marca al menos una entrega.' });
      return;
    }
    onBusy(true);
    setAlert({ status: 'success' });
    const failed: string[] = [];
    const moved: string[] = [];
    for (const { stop, route } of chosen) {
      const res = await rescheduleDeliveryAction({
        saleId: stop.saleId,
        date,
        vehicleId: vehicleId === 'same' ? route.vehicle.id : vehicleId,
        reason,
      });
      if (res.ok) {
        moved.push(stop.saleId);
        continue;
      }
      if (res.fieldErrors?.date) {
        // La fecha no sirve para ninguna: no tiene caso seguir.
        setErrors({ date: res.fieldErrors.date });
        break;
      }
      failed.push(`${stop.folio}: ${res.error}`);
    }
    onBusy(false);
    const when = date === today ? 'hoy' : date === tomorrow ? 'mañana' : `el ${formatDate(date)}`;
    if (moved.length > 0) {
      toast.success(
        moved.length === 1
          ? `1 entrega reprogramada para ${when}`
          : `${moved.length} entregas reprogramadas para ${when}`,
      );
    }
    if (moved.length === chosen.length) {
      onDone();
      return;
    }
    if (moved.length > 0) {
      setSelected((prev) => new Set([...prev].filter((id) => !moved.includes(id))));
      onPartial();
    }
    if (failed.length > 0) {
      setAlert({ status: 'error', message: `No se pudieron reprogramar: ${failed.join(' · ')}` });
    }
  }

  return (
    <form id="bulk-reschedule-form" onSubmit={submit} noValidate className="space-y-4">
      <StepCard step={1} title="¿Cuáles?" hint="Llegan todas marcadas; quita las que no.">
        <label className="text-text-secondary flex cursor-pointer items-center gap-2 text-xs">
          <Checkbox
            checked={allChecked}
            onCheckedChange={(on) =>
              setSelected(on === true ? new Set(items.map((i) => i.stop.saleId)) : new Set())
            }
            aria-label="Marcar todas"
          />
          {allChecked ? 'Todas marcadas' : `${chosen.length} de ${items.length} marcadas`}
        </label>
        <ul className="border-border-subtle divide-border-subtle max-h-64 divide-y overflow-y-auto rounded-lg border">
          {items.map(({ stop, route }) => {
            const checked = selected.has(stop.saleId);
            const why = stop.late
              ? `Era para el ${formatDate(stop.deliveryDate)}`
              : stop.failedReason
                ? `No entregada · ${FAILED_REASON_LABEL[stop.failedReason]}`
                : 'No entregada';
            return (
              <li key={stop.saleId}>
                <label className="hover:bg-row-hover flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors duration-150">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(on) => toggle(stop.saleId, on === true)}
                    aria-label={`${stop.folio} · ${stop.customer.name}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="text-text-primary block truncate text-sm font-semibold">
                      {stop.customer.name}
                    </span>
                    <span className="text-text-tertiary block truncate text-xs tabular-nums">
                      {stop.folio} · {why}
                      {vehicles.length > 1 && ` · ${route.vehicle.name}`}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {errors.stops && (
          <p role="alert" className="text-danger-text text-sm">
            {errors.stops}
          </p>
        )}
      </StepCard>

      <StepCard step={2} title="¿Para cuándo?">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Hoy', value: today },
            { label: 'Mañana', value: tomorrow },
          ].map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setDate(o.value)}
              className={cn(CHIP, date === o.value ? CHIP_ACTIVE : CHIP_IDLE)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha" required error={errors.date}>
            <DatePicker
              min={today}
              value={date}
              onChange={(v) => v && setDate(v)}
              aria-label="Fecha"
              aria-invalid={Boolean(errors.date)}
              className="bg-bg-base"
            />
          </Field>
          {vehicles.length > 1 && (
            <Field label="Camioneta" required>
              <Select value={vehicleId} onValueChange={setVehicleId}>
                <SelectTrigger className="bg-bg-base w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="same">La misma de cada una</SelectItem>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        <Field label="Motivo" hint="Opcional: queda en el historial de cada entrega.">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="Ej. No se alcanzaron a entregar"
            className="bg-bg-base min-h-16"
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Liquidar ruta
// ---------------------------------------------------------------------------

export function SettleRouteModal({
  route,
  date,
  onOpenChange,
  onDone,
}: {
  route: DeliveryRoute | null;
  date: string;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <NajaModal
      open={route !== null}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="lg"
      headerAlign="center"
      footerMuted
      icon={HandCoins}
      title="Liquidar ruta"
      description={
        route
          ? `${route.vehicle.name}${route.driver ? ` · ${route.driver.name}` : ''}. Cuenta el efectivo que entrega el conductor.`
          : undefined
      }
      footer={
        <ModalFooter
          busy={busy}
          formId="settle-route-form"
          label="Liquidar ruta"
          onCancel={() => onOpenChange(false)}
        />
      }
    >
      {route && (
        <SettleForm
          key={route.vehicle.id}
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

function SettleForm({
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
  const expected = route.collected.efectivo;
  const [counted, setCounted] = React.useState(String(expected));
  const [notes, setNotes] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const countedNumber = Number(counted);
  const valid = counted.trim() !== '' && Number.isFinite(countedNumber) && countedNumber >= 0;
  const difference = valid ? roundMoney(countedNumber - expected) : 0;
  const payments = route.stops.flatMap((s) =>
    s.events
      .filter((e) => e.kind === 'cobro' && e.amount && e.routeId === route.route?.id)
      .map((e, i) => ({
        key: `${s.saleId}-${i}`,
        stop: s,
        method: e.method,
        amount: e.amount ?? 0,
      })),
  );
  const toReturn = loadSheet(stopsToReturn(route.stops));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) {
      setErrors({ counted: 'Escribe el efectivo que entrega (0 si no trae).' });
      return;
    }
    onBusy(true);
    const res = await settleRouteAction({
      date,
      vehicleId: route.vehicle.id,
      counted: countedNumber,
      notes,
    });
    onBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      res.data.difference === 0
        ? `${route.vehicle.name} liquidada · cuadra`
        : `${route.vehicle.name} liquidada · ${res.data.difference < 0 ? 'faltaron' : 'sobraron'} ${formatCurrency(Math.abs(res.data.difference))}`,
    );
    onDone();
  }

  return (
    <form id="settle-route-form" onSubmit={submit} noValidate className="space-y-4">
      <StepCard step={1} title="Lo que cobró" hint="Cada cobro ya está en Caja como abono.">
        {payments.length === 0 ? (
          <p className="text-text-tertiary text-sm">No cobró nada en esta ruta.</p>
        ) : (
          <ul className="divide-border-subtle border-border-subtle divide-y rounded-lg border text-sm">
            {payments.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0">
                  <span className="text-text-primary block truncate">{p.stop.customer.name}</span>
                  <span className="text-text-tertiary block text-xs">
                    <span className="tabular-nums">{p.stop.folio}</span>
                    {p.method && ` · ${MONEY_METHOD_LABEL[p.method]}`}
                  </span>
                </span>
                <span className="text-text-primary font-semibold tabular-nums">
                  {formatCurrency(p.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {MONEY_METHODS.map((m) => (
            <div key={m} className="bg-bg-base rounded-lg px-3 py-2">
              <dt className="text-text-tertiary text-xs">{MONEY_METHOD_LABEL[m]}</dt>
              <dd className="text-text-primary font-semibold tabular-nums">
                {formatCurrency(route.collected[m])}
              </dd>
            </div>
          ))}
        </dl>
      </StepCard>

      <StepCard step={2} title="Lo que regresa a la bodega" hint="Lo que salió y no se entregó.">
        {toReturn.length === 0 ? (
          <p className="text-text-tertiary text-sm">Se entregó todo.</p>
        ) : (
          <ul className="text-sm">
            {toReturn.map((item) => (
              <li key={item.key} className="flex items-center justify-between gap-3 py-1">
                <span className="text-text-primary">
                  {item.productName} · {item.presentationName}
                </span>
                <span className="text-text-primary font-semibold tabular-nums">
                  {formatQty(item.qty)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </StepCard>

      <StepCard step={3} title="Efectivo que entrega">
        <Field label={`Esperado ${formatCurrency(expected)}`} required error={errors.counted}>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
            className="bg-bg-base h-11 text-base tabular-nums"
            aria-invalid={Boolean(errors.counted)}
          />
        </Field>
        {valid && (
          <p
            className={cn(
              'text-sm font-semibold tabular-nums',
              difference === 0
                ? 'text-success-text'
                : difference < 0
                  ? 'text-danger-text'
                  : 'text-warning-text',
            )}
          >
            {difference === 0
              ? 'Cuadra con lo cobrado'
              : difference < 0
                ? `Faltan ${formatCurrency(-difference)}`
                : `Sobran ${formatCurrency(difference)}`}
          </p>
        )}
        <Field label="Notas" hint="Opcional: por qué no cuadra, quién recibió el dinero…">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            className="bg-bg-base min-h-16"
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
