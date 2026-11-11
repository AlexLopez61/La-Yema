'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { SEARCH_PERMISSIONS } from '@/components/shell/GlobalSearch';
import { LiquidGlassRefraction } from '@/components/shell/LiquidGlassRefraction';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { findNavItem } from '@/lib/navigation';

type Crumb = { label: string; href: Route };

/**
 * Breadcrumb de ubicación derivado del pathname contra la navegación
 * (menú principal y secciones de configuración). Solo entran los segmentos
 * que son un destino del menú, así nunca muestra ids; uno que no lo es se
 * salta (`/portal` no es destino, `/portal/clientes` sí).
 */
function crumbsFromPathname(pathname: string, permissions: ReadonlySet<string>): Crumb[] {
  const segments = pathname.split('/').filter(Boolean);
  const crumbs: Crumb[] = [];
  let cumulative = '';
  for (const segment of segments) {
    cumulative += `/${segment}`;
    const match = findNavItem(cumulative, permissions);
    if (match) crumbs.push({ label: match.label, href: match.href });
  }
  return crumbs;
}

/**
 * Barra superior mínima de la vista: trigger del sidebar, breadcrumb y la
 * búsqueda global ⌘K (solo para roles que pueden ver clientes o ventas). El
 * selector de tema vive en el menú de usuario (`NavUser`).
 *
 * Solo en escritorio (pedido de Alex, 27/09/2026): en celular la pantalla es
 * el bien escaso y sus tres funciones ya están abajo, en `MobileTabBar` — el
 * menú lateral en «Más» y la búsqueda en la hoja del «+»—, así que la cápsula
 * se esconde y la vista empieza pegada arriba.
 *
 * Es una cápsula flotante `sticky` dentro del contenedor de scroll de la vista
 * y el contenido pasa por detrás; el vidrio es CSS (`.liquid-glass` en
 * globals.css) más la refracción de `LiquidGlassRefraction` en Chromium.
 * `-mb-14` = `mt-2` + `h-12`: no ocupa lugar en el flujo.
 */
export function SiteHeader({ appName = 'Inicio' }: { appName?: string }) {
  const pathname = usePathname();
  const permissions = usePermissions();
  const crumbs = crumbsFromPathname(pathname, permissions);
  const canSearch = SEARCH_PERMISSIONS.some((key) => permissions.has(key));
  const headerRef = React.useRef<HTMLElement>(null);

  return (
    <header
      ref={headerRef}
      className="liquid-glass sticky top-2 z-30 mx-2 mt-2 -mb-14 hidden h-12 shrink-0 items-center gap-2 rounded-full md:mx-4 md:flex"
    >
      <LiquidGlassRefraction targetRef={headerRef} />
      <div className="flex w-full items-center gap-1 px-3 lg:gap-2 lg:px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
        <Breadcrumb className="flex-1">
          <BreadcrumbList>
            {crumbs.length === 0 ? (
              <BreadcrumbItem>
                <BreadcrumbPage>{appName}</BreadcrumbPage>
              </BreadcrumbItem>
            ) : (
              crumbs.map((crumb, idx) => {
                const isLast = idx === crumbs.length - 1;
                return (
                  <React.Fragment key={crumb.href}>
                    <BreadcrumbItem>
                      {isLast ? (
                        <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                      ) : (
                        <BreadcrumbLink asChild>
                          <Link href={crumb.href}>{crumb.label}</Link>
                        </BreadcrumbLink>
                      )}
                    </BreadcrumbItem>
                    {!isLast && <BreadcrumbSeparator />}
                  </React.Fragment>
                );
              })
            )}
          </BreadcrumbList>
        </Breadcrumb>
        {canSearch && <CommandPalette />}
      </div>
    </header>
  );
}
