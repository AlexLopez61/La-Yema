'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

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
