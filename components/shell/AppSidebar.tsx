'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import { Egg, type LucideIcon } from 'lucide-react';

import { NavMain } from '@/components/shell/NavMain';
import { NavUser, type NavUserProfile } from '@/components/shell/NavUser';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { filterNavigation } from '@/lib/navigation';

type AppSidebarProps = Omit<React.ComponentProps<typeof Sidebar>, 'role'> & {
  /** Nombre e icono de la app en la cabecera del sidebar. */
  brand?: { name: string; href?: Route; icon?: LucideIcon };
  /** Permisos del usuario: filtran los items (`NavItem.permission`). */
  permissions: readonly string[];
  user: NavUserProfile;
  profileHref?: Route;
  onLogout?: () => void | Promise<void>;
};

export function AppSidebar({
  brand = { name: 'Doña Huevos', icon: Egg },
  permissions,
  user,
  profileHref,
  onLogout,
  ...props
}: AppSidebarProps) {
  const groups = React.useMemo(() => filterNavigation(new Set(permissions)), [permissions]);
  const BrandIcon = brand.icon ?? Egg;
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  // En celular el menú es un cajón modal: al cambiar de ruta se cierra solo, si
  // no se queda encima de la página recién abierta. Vive aquí y no en `NavMain`
  // porque el contenido del cajón se remonta cada vez que se abre, y ahí el
  // efecto lo cerraría de inmediato.
  React.useEffect(() => {
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="data-[slot=sidebar-menu-button]:p-1.5!">
              <Link href={brand.href ?? ('/' as Route)}>
                <BrandIcon className="size-5!" />
                <span className="text-base font-semibold">{brand.name}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="overflow-x-hidden">
        <NavMain groups={groups} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} profileHref={profileHref} onLogout={onLogout} />
      </SidebarFooter>
    </Sidebar>
  );
}
