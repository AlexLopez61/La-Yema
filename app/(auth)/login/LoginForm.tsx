'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import Link from 'next/link';
import type { Route } from 'next';

import { PasswordField } from '@/components/shared/PasswordField';
import { Field } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loginAction, type LoginState } from '@/lib/auth/actions';

import { AuthCard, AuthNotice } from '../_components/AuthCard';

const initialState: LoginState = { status: 'idle' };

const REASON_MESSAGES: Record<string, string> = {
  inactive: 'Tu cuenta está desactivada. Pide a un administrador que la reactive.',
  expired: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  link: 'El enlace ya se usó o caducó. Pide otro correo de recuperación.',
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-11 w-full" disabled={pending}>
      {pending ? 'Entrando…' : 'Entrar'}
    </Button>
  );
}

export function LoginForm({ next, reason }: { next?: string; reason?: string }) {
  const [state, formAction] = useActionState(loginAction, initialState);
  const reasonMessage = reason ? REASON_MESSAGES[reason] : undefined;
  const message = state.status === 'error' ? state.message : reasonMessage;

  return (
    <AuthCard
      titleId="login-title"
      title="Iniciar sesión"
      description="Entra con tu correo y contraseña."
    >
      <form action={formAction} className="mt-6 space-y-4" noValidate>
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Correo" htmlFor="login-email">
          <Input
            id="login-email"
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
        <Field label="Contraseña" htmlFor="login-password">
          <PasswordField
            id="login-password"
            name="password"
            autoComplete="current-password"
            required
            placeholder="Tu contraseña"
            className="bg-bg-surface h-11"
          />
        </Field>

        {message && <AuthNotice>{message}</AuthNotice>}

        <SubmitButton />
      </form>

      <div className="mt-4 text-center">
        <Link
          href={'/recuperar' as Route}
          className="text-link focus-visible:shadow-focus rounded-sm text-sm underline underline-offset-2 outline-none hover:decoration-2"
        >
          ¿Olvidaste tu contraseña?
        </Link>
      </div>
    </AuthCard>
  );
}
