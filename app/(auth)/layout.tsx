import { Egg } from 'lucide-react';

/**
 * Shell de las pantallas de acceso (iniciar sesión, recuperar contraseña,
 * contraseña nueva): marca arriba y la tarjeta centrada. Sin sidebar ni
 * barra inferior. `min-h-svh` y no `min-h-screen` para que en celular no
 * cuente la barra del navegador y la tarjeta quede centrada de verdad.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background flex min-h-svh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 px-4 sm:px-6">
        <Egg className="text-text-primary size-5" strokeWidth={1.5} aria-hidden />
        <span className="text-text-primary text-sm font-semibold">Doña Huevos</span>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
    </div>
  );
}
