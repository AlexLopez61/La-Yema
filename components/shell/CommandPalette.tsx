'use client';

/**
 * Búsqueda global ⌘K del shell: botón del header + paleta sobre
 * `CommandDialog`. Busca clientes (nombre, folio o teléfono) y ventas (folio)
 * con `globalSearchAction`; la RLS decide qué llega. Los resultados vienen del
 * servidor, así que el `Command` interno apaga el filtro local de cmdk. Quien
 * lo monta (`SiteHeader`) decide por permisos si se renderiza: sin permiso no
 * hay botón ni atajo.
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Receipt, Search, Users } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { formatCurrency } from '@/lib/i18n/formatters';
import { globalSearchAction } from '@/lib/reports/actions';
import { EMPTY_SEARCH, type SearchResults } from '@/lib/reports/model';
import { cn } from '@/lib/utils';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

/** Modales y drawers del kit: con uno abierto, el atajo no abre la paleta. */
const OPEN_OVERLAY_SELECTOR = [
  '[data-slot="dialog-content"]',
  '[data-slot="alert-dialog-content"]',
  '[data-slot="sheet-content"]',
  '[data-slot="drawer-content"]',
].join(', ');

/** Respuesta de la última búsqueda resuelta (`query` = texto que la originó). */
type SearchOutcome = { query: string; results: SearchResults; error: string | null };

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [outcome, setOutcome] = React.useState<SearchOutcome | null>(null);
  const requestRef = React.useRef(0);

  const text = query.trim();
  const tooShort = text.length < MIN_CHARS;

  const close = React.useCallback(() => {
    setOpen(false);
    setQuery('');
    setOutcome(null);
  }, []);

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

  // Búsqueda con debounce; el contador descarta las respuestas viejas (y las
  // que lleguen después de borrar el texto o cerrar la paleta).
  React.useEffect(() => {
    const request = ++requestRef.current;
    if (text.length < MIN_CHARS) return;

    const timer = window.setTimeout(async () => {
      const res = await globalSearchAction(text);
      if (request !== requestRef.current) return;
      setOutcome(
        res.ok
          ? { query: text, results: res.data, error: null }
          : { query: text, results: EMPTY_SEARCH, error: res.error },
      );
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  function go(href: string) {
    close();
    router.push(href as Route);
  }

  const loading = !tooShort && outcome?.query !== text;
  // Mientras llega la respuesta nueva se conservan (atenuados) los resultados
  // anteriores para que la lista no parpadee con cada tecla.
  const results = !tooShort && outcome ? outcome.results : EMPTY_SEARCH;
  const hasResults = results.customers.length > 0 || results.sales.length > 0;

  let message: string;
  if (tooShort) message = 'Busca un cliente por nombre o teléfono, o una venta por folio';
  else if (loading) message = 'Buscando…';
  else if (outcome?.error) message = outcome.error;
  else message = `Sin resultados para "${text}"`;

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
            value={query}
            onValueChange={setQuery}
            placeholder="Buscar clientes o ventas…"
          />
          <CommandList
            aria-busy={loading}
            className={cn('transition-opacity duration-150', loading && hasResults && 'opacity-60')}
          >
            <CommandEmpty className="text-muted-foreground px-6 py-6 text-center text-sm">
              {message}
            </CommandEmpty>

            {results.customers.length > 0 && (
              <CommandGroup heading="Clientes">
                {results.customers.map((customer) => (
                  <CommandItem
                    key={customer.id}
                    value={`cliente-${customer.id}`}
                    onSelect={() => go(`/clientes?ver=${customer.id}`)}
                  >
                    <Users strokeWidth={1.5} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{customer.name}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        <span className="font-mono">{customer.folio}</span>
                        {customer.phone && ` · ${customer.phone}`}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {results.sales.length > 0 && (
              <CommandGroup heading="Ventas">
                {results.sales.map((sale) => (
                  <CommandItem
                    key={sale.id}
                    value={`venta-${sale.id}`}
                    onSelect={() => go(`/pedidos?ver=${sale.id}`)}
                  >
                    <Receipt strokeWidth={1.5} />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-mono">{sale.folio}</span>
                      <span className="text-muted-foreground"> · {sale.customer}</span>
                    </span>
                    {sale.status === 'cancelada' && (
                      <span className="text-text-tertiary shrink-0 text-xs">Cancelada</span>
                    )}
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatCurrency(sale.total)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
