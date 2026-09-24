'use client';

/**
 * Existencias (tab de Inventario) · M1 lista plana: toolbar (buscador con F,
 * Todos · Bajo inventario, «Registrar ⌄») + card nivel 3 con la tabla
 * producto × almacén, total y aviso de bajo inventario. Cantidades en unidad
 * base, con su equivalencia en presentaciones («= 18 cajas o 222 conos»). Las
 * camionetas no guardan inventario: solo salen como columna si todavía tienen
 * algo. Cada fila lleva a los movimientos de ese producto.
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Boxes, Egg, Search, SearchX } from 'lucide-react';

import { InventoryActions } from '@/components/inventory/InventoryActions';
import type { StockOperationContext } from '@/components/inventory/StockOperationSheet';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatNumber } from '@/lib/i18n/formatters';
import type { StockRow, WarehouseRow } from '@/lib/inventory/model';
import { unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';

type Vista = 'todos' | 'bajo';

const GRID = 'grid-cols-[minmax(0,1fr)_120px] lg:grid-cols-(--stock-cols)';

export function StockView({
  stock,
  warehouses: allWarehouses,
  context,
}: {
  stock: StockRow[];
  /** Almacenes activos: una columna por cada uno. */
  warehouses: WarehouseRow[];
  context: StockOperationContext;
}) {
  const router = useRouter();
  const warehouses = allWarehouses.filter(
    (w) => w.kind === 'bodega' || stock.some((s) => (s.byWarehouse[w.id] ?? 0) !== 0),
  );
  const presentationsOf = new Map(
    context.products.map((p) => [
      p.id,
      p.presentations.filter((x) => x.isActive && x.factor > 1).sort((a, b) => b.factor - a.factor),
    ]),
  );
  const [q, setQ] = useShallowSearchParam('q');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const vista: Vista = vistaParam === 'bajo' ? 'bajo' : 'todos';
  const query = q ?? '';
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef);

  const needle = query.trim().toLowerCase();
  const base = stock.filter(
    (s) => !needle || `${s.name} ${s.folio}`.toLowerCase().includes(needle),
  );
  const lowCount = base.filter((s) => s.isLow).length;
  const filtered = vista === 'bajo' ? base.filter((s) => s.isLow) : base;
  const hasFilters = Boolean(needle || vista !== 'todos');

  const vistaOptions: SegmentedOption<Vista>[] = [
    { value: 'todos', label: `Todos · ${base.length}` },
    {
      value: 'bajo',
      label: `Bajo inventario · ${lowCount}`,
      tone: 'warning',
      tintInactive: lowCount > 0,
    },
  ];

  const gridStyle = {
    '--stock-cols': `minmax(220px,2fr) repeat(${warehouses.length}, minmax(96px,1fr)) minmax(132px,1fr)`,
    '--stock-min': `${384 + warehouses.length * 112}px`,
  } as React.CSSProperties;

  function clearFilters() {
    setQ(null, { replace: true, clear: ['vista'] });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search
            aria-hidden
            className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            strokeWidth={1.5}
          />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => setQ(e.target.value, { replace: true })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur();
            }}
            placeholder="Buscar producto o folio…"
            aria-label="Buscar existencias"
            className="bg-bg-surface h-8 pr-9 pl-8"
          />
          <Kbd className="absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
        </div>
        <SegmentedControl
          variant="switch"
          className="w-auto"
          aria-label="Vista"
          options={vistaOptions}
          value={vista}
          onChange={(v) => setVistaParam(v === 'todos' ? null : v)}
        />
        <InventoryActions context={context} className="ml-auto" />
      </div>

      <div className={cn(DETAIL_CARD_CLASS, 'flex flex-col overflow-hidden')}>
        <div className="overflow-x-auto">
          <div className="lg:min-w-(--stock-min)" style={gridStyle}>
            <div className={cn(TABLE_HEAD_CLASS, GRID)}>
              <span className="h-5 leading-5">Producto</span>
              {warehouses.map((w) => (
                <span key={w.id} className="hidden h-5 truncate text-right leading-5 lg:block">
                  {w.name}
                </span>
              ))}
              <span className="h-5 text-right leading-5">Total</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <Boxes size={24} strokeWidth={1.5} />
                  )
                }
                title={
                  vista === 'bajo' && !needle
                    ? 'Nada bajo inventario'
                    : hasFilters
                      ? 'Sin existencias con esos filtros'
                      : 'Todavía no hay productos'
                }
                description={
                  vista === 'bajo' && !needle
                    ? 'Todos los productos con mínimo configurado están por encima de él.'
                    : hasFilters
                      ? 'Prueba con otra búsqueda o limpia los filtros.'
                      : 'Da de alta los productos en su pestaña y registra un ajuste de inventario inicial.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map((s, i) => {
                const breakdown = warehouses
                  .filter((w) => (s.byWarehouse[w.id] ?? 0) !== 0)
                  .map((w) => `${w.name} ${formatNumber(s.byWarehouse[w.id] ?? 0)}`)
                  .join(' · ');
                return (
                  <button
                    key={s.productId}
                    type="button"
                    onClick={() =>
                      router.push(`/inventario?tab=movimientos&producto=${s.productId}` as Route)
                    }
                    aria-label={`Ver movimientos de ${s.name}`}
                    className={cn('w-full', tableRowClass(false, i % 2 === 1), GRID)}
                  >
                    <span className="flex min-h-10 min-w-0 items-center gap-3 py-2">
                      <IconCircle icon={Egg} tone={s.isLow ? 'warning' : 'neutral'} />
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="text-text-primary truncate text-sm font-medium">
                            {s.name}
                          </span>
                          {s.isLow && <Badge tone="warning">Bajo inventario</Badge>}
                          {!s.isActive && <Badge tone="neutral">Inactivo</Badge>}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="font-mono">{s.folio}</span>
                          {s.minStock > 0 &&
                            ` · mínimo ${formatNumber(s.minStock)} ${unitLabel(s.baseUnit, s.minStock)}`}
                          {breakdown && <span className="lg:hidden"> · {breakdown}</span>}
                        </span>
                        {s.total > 0 && (presentationsOf.get(s.productId)?.length ?? 0) > 0 && (
                          <span className="text-text-secondary block truncate text-xs tabular-nums">
                            ={' '}
                            {presentationsOf
                              .get(s.productId)!
                              .map(
                                (x) =>
                                  `${formatNumber(Math.floor(s.total / x.factor))} ${unitLabel(x.name, Math.floor(s.total / x.factor)).toLowerCase()}`,
                              )
                              .join(' o ')}
                          </span>
                        )}
                      </span>
                    </span>
                    {warehouses.map((w) => {
                      const qty = s.byWarehouse[w.id] ?? 0;
                      return (
                        <span
                          key={w.id}
                          className={cn(
                            'hidden text-right text-sm tabular-nums lg:block',
                            qty === 0
                              ? 'text-text-disabled'
                              : qty < 0
                                ? 'text-danger-text'
                                : 'text-text-secondary',
                          )}
                        >
                          {qty === 0 ? '—' : formatNumber(qty)}
                        </span>
                      );
                    })}
                    <span className="text-right">
                      <span
                        className={cn(
                          'block text-sm font-medium tabular-nums',
                          s.total < 0 ? 'text-danger-text' : 'text-text-primary',
                        )}
                      >
                        {formatNumber(s.total)}
                      </span>
                      <span className="text-text-tertiary block text-xs">
                        {unitLabel(s.baseUnit, s.total)}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <TableFooter>
          <span>
            {filtered.length} {filtered.length === 1 ? 'producto' : 'productos'} ·{' '}
            {warehouses.length} {warehouses.length === 1 ? 'almacén' : 'almacenes'}
          </span>
          <span>{lowCount === 0 ? 'Sin alertas' : `${lowCount} bajo inventario`}</span>
        </TableFooter>
      </div>
    </div>
  );
}
