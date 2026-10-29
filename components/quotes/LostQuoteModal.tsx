'use client';

/**
 * M8 · Marcar una cotización como perdida: el cliente no la aceptó. El motivo
 * (precio, compró en otro lado, sin existencia, no respondió, otro) sirve para
 * medir cuántas cotizaciones se cierran y por qué se pierden; «Otro» pide una
 * nota. Sale de las abiertas y se puede reabrir desde su ficha.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ThumbsDown } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import type { ActionResult } from '@/lib/actionResult';
import { markQuoteLostAction } from '@/lib/quotes/actions';
import { LOST_REASON_LABEL, LOST_REASONS, type LostReason } from '@/lib/quotes/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'lost-quote-form';

type LostAction = (input: {
  id: string;
  reason: LostReason;
  notes?: string;
}) => Promise<ActionResult>;

export function LostQuoteModal({
  quote,
  onOpenChange,
  action = markQuoteLostAction,
  title = 'Marcar como perdida',
  confirmLabel = 'Marcar como perdida',
  doneLabel = 'marcada como perdida',
  onDone,
}: {
  /** null = cerrado. */
  quote: { id: string; folio: string; customerName: string } | null;
  onOpenChange: (open: boolean) => void;
  /** La del portal (`portal_mark_quote_lost`, solo lo suyo); por omisión la de la oficina. */
  action?: LostAction;
  title?: string;
  confirmLabel?: string;
  /** «COT-000123 {doneLabel}» en el aviso. */
  doneLabel?: string;
  onDone?: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  return (
    <NajaModal
      open={quote !== null}
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open);
      }}
      dismissable={!pending}
      size="md"
      headerAlign="center"
      footerMuted
      icon={ThumbsDown}
      title={title}
      description={
        quote
          ? `${quote.folio} · ${quote.customerName}. Deja de esperar respuesta y se puede reabrir desde su ficha.`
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
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : confirmLabel}
          </Button>
        </>
      }
    >
      {quote && (
        <LostForm
          key={quote.id}
          quoteId={quote.id}
          folio={quote.folio}
          action={action}
          doneLabel={doneLabel}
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

function LostForm({
  quoteId,
  folio,
  action,
  doneLabel,
  onPending,
  onDone,
}: {
  quoteId: string;
  folio: string;
  action: LostAction;
  doneLabel: string;
  onPending: (pending: boolean) => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const [reason, setReason] = React.useState<LostReason | ''>('');
  const [notes, setNotes] = React.useState('');
  const [errors, setErrors] = React.useState<{ reason?: string; notes?: string }>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!reason) next.reason = 'Elige por qué se perdió';
    if (reason === 'otro' && !notes.trim()) next.notes = 'Cuenta qué pasó';
    setErrors(next);
    if (Object.keys(next).length > 0 || !reason) return;

    onPending(true);
    setAlert({ status: 'success' });
    const res = await action({
      id: quoteId,
      reason,
      notes: notes.trim() || undefined,
    });
    onPending(false);
    if (!res.ok) {
      setErrors({ notes: res.fieldErrors?.notes });
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`${folio} ${doneLabel}`);
    onDone();
    router.refresh();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="¿Por qué no se concretó?">
        <Field label="Motivo" required error={errors.reason}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Motivo">
            {LOST_REASONS.map((r) => {
              const active = reason === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setReason(r);
                    setErrors({});
                  }}
                  className={cn(
                    'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none',
                    active ? CHIP_ACTIVE : CHIP_IDLE,
                  )}
                >
                  {LOST_REASON_LABEL[r]}
                </button>
              );
            })}
          </div>
        </Field>
        <Field
          label="Nota"
          required={reason === 'otro'}
          hint={reason === 'otro' ? undefined : 'Opcional'}
          error={errors.notes}
        >
          <Textarea
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setErrors((x) => ({ ...x, notes: undefined }));
            }}
            maxLength={300}
            placeholder="Ej. Consiguió la caja $20 más barata"
            aria-label="Nota"
            aria-invalid={Boolean(errors.notes)}
            className="bg-bg-base min-h-20"
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
