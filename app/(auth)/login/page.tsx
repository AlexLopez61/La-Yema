import type { Metadata } from 'next';

import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Iniciar sesión' };

/**
 * Acceso. Sin registro público: las cuentas las crea un usuario con permiso
 * desde Configuración › Usuarios. Quien olvidó su contraseña la recupera por
 * correo en `/recuperar`.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;
  return <LoginForm next={next} reason={reason} />;
}
