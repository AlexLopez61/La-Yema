'use client';

/**
 * Cancelar una venta sin pagos: regresa el inventario al almacén y saca la
 * venta de cuentas por cobrar. Va sobre `ConfirmActionModal` (NajaModal, tono
 * peligro) y no sobre `ConfirmDeleteModal` porque exige capturar el motivo, y
 * M9 no tiene cuerpo para un campo.
 */

import * as React from 'react';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { Field } from '@/components/shared/StepCard';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency } from '@/lib/i18n/formatters';
import { cancelSaleAction } from '@/lib/sales/actions';

export function CancelSaleModal({
  target,
  onOpenChange,
  onCancelled,
}: {
  /** null = cerrado. */
  target: { id: string; folio: string; customerName: string; total: number } | null;
  onOpenChange: (open: boolean) => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);

  // Cada venta abre con el motivo en blanco.
  const [lastId, setLastId] = React.useState<string | null>(null);
  if ((target?.id ?? null) !== lastId) {
    setLastId(target?.id ?? null);
    setReason('');
    setError(undefined);
  }

  async function confirm() {
    if (!target) return;
    if (reason.trim().length < 3) {
      setError('Explica por qué se cancela');
      return;
    }
    setBusy(true);
    const res = await cancelSaleAction({ saleId: target.id, reason });
    setBusy(false);
    if (!res.ok) {
      setError(res.fieldErrors?.reason ?? res.error);
      return;
    }
    toast.success(`Venta ${target.folio} cancelada · el inventario regresó al almacén`);
    onCancelled();
    onOpenChange(false);
  }

  return (
    <ConfirmActionModal
      open={target !== null}
      icon={Ban}
      tone="danger"
      title={target ? `¿Cancelar la venta ${target.folio}?` : '¿Cancelar la venta?'}
      description={
        target
          ? `${target.customerName} · ${formatCurrency(target.total)}. El producto regresa al almacén y la venta deja de contar. No se puede deshacer.`
          : undefined
      }
      confirmLabel="Cancelar venta"
      busyLabel="Cancelando…"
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
            placeholder="Ej. El cliente canceló el pedido"
            className="bg-bg-base min-h-20"
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </Field>
      }
    />
  );
}
