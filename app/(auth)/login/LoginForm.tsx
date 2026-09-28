'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';

import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { Field } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loginAction, type LoginState } from '@/lib/auth/actions';
import { cn } from '@/lib/utils';

const initialState: LoginState = { status: 'idle' };

const REASON_MESSAGES: Record<string, string> = {
  inactive: 'Tu cuenta está desactivada. Pide a un administrador que la reactive.',
  expired: 'Tu sesión terminó. Vuelve a iniciar sesión.',
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? 'Entrando…' : 'Entrar'}
    </Button>
  );
}

export function LoginForm({ next, reason }: { next?: string; reason?: string }) {
  const [state, formAction] = useActionState(loginAction, initialState);
  const reasonMessage = reason ? REASON_MESSAGES[reason] : undefined;
  const message = state.status === 'error' ? state.message : reasonMessage;

  return (
    <section
      aria-labelledby="login-title"
      className={cn(
        DETAIL_CARD_CLASS,
        'animate-in fade-in-0 slide-in-from-bottom-1 w-full max-w-sm p-6 duration-300 motion-reduce:animate-none',
      )}
    >
      <h1 id="login-title" className="text-text-primary text-lg font-semibold">
        Iniciar sesión
      </h1>
      <p className="text-text-secondary mt-1 text-sm">Entra con tu correo y contraseña.</p>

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
            className="bg-bg-surface"
          />
        </Field>
        <Field label="Contraseña" htmlFor="login-password">
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="••••••••"
            className="bg-bg-surface"
          />
        </Field>

        {message && (
          <p
            role="alert"
            className="bg-destructive-soft text-destructive-soft-foreground rounded-md px-3 py-2 text-sm"
          >
            {message}
          </p>
        )}

        <SubmitButton />
      </form>
    </section>
  );
}
