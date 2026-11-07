'use client';

/**
 * M8 · Registrar que una factura se canceló. La cancelación se hace en el SAT
 * (o donde se timbró); aquí se guarda con el motivo del SAT y sus pedidos
 * vuelven a «por facturar» si siguen pidiendo factura. Destructivo: la
 * primaria va en rojo, como en `ConfirmDeleteModal`.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FileX2 } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import { cancelInvoiceAction } from '@/lib/invoices/actions';
import { CANCEL_REASON_LABEL, CANCEL_REASONS, type CancelReason } from '@/lib/invoices/sat';
import { cn } from '@/lib/utils';

const FORM_ID = 'cancel-invoice-form';

export type CancelTarget = {
  id: string;
  label: string;
  customerName: string;
  /** Pedidos que vuelven a «por facturar». */
  folios: string[];
  /** Motivo que conviene, según qué pasó (venta cancelada → 03, cambió de total → 01). */
  suggestedReason?: CancelReason;
};

export function CancelInvoiceModal({
  target,
  onOpenChange,
  onDone,
}: {
  target: CancelTarget | null;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  return (
    <NajaModal
      open={target !== null}
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open);
      }}
      dismissable={!pending}
      size="md"
      headerAlign="center"
      footerMuted
      icon={FileX2}
      title="Registrar cancelación"
      description={
        target
          ? `Factura ${target.label} · ${target.customerName}. Primero cancélala en el SAT; aquí solo se registra.`
          : undefined
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Volver
          </Button>
          <Button type="submit" form={FORM_ID} variant="destructive" disabled={pending}>
            {pending ? 'Guardando…' : 'Registrar cancelación'}
          </Button>
        </>
      }
    >
      {target && (
        <CancelForm
          key={target.id}
          target={target}
          onPending={setPending}
          onDone={() => {
            onOpenChange(false);
            onDone?.();
          }}
        />
      )}
    </NajaModal>
  );
}

function CancelForm({
  target,
  onPending,
  onDone,
}: {
  target: CancelTarget;
  onPending: (pending: boolean) => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const [reason, setReason] = React.useState<CancelReason | ''>(target.suggestedReason ?? '');
  const [notes, setNotes] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) {
      setError('Elige el motivo con el que se canceló en el SAT');
      return;
    }
    onPending(true);
    setAlert({ status: 'success' });
    const res = await cancelInvoiceAction({
      id: target.id,
      reason,
      notes: notes.trim() || undefined,
    });
    onPending(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`Factura ${target.label} cancelada`);
    onDone();
    router.refresh();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="Motivo del SAT" hint="El mismo con el que la cancelaste">
        <Field label="Motivo" required error={error}>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Motivo de cancelación">
            {CANCEL_REASONS.map((r) => {
              const active = reason === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setReason(r);
                    setError(undefined);
                  }}
                  className={cn(
                    'focus-visible:border-ring/50 focus-visible:shadow-focus min-h-9 cursor-pointer rounded-md border px-3 py-2 text-left text-sm transition-colors duration-150 outline-none',
                    active ? CHIP_ACTIVE : CHIP_IDLE,
                  )}
                >
                  <span className="tabular-nums">{r}</span> · {CANCEL_REASON_LABEL[r]}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Notas" hint="Opcional: la que la sustituye, quién la canceló…">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            placeholder="Ej. Se sustituye por la A-102"
            aria-label="Notas"
            className="bg-recessed min-h-16"
          />
        </Field>
      </StepCard>
      <p className="text-muted-foreground text-xs">
        {target.folios.length === 1
          ? `${target.folios[0]} vuelve a «Por facturar» si sigue pidiendo factura.`
          : `${target.folios.join(', ')} vuelven a «Por facturar» si siguen pidiendo factura.`}
      </p>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
