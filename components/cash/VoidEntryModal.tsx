'use client';

/**
 * Anular un ingreso o egreso manual que todavía no entra en un corte: deja de
 * sumar en la caja y en los reportes, pero queda visible como «Anulado». Va
 * sobre `ConfirmActionModal` (NajaModal, tono peligro) y no sobre
 * `ConfirmDeleteModal` porque exige capturar el motivo, y M9 no tiene cuerpo
 * para un campo. Los automáticos (venta, compra, merma) no se anulan aquí.
 */

import * as React from 'react';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { Field } from '@/components/shared/StepCard';
import { Textarea } from '@/components/ui/textarea';
import { voidCashEntryAction } from '@/lib/cash/actions';
import { CASH_ENTRY_KIND_LABEL, type CashEntryRow } from '@/lib/cash/model';
import { formatCurrency } from '@/lib/i18n/formatters';

export function VoidEntryModal({
  target,
  onOpenChange,
  onVoided,
}: {
  /** null = cerrado. */
  target: Pick<CashEntryRow, 'id' | 'kind' | 'concept' | 'amount'> | null;
  onOpenChange: (open: boolean) => void;
  onVoided: () => void;
}) {
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);

  // Cada movimiento abre con el motivo en blanco.
  const [lastId, setLastId] = React.useState<string | null>(null);
  if ((target?.id ?? null) !== lastId) {
    setLastId(target?.id ?? null);
    setReason('');
    setError(undefined);
  }

  const label = target ? CASH_ENTRY_KIND_LABEL[target.kind].singular : 'movimiento';
  const Label = label.charAt(0).toUpperCase() + label.slice(1);

  async function confirm() {
    if (!target) return;
    if (reason.trim().length < 3) {
      setError('Explica por qué se anula');
      return;
    }
    setBusy(true);
    const res = await voidCashEntryAction({ kind: target.kind, id: target.id, reason });
    setBusy(false);
    if (!res.ok) {
      setError(res.fieldErrors?.reason ?? res.error);
      return;
    }
    toast.success(`${Label} anulado · ${target.concept} · ${formatCurrency(target.amount)}`);
    onVoided();
    onOpenChange(false);
  }

  return (
    <ConfirmActionModal
      open={target !== null}
      icon={Ban}
      tone="danger"
      title={`¿Anular este ${label}?`}
      description={
        target
          ? `${target.concept} · ${formatCurrency(target.amount)}. Deja de sumar en la caja y en los reportes. No se puede deshacer.`
          : undefined
      }
      confirmLabel={`Anular ${label}`}
      busyLabel="Anulando…"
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
            placeholder="Ej. Se capturó dos veces"
            className="bg-bg-base min-h-20"
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </Field>
      }
    />
  );
}
