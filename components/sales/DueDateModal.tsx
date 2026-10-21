'use client';

/**
 * M8 · Cambiar el vencimiento de una venta a crédito (`ventas.modificar`): una
 * sola fecha para todo el saldo, con motivo. Lo pagado se queda como está.
 * Pasar de los días de crédito del cliente pide `ventas.exceder_credito` (sin
 * él, el calendario topa en su último día; el servidor lo vuelve a validar).
 * Una venta contra entrega pasa a crédito y un plan viejo de varias fechas
 * queda en una sola. Queda en la actividad con su motivo.
 */

import * as React from 'react';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';

import { usePermissions } from '@/components/providers/PermissionsProvider';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { changeDueDateAction } from '@/lib/sales/actions';
import type { SaleRow } from '@/lib/sales/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

const FORM_ID = 'due-date-form';

/** Último día que cubren los días de crédito del cliente. */
export function creditLimitDate(sale: Pick<SaleRow, 'date' | 'customer'>): string {
  return toIsoDate(addDays(parseIsoDate(sale.date), sale.customer.creditDays));
}

export function DueDateModal({
  sale,
  today,
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado. */
  sale: SaleRow | null;
  today: string;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const plan = (sale?.installments.length ?? 0) > 1;

  return (
    <NajaModal
      open={sale !== null}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={CalendarClock}
      title="Cambiar vencimiento"
      description={
        sale
          ? `${sale.folio} · ${sale.customer.name} · saldo ${formatCurrency(sale.balance)}. ${
              sale.pendingPayment
                ? 'Deja de cobrarse al entregar y queda a crédito.'
                : plan
                  ? 'Sus fechas de pago quedan en una sola.'
                  : 'Lo pagado se queda como está.'
            }`
          : undefined
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar vencimiento'}
          </Button>
        </>
      }
    >
      {sale && (
        <DueDateForm
          key={sale.id}
          sale={sale}
          today={today}
          onBusy={setBusy}
          onSaved={() => {
            onOpenChange(false);
            onSaved();
          }}
        />
      )}
    </NajaModal>
  );
}

function DueDateForm({
  sale,
  today,
  onBusy,
  onSaved,
}: {
  sale: SaleRow;
  today: string;
  onBusy: (busy: boolean) => void;
  onSaved: () => void;
}) {
  const canExceed = usePermissions().has('ventas.exceder_credito');
  const limit = creditLimitDate(sale);
  const days = sale.customer.creditDays;
  const [dueDate, setDueDate] = React.useState(
    sale.dueDate && sale.dueDate >= today ? sale.dueDate : '',
  );
  const [reason, setReason] = React.useState('');
  const [errors, setErrors] = React.useState<{ dueDate?: string; reason?: string }>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const submitting = React.useRef(false);
  const beyond = dueDate !== '' && dueDate > limit;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current) return;
    const next: typeof errors = {};
    if (!dueDate) next.dueDate = 'Elige la fecha';
    else if (dueDate < today) next.dueDate = 'El vencimiento no puede ser antes de hoy';
    else if (beyond && !canExceed) next.dueDate = `Elige una fecha hasta el ${formatDate(limit)}`;
    if (reason.trim().length < 3) next.reason = 'Explica por qué cambia el vencimiento';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    submitting.current = true;
    onBusy(true);
    setAlert({ status: 'success' });
    const res = await changeDueDateAction({ saleId: sale.id, dueDate, reason });
    submitting.current = false;
    onBusy(false);
    if (!res.ok) {
      setErrors({ dueDate: res.fieldErrors?.dueDate, reason: res.fieldErrors?.reason });
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`${res.data.folio} vence el ${formatDate(res.data.dueDate)}`);
    onSaved();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard
        step={1}
        title="Nueva fecha"
        hint={
          days > 0
            ? `Su crédito es de ${days} ${days === 1 ? 'día' : 'días'}: hasta el ${formatDate(limit)}`
            : 'El cliente no tiene días de crédito'
        }
      >
        <Field label="Vence el" required error={errors.dueDate}>
          <DatePicker
            value={dueDate}
            min={today}
            max={canExceed ? undefined : limit}
            aria-label="Fecha de vencimiento"
            onChange={(next) => {
              setDueDate(next);
              setErrors((x) => ({ ...x, dueDate: undefined }));
            }}
            aria-invalid={Boolean(errors.dueDate)}
          />
        </Field>
        {beyond && canExceed && !errors.dueDate && (
          <p className="text-warning-text text-xs">
            Pasa de los días de crédito del cliente ({formatDate(limit)}).
          </p>
        )}
      </StepCard>
      <StepCard step={2} title="Motivo" hint="Queda en la actividad">
        <Field label="¿Por qué cambia?" required error={errors.reason}>
          <Textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrors((x) => ({ ...x, reason: undefined }));
            }}
            placeholder="Ej. Pidió una semana más para pagar"
            className="bg-bg-base min-h-20"
            aria-invalid={Boolean(errors.reason)}
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
