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
 *
 * Es una cápsula flotante `sticky` dentro de `ViewScroller`, que le pone el
 * liquid glass (`data-glass="on"`); sin él (celular, sin WebGL, mientras
 * carga) queda sólida. `-mb-14` = `mt-2` + `h-12`: no ocupa lugar en el flujo.
 */
export function SiteHeader({ appName = 'Inicio' }: { appName?: string }) {
  const pathname = usePathname();
  const crumbs = crumbsFromPathname(pathname);
  const permissions = usePermissions();
  const canSearch = SEARCH_PERMISSIONS.some((key) => permissions.has(key));

  return (
    <header
      data-glass-header
      className="border-border bg-card sticky top-2 z-30 mx-2 mt-2 -mb-14 flex h-12 shrink-0 items-center gap-2 rounded-full border shadow-xs data-[glass=on]:border-transparent data-[glass=on]:bg-transparent data-[glass=on]:shadow-none md:mx-4"
    >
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
