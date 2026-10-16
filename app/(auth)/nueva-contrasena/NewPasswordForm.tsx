'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';

import { PasswordField } from '@/components/shared/PasswordField';
import { Field } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { updatePasswordAction, type NewPasswordState } from '@/lib/auth/actions';

import { AuthCard, AuthNotice } from '../_components/AuthCard';

const initialState: NewPasswordState = { status: 'idle' };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-11 w-full" disabled={pending}>
      {pending ? 'Guardando…' : 'Guardar y entrar'}
    </Button>
  );
}

export function NewPasswordForm({ email }: { email: string }) {
  const [state, formAction] = useActionState(updatePasswordAction, initialState);

  return (
    <AuthCard
      titleId="new-password-title"
      title="Crea tu contraseña"
      description={
        email ? (
          <>
            Vas a entrar como <span className="text-text-primary font-semibold">{email}</span>.
          </>
        ) : (
          'Elige una contraseña nueva para entrar.'
        )
      }
    >
      <form action={formAction} className="mt-6 space-y-4" noValidate>
        <Field label="Contraseña nueva" htmlFor="new-password">
          <PasswordField
            id="new-password"
            name="password"
            autoComplete="new-password"
            autoFocus
            required
            className="bg-bg-surface h-11"
          />
        </Field>
        <Field label="Repítela" htmlFor="new-password-confirm">
          <PasswordField
            id="new-password-confirm"
            name="confirm"
            autoComplete="new-password"
            required
            placeholder="La misma de arriba"
            className="bg-bg-surface h-11"
          />
        </Field>

        {state.status === 'error' && <AuthNotice>{state.message}</AuthNotice>}

        <SubmitButton />
      </form>
    </AuthCard>
  );
}
