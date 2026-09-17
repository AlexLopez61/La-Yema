'use client';

/**
 * Confirmación de desactivación (reversible, por eso no es M9 destructivo):
 * `NajaModal` sm con icono en tono danger y una sola acción de confirmar.
 */

import { UserRoundX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import type { UserRow } from '@/lib/access/queries';

export function DeactivateUserModal({
  user,
  busy,
  onOpenChange,
  onConfirm,
}: {
  user: UserRow | null;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <NajaModal
      open={user !== null}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      size="sm"
      headerAlign="center"
      footerMuted
      icon={UserRoundX}
      iconTone="danger"
      title={user ? `¿Desactivar a ${user.fullName}?` : '¿Desactivar usuario?'}
      description="No podrá iniciar sesión hasta que se reactive. Sus registros se conservan."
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
            variant="destructive"
            onClick={() => void onConfirm()}
            disabled={busy}
          >
            {busy ? 'Desactivando…' : 'Desactivar'}
          </Button>
        </>
      }
    >
      <p className="text-muted-foreground text-sm">
        Puedes reactivar la cuenta en cualquier momento desde su ficha.
      </p>
    </NajaModal>
  );
}
