'use client';

/**
 * Motor de la búsqueda global, compartido por las dos puertas que tiene:
 * el botón ⌘K del encabezado en escritorio (`CommandPalette`) y la hoja del
 * «+» de la barra inferior en celular (`MobileTabBar`), donde el encabezado no
 * existe. Busca clientes y proveedores (nombre, folio o teléfono) y ventas y
 * compras (folio) con `globalSearchAction`; la RLS decide qué llega, así que un
 * rol sin compras nunca ve una compra. Los resultados vienen del servidor, así
 * que el `Command` que lo envuelve apaga el filtro local de cmdk.
 */

import * as React from 'react';
import { Receipt, ShoppingBag, Truck, Users } from 'lucide-react';

import { CommandGroup, CommandItem } from '@/components/ui/command';
import { formatCurrency } from '@/lib/i18n/formatters';
import { globalSearchAction } from '@/lib/reports/actions';
import { EMPTY_SEARCH, type SearchResults } from '@/lib/reports/model';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

/** Con cualquiera de estos permisos la búsqueda puede devolver algo (la RLS decide qué). */
export const SEARCH_PERMISSIONS = [
  'clientes.ver',
  'ventas.ver',
  'ventas.crear',
  'cobranza.ver',
  'cotizaciones.ver',
  'proveedores.ver',
  'compras.ver',
] as const;

/** Respuesta de la última búsqueda resuelta (`query` = texto que la originó). */
type SearchOutcome = { query: string; results: SearchResults; error: string | null };

export type GlobalSearch = {
  query: string;
  setQuery: (value: string) => void;
  reset: () => void;
  /** Todavía no hay texto suficiente para buscar. */
  tooShort: boolean;
  loading: boolean;
  results: SearchResults;
  hasResults: boolean;
  /** Línea para el estado vacío: ayuda, «Buscando…», el error o «Sin resultados». */
  message: string;
};

export function useGlobalSearch(): GlobalSearch {
  const [query, setQuery] = React.useState('');
  const [outcome, setOutcome] = React.useState<SearchOutcome | null>(null);
  const requestRef = React.useRef(0);

  const text = query.trim();
  const tooShort = text.length < MIN_CHARS;

  const reset = React.useCallback(() => {
    setQuery('');
    setOutcome(null);
  }, []);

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

  const loading = !tooShort && outcome?.query !== text;
  // Mientras llega la respuesta nueva se conservan (atenuados) los resultados
  // anteriores para que la lista no parpadee con cada tecla.
  const results = !tooShort && outcome ? outcome.results : EMPTY_SEARCH;
  const hasResults =
    results.customers.length > 0 ||
    results.sales.length > 0 ||
    results.suppliers.length > 0 ||
    results.purchases.length > 0;

  let message: string;
  if (tooShort) message = 'Busca por nombre o teléfono, o un documento por folio';
  else if (loading) message = 'Buscando…';
  else if (outcome?.error) message = outcome.error;
  else message = `Sin resultados para "${text}"`;

  return { query, setQuery, reset, tooShort, loading, results, hasResults, message };
}

/** Los grupos de resultados; van dentro del `CommandList` de quien los monta. */
export function GlobalSearchGroups({
  results,
  onGo,
}: {
  results: SearchResults;
  onGo: (href: string) => void;
}) {
  return (
    <>
      {results.customers.length > 0 && (
        <CommandGroup heading="Clientes">
          {results.customers.map((customer) => (
            <CommandItem
              key={customer.id}
              value={`cliente-${customer.id}`}
              onSelect={() => onGo(`/clientes?ver=${customer.id}`)}
            >
              <Users strokeWidth={1.5} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{customer.name}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  <span className="tabular-nums">{customer.folio}</span>
                  {customer.phone && ` · ${customer.phone}`}
                </span>
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}

      {results.suppliers.length > 0 && (
        <CommandGroup heading="Proveedores">
          {results.suppliers.map((supplier) => (
            <CommandItem
              key={supplier.id}
              value={`proveedor-${supplier.id}`}
              onSelect={() => onGo(`/proveedores?ver=${supplier.id}`)}
            >
              <Truck strokeWidth={1.5} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{supplier.name}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  <span className="tabular-nums">{supplier.folio}</span>
                  {supplier.phone && ` · ${supplier.phone}`}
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
              onSelect={() => onGo(`/pedidos?ver=${sale.id}`)}
            >
              <Receipt strokeWidth={1.5} />
              <span className="min-w-0 flex-1 truncate">
                <span className="tabular-nums">{sale.folio}</span>
                <span className="text-muted-foreground"> · {sale.customer}</span>
              </span>
              {sale.status === 'cancelada' && (
                <span className="text-text-tertiary shrink-0 text-xs">Cancelada</span>
              )}
              <span className="shrink-0 font-semibold tabular-nums">
                {formatCurrency(sale.total)}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}

      {results.purchases.length > 0 && (
        <CommandGroup heading="Compras">
          {results.purchases.map((purchase) => (
            <CommandItem
              key={purchase.id}
              value={`compra-${purchase.id}`}
              onSelect={() => onGo(`/compras?ver=${purchase.id}`)}
            >
              <ShoppingBag strokeWidth={1.5} />
              <span className="min-w-0 flex-1 truncate">
                <span className="tabular-nums">{purchase.folio}</span>
                <span className="text-muted-foreground"> · {purchase.supplier}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatCurrency(purchase.total)}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </>
  );
}
