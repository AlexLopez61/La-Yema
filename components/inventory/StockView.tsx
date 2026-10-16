'use client';

/**
 * Existencias (tab de Inventario) · M2 lista + ficha en panel (`?ver=`). El
 * encabezado de la tabla es el `TableToolbar` compartido (buscador con F,
 * Todos · Bajo inventario y «Registrar ⌄»), y debajo la tabla producto ×
 * almacén, total y aviso de bajo inventario. Cantidades en unidad base, con su
 * equivalencia en presentaciones («= 18 cajas o 222 conos»). Las camionetas no
 * guardan inventario: solo salen como columna si todavía tienen algo. Cada
 * fila abre `StockDetailPanel` (cuánto hay de cada presentación y dónde está);
 * con la ficha abierta las columnas por almacén ceden su lugar al desglose
 * bajo el nombre, que es lo que ya se muestra en celular.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Boxes, Egg, SearchX } from 'lucide-react';

import { InventoryActions } from '@/components/inventory/InventoryActions';
import { StockDetailPanel } from '@/components/inventory/StockDetailPanel';
import {
  StockOperationSheet,
  type StockOperationContext,
} from '@/components/inventory/StockOperationSheet';
import { EmptyState } from '@/components/patterns/EmptyState';
import { useCan } from '@/components/providers/PermissionsProvider';
import { ImageCircle } from '@/components/shared/DetailCard';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatNumber } from '@/lib/i18n/formatters';
import type { StockOperation, StockRow, WarehouseRow } from '@/lib/inventory/model';
import { unitLabel, type ProductRow } from '@/lib/products/model';
import { cn } from '@/lib/utils';

type Vista = 'todos' | 'bajo';

const GRID_FULL = 'grid-cols-[minmax(0,1fr)_120px] lg:grid-cols-(--stock-cols)';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_120px]';

export function StockView({
  stock,
  warehouses: allWarehouses,
  products,
  context,
}: {
  stock: StockRow[];
  /** Almacenes activos: una columna por cada uno. */
  warehouses: WarehouseRow[];
  /** Catálogo completo (incluidos los inactivos): de aquí salen las presentaciones. */
  products: ProductRow[];
  context: StockOperationContext;
}) {
  const router = useRouter();
  /** `productos.ver`: la ficha ofrece pasar a la del producto. */
  const canSeeProduct = useCan('productos.ver');
  const warehouses = allWarehouses.filter(
    (w) => w.kind === 'bodega' || stock.some((s) => (s.byWarehouse[w.id] ?? 0) !== 0),
  );
  const productsById = new Map(products.map((p) => [p.id, p]));
  const presentationsOf = new Map(
    products.map((p) => [
      p.id,
      p.presentations.filter((x) => x.isActive && x.factor > 1).sort((a, b) => b.factor - a.factor),
    ]),
  );
  const [q, setQ] = useShallowSearchParam('q');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [ver, setVer] = useShallowSearchParam('ver');
  const [, setTabParam] = useShallowSearchParam('tab');
  const vista: Vista = vistaParam === 'bajo' ? 'bajo' : 'todos';
  const query = q ?? '';

  const [sheet, setSheet] = React.useState<{
    open: boolean;
    operation: StockOperation;
    productId: string;
  }>({ open: false, operation: 'ajuste', productId: '' });

  const needle = query.trim().toLowerCase();
  const base = stock.filter(
    (s) => !needle || `${s.name} ${s.folio}`.toLowerCase().includes(needle),
  );
  const lowCount = base.filter((s) => s.isLow).length;
  const filtered = vista === 'bajo' ? base.filter((s) => s.isLow) : base;
  const hasFilters = Boolean(needle || vista !== 'todos');

  const selected = ver ? stock.find((s) => s.productId === ver) : undefined;
  const open = selected !== undefined;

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

  /**
   * Con la ficha abierta la lista se angosta: las columnas por almacén
   * obligarían a deslizar, así que se apagan y el desglose vive bajo el
   * nombre, como en celular. Completo está en la ficha.
   */
  const grid = open ? GRID_COMPACT : GRID_FULL;

  function clearFilters() {
    setQ(null, { replace: true, clear: ['vista'] });
  }

  /**
   * Pasa a la ficha del producto SIN ir al server: el tab de Productos usa el
   * mismo `?ver=` (el id del producto), así que basta mover `tab`.
   */
  function openProduct() {
    setTabParam('productos', { clear: ['q', 'vista'] });
  }

  return (
    <div className="space-y-6">
      <HybridSplit
        onClose={() => setVer(null)}
        open={open}
        panelKey={selected?.productId ?? null}
        list={
          <>
            <TableToolbar
              title="Existencias"
              action={<InventoryActions context={context} />}
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar producto o folio…',
                ariaLabel: 'Buscar existencias',
              }}
              views={
                <SegmentedControl
                  variant="glass"
                  className="w-max"
                  aria-label="Vista"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => setVistaParam(v === 'todos' ? null : v)}
                />
              }
            />

            <div className="overflow-x-auto">
              <div
                className={cn(!open && 'lg:min-w-(--stock-min)')}
                style={open ? undefined : gridStyle}
              >
                <div className={cn(TABLE_HEAD_CLASS, grid)}>
                  <span className="h-5 leading-5">Producto</span>
                  {!open &&
                    warehouses.map((w) => (
                      <span
                        key={w.id}
                        className="hidden h-5 truncate text-right leading-5 lg:block"
                      >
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
                    const isSelected = s.productId === selected?.productId;
                    const breakdown = warehouses
                      .filter((w) => (s.byWarehouse[w.id] ?? 0) !== 0)
                      .map((w) => `${w.name} ${formatNumber(s.byWarehouse[w.id] ?? 0)}`)
                      .join(' · ');
                    return (
                      <button
                        key={s.productId}
                        type="button"
                        onClick={() => setVer(s.productId)}
                        aria-current={isSelected ? 'true' : undefined}
                        aria-label={`Ver existencias de ${s.name}`}
                        className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                      >
                        {isSelected && <SelectedStripe />}
                        <span className="flex min-h-10 min-w-0 items-center gap-3 py-2">
                          <ImageCircle
                            src={s.imageUrl}
                            alt={`Foto de ${s.name}`}
                            icon={Egg}
                            tone={s.isLow ? 'warning' : 'neutral'}
                          />
                          <span className="min-w-0">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="text-text-primary truncate text-sm font-semibold">
                                {s.name}
                              </span>
                              {s.isLow && <Badge tone="warning">Bajo inventario</Badge>}
                              {!s.isActive && <Badge tone="neutral">Inactivo</Badge>}
                            </span>
                            <span className="text-text-tertiary block truncate text-xs">
                              <span className="tabular-nums">{s.folio}</span>
                              {s.minStock > 0 &&
                                ` · mínimo ${formatNumber(s.minStock)} ${unitLabel(s.baseUnit, s.minStock)}`}
                              {breakdown && (
                                <span className={cn(!open && 'lg:hidden')}> · {breakdown}</span>
                              )}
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
                        {!open &&
                          warehouses.map((w) => {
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
                              'block text-sm font-semibold tabular-nums',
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
          </>
        }
        panel={
          selected ? (
            <StockDetailPanel
              row={selected}
              product={productsById.get(selected.productId)}
              warehouses={allWarehouses}
              onClose={() => setVer(null)}
              onOperation={(operation) =>
                setSheet({ open: true, operation, productId: selected.productId })
              }
              onOpenProduct={canSeeProduct ? openProduct : null}
            />
          ) : null
        }
      />

      <StockOperationSheet
        open={sheet.open}
        operation={sheet.operation}
        initialProductId={sheet.productId}
        context={context}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        onDone={() => router.refresh()}
      />
    </div>
  );
}
