import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { PermissionsProvider } from '@/components/providers/PermissionsProvider';
import { UserPhotosProvider } from '@/components/providers/UserPhotosProvider';
import { AppSidebar } from '@/components/shell/AppSidebar';
import { KeyboardScrollReset } from '@/components/shell/KeyboardScrollReset';
import { MobileBarProvider, MobileTabBar } from '@/components/shell/MobileTabBar';
import { ModuleTransition } from '@/components/shell/ModuleTransition';
import { SiteHeader } from '@/components/shell/SiteHeader';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { loadUserPhotos } from '@/lib/access/photos';
import { logoutAction } from '@/lib/auth/actions';
import { getCurrentProfile, getSession } from '@/lib/auth/session';

/**
 * Shell del dashboard: sidebar inset + vista con marco + header mínimo.
 * Valida la sesión: sin usuario → /login; con usuario pero sin perfil activo
 * (desactivado) → /logout, que cierra la sesión y explica el motivo. Reparte
 * los permisos y las fotos de perfil del equipo a toda la app.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, profile, cookieStore, photos] = await Promise.all([
    getSession(),
    getCurrentProfile(),
    cookies(),
    loadUserPhotos(),
  ]);

  // Si el servidor no reconoce la sesión (usuario borrado, token caducado sin
  // refresco) o el perfil está desactivado, se cierra la sesión vía /logout:
  // ir directo a /login entraría en bucle con el middleware, que verifica el
  // JWT localmente y lo seguiría dando por bueno.
  if (!session) redirect('/logout?reason=expired');
  if (!profile) redirect('/logout?reason=inactive');

  const defaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';
  const user = {
    id: profile.id,
    name: profile.fullName,
    email: profile.email,
    roleLabel: profile.roleName,
    avatarUrl: photos[profile.id] ?? null,
  };

  return (
    <PermissionsProvider
      permissions={profile.permissions}
      inventoryEnabled={profile.inventoryEnabled}
    >
      <UserPhotosProvider photos={photos}>
        <SidebarProvider
          defaultOpen={defaultOpen}
          className="h-svh overflow-hidden"
          style={
            {
              '--sidebar-width': '240px',
              '--sidebar-width-icon': '64px',
            } as React.CSSProperties
          }
        >
          <AppSidebar
            brand={{ name: 'Doña Huevos' }}
            permissions={profile.permissions}
            user={user}
            onLogout={logoutAction}
            variant="inset"
          />
          <SidebarInset className="overflow-hidden">
            {/* El encabezado es una cápsula de vidrio sticky: el contenido pasa por detrás.
              [scrollbar-gutter:stable] reserva el carril del scrollbar para que el
              ancho útil no cambie entre páginas con y sin scroll. */}
            <MobileBarProvider>
              <div
                data-view-scroller
                className="scrollbar-soft relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
              >
                <SiteHeader appName="Inicio" />
                {/* En escritorio pt-12 deja libre la altura de la cápsula del encabezado;
                  en celular no hay encabezado y el hueco va abajo, el de la barra
                  inferior (64 px + 8 de aire + el área segura). */}
                <div className="pb-[calc(6rem+env(safe-area-inset-bottom))] md:pt-12 md:pb-0">
                  <ModuleTransition>{children}</ModuleTransition>
                </div>
              </div>
              {/* Fuera del scroller y de ModuleTransition: se ancla al viewport. */}
              <MobileTabBar />
            </MobileBarProvider>
            {/* El documento no se desplaza: si el teclado del teléfono deja la
              página corrida, la regresa a su lugar. */}
            <KeyboardScrollReset />
          </SidebarInset>
        </SidebarProvider>
      </UserPhotosProvider>
    </PermissionsProvider>
  );
}
