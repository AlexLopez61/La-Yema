'use client';

/**
 * Cancelar una venta: regresa el inventario al almacén, la saca de cuentas por
 * cobrar y, si estaba cobrada, regresa el dinero con la regla híbrida (espejo
 * de `return_sale_money`): si ningún pago entró a un corte cerrado se ANULA
 * el cobro; si alguno ya lo hizo, se registra una DEVOLUCIÓN y hay que decir
 * cómo se regresa. El producto que llega dañado sale como merma en el mismo
 * paso. Va sobre `ConfirmActionModal` (NajaModal, tono peligro) y no sobre
 * `ConfirmDeleteModal` porque exige capturar el motivo, y M9 no tiene cuerpo
 * para un campo.
 */

import * as React from 'react';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';

import { useInventoryEnabled } from '@/components/providers/PermissionsProvider';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { CHIP_ACTIVE, CHIP_CLASS, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/StepCard';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { MONEY_METHOD_LABEL, MONEY_METHODS, type MoneyMethod } from '@/lib/finance/money';
import { formatCurrency } from '@/lib/i18n/formatters';
import { cancelSaleAction } from '@/lib/sales/actions';
import type { RefundMode } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

export type CancelSaleTarget = {
  id: string;
  folio: string;
  customerName: string;
  total: number;
  paidAmount: number;
  refundMode: RefundMode;
};

export function CancelSaleModal({
  target,
  onOpenChange,
  onCancelled,
}: {
  /** null = cerrado. */
  target: CancelSaleTarget | null;
  onOpenChange: (open: boolean) => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = React.useState('');
  const [method, setMethod] = React.useState<MoneyMethod | ''>('');
  const [damaged, setDamaged] = React.useState(false);
  // Con el control de inventario apagado (0039) nada regresa a la bodega ni sale como merma.
  const inventoryEnabled = useInventoryEnabled();
  const [errors, setErrors] = React.useState<{ reason?: string; method?: string }>({});
  const [busy, setBusy] = React.useState(false);
  const switchId = React.useId();

  // Cada venta abre con el formulario en blanco.
  const [lastId, setLastId] = React.useState<string | null>(null);
  if ((target?.id ?? null) !== lastId) {
    setLastId(target?.id ?? null);
    setReason('');
    setMethod('');
    setDamaged(false);
    setErrors({});
  }

  const refunds = target !== null && target.paidAmount > 0;
  const needsMethod = refunds && target.refundMode === 'devolucion';

  async function confirm() {
    if (!target) return;
    const next: typeof errors = {};
    if (reason.trim().length < 3) next.reason = 'Explica por qué se cancela';
    if (needsMethod && !method) next.method = 'Elige cómo se regresa el dinero';
    if (next.reason || next.method) {
      setErrors(next);
      return;
    }
    setBusy(true);
    const res = await cancelSaleAction({
      saleId: target.id,
      reason,
      refundMethod: needsMethod ? method : null,
      damaged,
    });
    setBusy(false);
    if (!res.ok) {
      setErrors({
        reason: res.fieldErrors?.reason,
        method: res.fieldErrors?.refundMethod ?? (res.fieldErrors ? undefined : res.error),
      });
      if (!res.fieldErrors) toast.error(res.error);
      return;
    }
    const money =
      res.data.mode === 'devolucion'
        ? ` · devolución de ${formatCurrency(res.data.refunded)} en ${MONEY_METHOD_LABEL[res.data.method ?? 'efectivo'].toLowerCase()}`
        : res.data.mode === 'anulacion'
          ? ` · cobro de ${formatCurrency(res.data.refunded)} anulado`
          : '';
    const stock = damaged
      ? ` · merma por ${formatCurrency(res.data.shrinkage)}`
      : ' · el inventario regresó al almacén';
    toast.success(`Venta ${target.folio} cancelada${money}${stock}`);
    onCancelled();
    onOpenChange(false);
  }

  return (
    <ConfirmActionModal
      open={target !== null}
      icon={Ban}
      tone="danger"
      size="md"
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
        target && (
          <div className="space-y-4">
            {refunds && (
              <p className="border-border-subtle bg-bg-surface text-text-secondary rounded-lg border px-3.5 py-2.5 text-sm">
                {target.refundMode === 'anulacion' ? (
                  <>
                    Se cobraron{' '}
                    <span className="text-text-primary font-semibold tabular-nums">
                      {formatCurrency(target.paidAmount)}
                    </span>{' '}
                    que todavía no entran a un corte de caja: el cobro se anula y deja de contar en
                    caja y reportes.
                  </>
                ) : (
                  <>
                    Se cobraron{' '}
                    <span className="text-text-primary font-semibold tabular-nums">
                      {formatCurrency(target.paidAmount)}
                    </span>{' '}
                    que ya están en un corte cerrado: se registra hoy una devolución al cliente por
                    ese monto (egreso «Devolución a cliente»).
                  </>
                )}
              </p>
            )}

            {needsMethod && (
              <Field label="¿Cómo se regresa el dinero?" required error={errors.method}>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label="Forma de devolución"
                  aria-invalid={Boolean(errors.method)}
                >
                  {MONEY_METHODS.map((m) => {
                    const active = method === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setMethod(m);
                          setErrors((e) => ({ ...e, method: undefined }));
                        }}
                        className={cn(CHIP_CLASS, active ? CHIP_ACTIVE : CHIP_IDLE)}
                      >
                        {MONEY_METHOD_LABEL[m]}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}

            {inventoryEnabled && (
              <div className="border-border-subtle flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5">
                <div className="min-w-0">
                  <Label htmlFor={switchId} className="text-text-primary text-sm">
                    El producto regresa en buen estado
                  </Label>
                  <p className="text-text-tertiary text-xs">
                    {damaged
                      ? 'Llegó dañado: sale como merma con su egreso por costo en el mismo paso.'
                      : 'Vuelve a la existencia del almacén que entregó.'}
                  </p>
                </div>
                <Switch
                  id={switchId}
                  checked={!damaged}
                  onCheckedChange={(checked) => setDamaged(!checked)}
                />
              </div>
            )}

            <Field label="Motivo" required error={errors.reason}>
              <Textarea
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setErrors((x) => ({ ...x, reason: undefined }));
                }}
                placeholder="Ej. El cliente canceló el pedido"
                className="bg-bg-base min-h-20"
                aria-invalid={Boolean(errors.reason)}
                autoFocus
              />
            </Field>
          </div>
        )
      }
    />
  );
}
