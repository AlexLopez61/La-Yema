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
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { findNavItem } from '@/lib/navigation';

type Crumb = { label: string; href: Route };

/**
 * Breadcrumb de ubicación derivado del pathname contra la navegación
 * (menú principal y secciones de configuración). Se detiene en el primer
 * segmento no resoluble (ids dinámicos), así nunca muestra ids.
 */
function crumbsFromPathname(pathname: string): Crumb[] {
  const segments = pathname.split('/').filter(Boolean);
  const crumbs: Crumb[] = [];
  let cumulative = '';
  for (const segment of segments) {
    cumulative += `/${segment}`;
    const match = findNavItem(cumulative);
    if (!match) break;
    crumbs.push({ label: match.label, href: match.href });
  }
  return crumbs;
}

/** Con cualquiera de estos permisos la búsqueda global puede devolver algo (la RLS decide qué). */
const SEARCH_PERMISSIONS = [
  'clientes.ver',
  'ventas.ver',
  'ventas.crear',
  'cobranza.ver',
  'cotizaciones.ver',
] as const;

/**
 * Barra superior mínima de la vista: trigger del sidebar, breadcrumb y la
 * búsqueda global ⌘K (solo para roles que pueden ver clientes o ventas). El
 * selector de tema vive en el menú de usuario (`NavUser`).
 */
export function SiteHeader({ appName = 'Inicio' }: { appName?: string }) {
  const pathname = usePathname();
  const crumbs = crumbsFromPathname(pathname);
  const permissions = usePermissions();
  const canSearch = SEARCH_PERMISSIONS.some((key) => permissions.has(key));

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 bg-transparent transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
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
