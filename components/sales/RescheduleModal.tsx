'use client';

/**
 * M8 · Reprogramar el plan de pagos de una venta a crédito (`ventas.modificar`).
 * Lo ya pagado se conserva tal cual (los pagos cubiertos y la parte cubierta
 * del que va a medias); solo se reparte de nuevo el saldo, con fechas desde
 * hoy. Pasar de los días de crédito del cliente lo valida el servidor
 * (`ventas.exceder_credito`). Queda en la actividad con su motivo.
 */

import * as React from 'react';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';

import {
  resolveSchedule,
  ScheduleEditor,
  scheduleProblem,
} from '@/components/sales/ScheduleEditor';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency } from '@/lib/i18n/formatters';
import { rescheduleSaleAction } from '@/lib/sales/actions';
import { planProgress, type SaleRow, type ScheduleDraftRow } from '@/lib/sales/model';

const FORM_ID = 'reschedule-form';

export function RescheduleModal({
  sale,
  today,
  creditDays,
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado. */
  sale: SaleRow | null;
  today: string;
  /** Días de crédito del cliente, para el aviso de plazo. */
  creditDays: number;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = React.useState(false);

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
      title="Reprogramar pagos"
      description={
        sale
          ? `${sale.folio} · ${sale.customer.name} · saldo ${formatCurrency(sale.balance)}. Lo pagado se queda como está.`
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
            {busy ? 'Guardando…' : 'Guardar fechas'}
          </Button>
        </>
      }
    >
      {sale && (
        <RescheduleForm
          key={sale.id}
          sale={sale}
          today={today}
          creditDays={creditDays}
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

function RescheduleForm({
  sale,
  today,
  creditDays,
  onBusy,
  onSaved,
}: {
  sale: SaleRow;
  today: string;
  creditDays: number;
  onBusy: (busy: boolean) => void;
  onSaved: () => void;
}) {
  const progress = planProgress(sale, today);
  // Lo cubierto se conserva: pagos completos y la parte pagada del que va a medias.
  const kept = progress.rows
    .filter((r) => r.covered > 0)
    .map((r) => ({ dueDate: r.dueDate, amount: r.covered }));
  const [rows, setRows] = React.useState<ScheduleDraftRow[]>(() =>
    progress.rows
      .filter((r) => r.state !== 'pagado')
      .map((r) => ({ dueDate: r.dueDate, amount: String(r.amount - r.covered) })),
  );
  const [reason, setReason] = React.useState('');
  const [errors, setErrors] = React.useState<{ schedule?: string; reason?: string }>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const submitting = React.useRef(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current) return;
    const next: typeof errors = {};
    const problem = scheduleProblem(rows, sale.balance, today);
    if (problem) next.schedule = problem;
    if (reason.trim().length < 3) next.reason = 'Explica por qué se reprograma';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    submitting.current = true;
    onBusy(true);
    setAlert({ status: 'success' });
    const res = await rescheduleSaleAction({
      saleId: sale.id,
      schedule: [...kept, ...resolveSchedule(rows, sale.balance)],
      reason,
    });
    submitting.current = false;
    onBusy(false);
    if (!res.ok) {
      setErrors({ schedule: res.fieldErrors?.schedule, reason: res.fieldErrors?.reason });
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      `${res.data.folio} reprogramada en ${res.data.installments} ${res.data.installments === 1 ? 'pago' : 'pagos'}`,
    );
    onSaved();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard
        step={1}
        title="Fechas"
        hint={
          sale.paidAmount > 0
            ? `Ya pagó ${formatCurrency(sale.paidAmount)}; se reparte el saldo de ${formatCurrency(sale.balance)}`
            : `Se reparte el total de ${formatCurrency(sale.balance)}`
        }
      >
        <ScheduleEditor
          rows={rows}
          amount={sale.balance}
          startDate={today}
          creditDays={Math.max(creditDays - daysSince(sale.date, today), 0)}
          error={errors.schedule}
          onChange={(r) => {
            setRows(r);
            setErrors((x) => ({ ...x, schedule: undefined }));
          }}
        />
      </StepCard>
      <StepCard step={2} title="Motivo" hint="Queda en la actividad">
        <Field label="¿Por qué se reprograma?" required error={errors.reason}>
          <Textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrors((x) => ({ ...x, reason: undefined }));
            }}
            placeholder="Ej. Pidió pagar en dos quincenas"
            className="bg-bg-base min-h-20"
            aria-invalid={Boolean(errors.reason)}
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}

function daysSince(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000);
}
