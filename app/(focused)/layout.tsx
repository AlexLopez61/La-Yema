import { redirect } from 'next/navigation';

import { PermissionsProvider } from '@/components/providers/PermissionsProvider';
import { getCurrentProfile, getSession } from '@/lib/auth/session';

/**
 * Route group de rutas enfocadas (M7): altas largas a pantalla completa, sin
 * sidebar ni header del dashboard. El scroll vive aquí (`data-scroll-root`)
 * con `scrollbar-gutter: stable` para que el ancho útil no cambie entre pasos;
 * cada paso hace scroll-to-top sobre este elemento.
 *
 * Valida la sesión igual que el shell del dashboard: sin sesión o sin perfil
 * activo se sale por /logout (ir directo a /login entraría en bucle con el
 * middleware). Cada página exige además su permiso.
 */
export default async function FocusedLayout({ children }: { children: React.ReactNode }) {
  const [session, profile] = await Promise.all([getSession(), getCurrentProfile()]);
  if (!session) redirect('/logout?reason=expired');
  if (!profile) redirect('/logout?reason=inactive');

  return (
    <PermissionsProvider permissions={profile.permissions}>
      <div
        data-scroll-root
        className="bg-background h-svh overflow-y-auto [scrollbar-gutter:stable]"
      >
        {children}
      </div>
    </PermissionsProvider>
  );
}
