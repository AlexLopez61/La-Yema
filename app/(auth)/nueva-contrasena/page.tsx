import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { createClient } from '@/lib/supabase/server';

import { NewPasswordForm } from './NewPasswordForm';

export const metadata: Metadata = { title: 'Contraseña nueva' };

/**
 * Contraseña nueva. Se llega desde el enlace del correo, que ya dejó la sesión
 * puesta en `/auth/callback`; sin sesión el middleware manda al login antes de
 * llegar aquí, y la comprobación de abajo cubre el caso de que la cookie exista
 * pero el servidor ya no la reconozca.
 */
export default async function NewPasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?reason=link');

  return <NewPasswordForm email={user.email ?? ''} />;
}
