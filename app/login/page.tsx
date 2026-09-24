import type { Metadata } from 'next';
import { Egg } from 'lucide-react';

import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Iniciar sesión' };

/**
 * Página enfocada (M7, sin sidebar): topbar de 48 px con la marca y la
 * tarjeta de acceso centrada. Sin registro público: las cuentas las crea un
 * usuario con permiso desde Configuración › Usuarios.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;

  return (
    <div className="bg-background flex min-h-svh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 px-6">
        <Egg className="text-text-primary size-5" strokeWidth={1.5} aria-hidden />
        <span className="text-text-primary text-sm font-medium">LA YEMA</span>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pt-6 pb-24">
        <LoginForm next={next} reason={reason} />
      </main>
    </div>
  );
}
