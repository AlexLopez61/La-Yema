'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { logActivity } from '@/lib/activity/log';
import { passwordSchema } from '@/lib/access/schemas';
import { createClient } from '@/lib/supabase/server';

const LoginSchema = z.object({
  email: z.email('Escribe un correo válido'),
  password: z.string().min(1, 'Escribe tu contraseña'),
  next: z.string().optional(),
});

export type LoginState = { status: 'idle' } | { status: 'error'; message: string };

/** Inicio de sesión con correo y contraseña. Un usuario desactivado no entra. */
export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    next: formData.get('next') ?? undefined,
  });
  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    return { status: 'error', message: 'Correo o contraseña incorrectos.' };
  }

  const { data: active } = await supabase.rpc('is_active_user');
  if (!active) {
    await supabase.auth.signOut();
    return {
      status: 'error',
      message: 'Tu cuenta está desactivada. Pide a un administrador que la reactive.',
    };
  }

  revalidatePath('/', 'layout');

  // `next` viene de la URL: solo rutas internas absolutas.
  const next = parsed.data.next;
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  redirect(target as Route);
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/login');
}

// ---------------------------------------------------------------------------
// Recuperar contraseña (Alex 28/09/2026)
// ---------------------------------------------------------------------------

const RecoverSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Escribe un correo válido')),
});

export type RecoverState =
  { status: 'idle' } | { status: 'sent'; email: string } | { status: 'error'; message: string };

/** Origen público de esta petición, para armar el enlace del correo. */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const origin = h.get('origin');
  if (origin) return origin;
  const host = h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/**
 * Manda el correo con el enlace de recuperación. Responde SIEMPRE lo mismo
 * exista o no la cuenta: si no, cualquiera podría averiguar qué correos están
 * dados de alta. El enlace vuelve a `/auth/callback`, que canjea el código y
 * lleva a `/nueva-contrasena`.
 *
 * Ese `redirectTo` tiene que estar en la lista de Redirect URLs del proyecto
 * (Dashboard › Authentication › URL Configuration); si no, Supabase lo ignora
 * y rebota al Site URL.
 */
export async function requestPasswordResetAction(
  _prev: RecoverState,
  formData: FormData,
): Promise<RecoverState> {
  const parsed = RecoverSchema.safeParse({ email: formData.get('email') });
  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
  }

  const supabase = await createClient();
  const origin = await requestOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/nueva-contrasena`,
  });
  // Un error de envío sí se dice: normalmente es el límite de correos por hora
  // del servicio integrado de Supabase, y callarlo deja al usuario esperando.
  if (error) {
    return {
      status: 'error',
      message: 'No se pudo enviar el correo en este momento. Inténtalo en unos minutos.',
    };
  }
  return { status: 'sent', email: parsed.data.email };
}

const NewPasswordSchema = z
  .object({
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: 'Las dos contraseñas no coinciden',
    path: ['confirm'],
  });

export type NewPasswordState = { status: 'idle' } | { status: 'error'; message: string };

/**
 * Guarda la contraseña nueva. Solo funciona con la sesión que dejó el enlace
 * del correo (o con una sesión normal, si alguien entra a cambiarla); sin
 * sesión, el enlace ya caducó o se usó.
 */
export async function updatePasswordAction(
  _prev: NewPasswordState,
  formData: FormData,
): Promise<NewPasswordState> {
  const parsed = NewPasswordSchema.safeParse({
    password: formData.get('password'),
    confirm: formData.get('confirm'),
  });
  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      status: 'error',
      message: 'El enlace ya no es válido. Pide otro correo de recuperación.',
    };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { status: 'error', message: `No se pudo guardar la contraseña: ${error.message}` };
  }

  await logActivity(supabase, 'usuario.contrasena_cambiada', 'profile', user.id);
  revalidatePath('/', 'layout');
  redirect('/');
}
