'use client';

/**
 * Confirmación de una acción reversible (desactivar, reactivar, reemplazar):
 * `NajaModal` sm centrado con una sola acción de confirmar. Lo irreversible
 * va en `ConfirmDeleteModal` (M9), no aquí.
 */

import type { LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';

export function ConfirmActionModal({
  open,
  title,
  description,
  detail,
  confirmLabel,
  busyLabel,
  icon,
  tone = 'danger',
  size = 'sm',
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description?: string;
  /** Texto de apoyo en el cuerpo. */
  detail?: React.ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  icon?: LucideIcon;
  tone?: 'danger' | 'brand';
  /** Ancho del modal; `md` cuando el cuerpo lleva varios campos. */
  size?: 'sm' | 'md';
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <NajaModal
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      size={size}
      headerAlign="center"
      footerMuted
      icon={icon}
      iconTone={tone}
      title={title}
      description={description}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant={tone === 'danger' ? 'destructive' : 'default'}
            onClick={() => void onConfirm()}
            disabled={busy}
          >
            {busy ? (busyLabel ?? 'Guardando…') : confirmLabel}
          </Button>
        </>
      }
    >
      {detail ? <div className="text-muted-foreground text-sm">{detail}</div> : null}
    </NajaModal>
  );
}
