'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import Link from 'next/link';
import type { Route } from 'next';

import { Field } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requestPasswordResetAction, type RecoverState } from '@/lib/auth/actions';

import { AuthCard, AuthNotice } from '../_components/AuthCard';

const initialState: RecoverState = { status: 'idle' };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-11 w-full" disabled={pending}>
      {pending ? 'Enviando…' : 'Enviar enlace'}
    </Button>
  );
}

export function RecoverForm() {
  const [state, formAction] = useActionState(requestPasswordResetAction, initialState);

  if (state.status === 'sent') {
    return (
      <AuthCard
        titleId="recover-title"
        title="Revisa tu correo"
        description={
          <>
            Si <span className="text-text-primary font-semibold">{state.email}</span> tiene una
            cuenta, le llegó un enlace para crear una contraseña nueva.
          </>
        }
        footer={
          <Link
            href={'/login' as Route}
            className="text-link focus-visible:shadow-focus rounded-sm underline underline-offset-2 outline-none hover:decoration-2"
          >
            Volver a iniciar sesión
          </Link>
        }
      >
        <div className="mt-6 space-y-3">
          <AuthNotice tone="success">El enlace sirve una sola vez y caduca en una hora.</AuthNotice>
          <p className="text-text-tertiary text-sm">
            Si no llega, revisa la carpeta de spam. Un administrador también puede ponerte una
            contraseña nueva desde Configuración › Usuarios.
          </p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      titleId="recover-title"
      title="Recuperar contraseña"
      description="Escribe tu correo y te mandamos un enlace para crear una nueva."
      footer={
        <Link
          href={'/login' as Route}
          className="text-link focus-visible:shadow-focus rounded-sm underline underline-offset-2 outline-none hover:decoration-2"
        >
          Volver a iniciar sesión
        </Link>
      }
    >
      <form action={formAction} className="mt-6 space-y-4" noValidate>
        <Field label="Correo" htmlFor="recover-email">
          <Input
            id="recover-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            required
            placeholder="tu@correo.com"
            className="bg-bg-surface h-11"
          />
        </Field>

        {state.status === 'error' && <AuthNotice>{state.message}</AuthNotice>}

        <SubmitButton />
      </form>
    </AuthCard>
  );
}
