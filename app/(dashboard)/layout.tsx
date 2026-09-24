import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { PermissionsProvider } from '@/components/providers/PermissionsProvider';
import { AppSidebar } from '@/components/shell/AppSidebar';
import { ModuleTransition } from '@/components/shell/ModuleTransition';
import { SiteHeader } from '@/components/shell/SiteHeader';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { logoutAction } from '@/lib/auth/actions';
import { getCurrentProfile, getSession } from '@/lib/auth/session';

/**
 * Shell del dashboard: sidebar inset + vista con marco + header mínimo.
 * Valida la sesión: sin usuario → /login; con usuario pero sin perfil activo
 * (desactivado) → /logout, que cierra la sesión y explica el motivo.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, profile, cookieStore] = await Promise.all([
    getSession(),
    getCurrentProfile(),
    cookies(),
  ]);

  // Si el servidor no reconoce la sesión (usuario borrado, token caducado sin
  // refresco) o el perfil está desactivado, se cierra la sesión vía /logout:
  // ir directo a /login entraría en bucle con el middleware, que verifica el
  // JWT localmente y lo seguiría dando por bueno.
  if (!session) redirect('/logout?reason=expired');
  if (!profile) redirect('/logout?reason=inactive');

  const defaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';
  const user = { name: profile.fullName, email: profile.email, roleLabel: profile.roleName };

  return (
    <PermissionsProvider permissions={profile.permissions}>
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
          brand={{ name: 'LA YEMA' }}
          permissions={profile.permissions}
          user={user}
          onLogout={logoutAction}
          variant="inset"
        />
        <SidebarInset className="overflow-hidden">
          {/* El encabezado es una cápsula de vidrio sticky: el contenido pasa por detrás.
              [scrollbar-gutter:stable] reserva el carril del scrollbar para que el
              ancho útil no cambie entre páginas con y sin scroll. */}
          <div
            data-view-scroller
            className="scrollbar-soft relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
          >
            <SiteHeader appName="Inicio" />
            {/* pt-12 deja libre la altura de la cápsula. */}
            <div className="pt-12">
              <ModuleTransition>{children}</ModuleTransition>
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </PermissionsProvider>
  );
}
