'use client';

/**
 * M8 · Restablecer contraseña: `NajaModal` sm con `StepCard` y
 * `PasswordField` (mostrar/ocultar + Generar). Quien administra define la
 * contraseña nueva y la entrega; no hay correo de recuperación.
 */

import * as React from 'react';
import { KeyRound } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { PasswordField } from '@/components/shared/PasswordField';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import type { UserRow } from '@/lib/access/queries';
import { resetUserPasswordAction } from '@/lib/access/users.actions';

const FORM_ID = 'reset-password-form';

export function ResetPasswordModal({
  user,
  onOpenChange,
}: {
  /** null = cerrado. */
  user: UserRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const open = user !== null;

  return (
    <NajaModal
      open={open}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
      size="sm"
      headerAlign="center"
      footerMuted
      icon={KeyRound}
      title="Restablecer contraseña"
      description={user ? `Define una contraseña nueva para ${user.fullName}.` : undefined}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : 'Guardar contraseña'}
          </Button>
        </>
      }
    >
      {user && (
        <ResetForm
          key={user.id}
          user={user}
          onPending={setPending}
          onDone={() => onOpenChange(false)}
        />
      )}
    </NajaModal>
  );
}

function ResetForm({
  user,
  onPending,
  onDone,
}: {
  user: UserRow;
  onPending: (p: boolean) => void;
  onDone: () => void;
}) {
  const [password, setPassword] = React.useState('');
  const [touched, setTouched] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const error = password.length < 8 ? 'La contraseña debe tener al menos 8 caracteres' : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (error) return;
    onPending(true);
    const res = await resetUserPasswordAction({ id: user.id, password });
    onPending(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`Contraseña de ${user.fullName} actualizada`);
    onDone();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="Contraseña nueva" hint="Mínimo 8 caracteres. Se guarda cifrada.">
        <Field label="Contraseña" required error={touched ? error : undefined}>
          <PasswordField
            id="reset-password"
            value={password}
            onChange={setPassword}
            error={touched && Boolean(error)}
            showGenerate
            autoFocus
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
