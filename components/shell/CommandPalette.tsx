'use client';

/**
 * Puerta de escritorio a la búsqueda global: botón ⌘K del encabezado sobre
 * `CommandDialog`. El motor y los grupos de resultados viven en
 * `components/shell/GlobalSearch`, compartidos con la hoja del «+» de la barra
 * inferior, que es la puerta en celular (ahí no hay encabezado). Quien lo monta
 * (`SiteHeader`) decide por permisos si se renderiza: sin permiso no hay botón
 * ni atajo.
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

import { GlobalSearchGroups, useGlobalSearch } from '@/components/shell/GlobalSearch';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandList,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/lib/utils';

/** Modales y drawers del kit: con uno abierto, el atajo no abre la paleta. */
const OPEN_OVERLAY_SELECTOR = [
  '[data-slot="dialog-content"]',
  '[data-slot="alert-dialog-content"]',
  '[data-slot="sheet-content"]',
  '[data-slot="drawer-content"]',
].join(', ');

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const search = useGlobalSearch();
  const { reset } = search;

  const close = React.useCallback(() => {
    setOpen(false);
    reset();
  }, [reset]);

  // Atajo global: ⌘K / Ctrl+K abre; con la paleta abierta, la cierra.
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (open) {
        close();
        return;
      }
      // Sobre un modal o drawer abierto no se navega: se perdería la captura.
      if (document.querySelector(OPEN_OVERLAY_SELECTOR)) return;
      setOpen(true);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  function go(href: string) {
    close();
    router.push(href as Route);
  }

  return (
    <>
      <Button variant="outline" size="sm" aria-label="Buscar" onClick={() => setOpen(true)}>
        <Search strokeWidth={1.5} />
        <span className="hidden font-normal sm:inline">Buscar</span>
        <Kbd className="hidden md:inline-flex">⌘K</Kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title="Búsqueda global"
        description="Busca un cliente por nombre o teléfono, o una venta por folio"
        showCloseButton={false}
        className="top-4 translate-y-0 sm:top-[15%]"
      >
        {/* `CommandDialog` no expone `shouldFilter`: el `Command` interno toma el control. */}
        <Command shouldFilter={false} label="Búsqueda global">
          <CommandInput
            value={search.query}
            onValueChange={search.setQuery}
            placeholder="Buscar clientes o ventas…"
          />
          <CommandList
            aria-busy={search.loading}
            className={cn(
              'transition-opacity duration-150',
              search.loading && search.hasResults && 'opacity-60',
            )}
          >
            <CommandEmpty className="text-muted-foreground px-6 py-6 text-center text-sm">
              {search.message}
            </CommandEmpty>
            <GlobalSearchGroups results={search.results} onGo={go} />
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
