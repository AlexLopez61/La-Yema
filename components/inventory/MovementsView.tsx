'use client';

/**
 * Movimientos (tab de Inventario) · M1 lista plana sobre
 * `inventory_movements`. El encabezado de la tabla es el `TableToolbar`
 * compartido: periodo, y tipo, almacén y producto en el popover de filtros
 * (todos server-driven, en la URL). Regla del libro: solo las salidas
 * van en rojo. Solo lectura: un movimiento no se edita, se corrige con otro.
 */

import * as React from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  EggOff,
  History,
  Receipt,
  SearchX,
  ShoppingCart,
  SlidersHorizontal,
  Undo2,
  type LucideIcon,
} from 'lucide-react';

import { InventoryActions } from '@/components/inventory/InventoryActions';
import type { StockOperationContext } from '@/components/inventory/StockOperationSheet';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DateRangePicker, type DateRangeValue } from '@/components/shared/DateRangePicker';
import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter } from '@/components/shared/DetailPanel';
import { FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import {
  MOVEMENT_KIND_LABEL,
  MOVEMENT_KINDS,
  MOVEMENTS_LIMIT,
  type MovementKind,
  type MovementRow,
  type WarehouseRow,
} from '@/lib/inventory/model';
import { unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_132px_112px] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_132px_112px]';

const KIND_ICON: Record<
  MovementKind,
  { icon: LucideIcon; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info' }
> = {
  compra: { icon: ShoppingCart, tone: 'success' },
  venta: { icon: Receipt, tone: 'neutral' },
  ajuste: { icon: SlidersHorizontal, tone: 'neutral' },
  merma: { icon: EggOff, tone: 'danger' },
  traslado_salida: { icon: ArrowUpRight, tone: 'info' },
  traslado_entrada: { icon: ArrowDownLeft, tone: 'info' },
  cancelacion: { icon: Undo2, tone: 'warning' },
};

type FilterKey = 'tipo' | 'almacen' | 'producto';

function describe(m: MovementRow): string {
  const parts: string[] = [];
  if (m.kind === 'traslado_salida') {
    parts.push(m.counterpartWarehouse ? `Traslado a ${m.counterpartWarehouse}` : 'Traslado');
  } else if (m.kind === 'traslado_entrada') {
    parts.push(m.counterpartWarehouse ? `Traslado desde ${m.counterpartWarehouse}` : 'Traslado');
  } else {
    parts.push(MOVEMENT_KIND_LABEL[m.kind]);
  }
  if (m.reason) parts.push(m.reason);
  if (m.expenseAmount !== null) parts.push(`egreso de ${formatCurrency(m.expenseAmount)}`);
  if (m.notes) parts.push(m.notes);
  return parts.join(' · ');
}

export function MovementsView({
  movements,
  warehouses,
  products,
  filters,
  context,
}: {
  movements: MovementRow[];
  /** Todos los almacenes (también inactivos: tienen historial). */
  warehouses: WarehouseRow[];
  products: { id: string; name: string }[];
  filters: {
    range: DateRangeValue;
    isDefaultRange: boolean;
    kind?: MovementKind;
    warehouseId?: string;
    productId?: string;
  };
  context: StockOperationContext;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function navigate(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const qs = params.toString();
    router.replace((qs ? `${pathname}?${qs}` : pathname) as Route);
  }

  function setFilter(key: FilterKey, value: string | undefined) {
    navigate((params) => {
      if (value) params.set(key, value);
      else params.delete(key);
    });
  }

  function setRange(next: DateRangeValue) {
    navigate((params) => {
      params.delete('desde');
      params.delete('hasta');
      params.delete('preset');
      if (next.preset && next.preset !== 'custom') {
        params.set('preset', next.preset);
      } else {
        params.set('desde', next.from);
        params.set('hasta', next.to);
      }
    });
  }

  function clearFilters() {
    navigate((params) => {
      for (const key of ['tipo', 'almacen', 'producto', 'desde', 'hasta', 'preset']) {
        params.delete(key);
      }
    });
  }

  const hasFilters = Boolean(
    filters.kind || filters.warehouseId || filters.productId || !filters.isDefaultRange,
  );
  const kindOptions: FilterOption[] = MOVEMENT_KINDS.map((k) => ({
    value: k,
    label: MOVEMENT_KIND_LABEL[k],
  }));
  const warehouseOptions: FilterOption[] = warehouses.map((w) => ({
    value: w.id,
    label: w.name,
  }));
  const productOptions: FilterOption[] = products.map((p) => ({ value: p.id, label: p.name }));
  const applied = [
    {
      key: 'tipo',
      label: 'Tipo',
      text: kindOptions.find((o) => o.value === filters.kind)?.label,
      clear: () => setFilter('tipo', undefined),
    },
    {
      key: 'almacen',
      label: 'Almacén',
      text: warehouseOptions.find((o) => o.value === filters.warehouseId)?.label,
      clear: () => setFilter('almacen', undefined),
    },
    {
      key: 'producto',
      label: 'Producto',
      text: productOptions.find((o) => o.value === filters.productId)?.label,
      clear: () => setFilter('producto', undefined),
    },
  ];

  return (
    <div className="space-y-6">
      <div className={cn(DETAIL_CARD_CLASS, 'flex flex-col overflow-hidden')}>
        <TableToolbar
          title="Movimientos"
          action={<InventoryActions context={context} />}
          controls={
            <DateRangePicker
              value={filters.range}
              onChange={setRange}
              align="start"
              className="h-9"
            />
          }
          filtersTitle="Filtros de movimientos"
          filters={
            <>
              <FilterSelect
                label="Tipo"
                allLabel="Todos"
                options={kindOptions}
                value={filters.kind}
                onChange={(v) => setFilter('tipo', v)}
              />
              <FilterSelect
                label="Almacén"
                allLabel="Todos"
                options={warehouseOptions}
                value={filters.warehouseId}
                onChange={(v) => setFilter('almacen', v)}
              />
              <FilterSelect
                label="Producto"
                allLabel="Todos"
                options={productOptions}
                value={filters.productId}
                onChange={(v) => setFilter('producto', v)}
              />
            </>
          }
          applied={applied}
        />

        <div className={cn(TABLE_HEAD_CLASS, GRID)}>
          <span className="h-5 leading-5">Movimiento</span>
          <span className="hidden h-5 leading-5 md:block">Almacén</span>
          <span className="hidden h-5 leading-5 xl:block">Usuario</span>
          <span className="hidden h-5 text-right leading-5 md:block">Fecha</span>
          <span className="h-5 text-right leading-5">Cantidad</span>
        </div>

        {movements.length === 0 ? (
          <EmptyState
            className="min-h-[320px]"
            icon={
              hasFilters ? (
                <SearchX size={24} strokeWidth={1.5} />
              ) : (
                <History size={24} strokeWidth={1.5} />
              )
            }
            title={hasFilters ? 'Sin movimientos con esos filtros' : 'Sin movimientos recientes'}
            description={
              hasFilters
                ? 'Prueba con otro periodo o limpia los filtros.'
                : 'Aquí aparecen ajustes, traslados, mermas, compras y ventas de los últimos 30 días.'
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
          movements.map((m, i) => {
            const { icon, tone } = KIND_ICON[m.kind];
            const abs = Math.abs(m.qtyBase);
            return (
              <div
                key={m.id}
                className={cn(
                  'border-border-subtle grid min-h-16 items-center gap-x-4 border-b px-4 last:border-0',
                  i % 2 === 1 && 'bg-bg-base',
                  GRID,
                )}
              >
                <span className="flex min-w-0 items-center gap-3 py-2">
                  <IconCircle icon={icon} tone={tone} />
                  <span className="min-w-0">
                    <span className="text-text-primary block truncate text-sm font-semibold">
                      {m.product.name}
                    </span>
                    <span className="text-text-tertiary block truncate text-xs">
                      {describe(m)}
                      <span className="md:hidden">
                        {' '}
                        · {m.warehouse.name} · {formatDateTime(m.createdAt)}
                      </span>
                    </span>
                  </span>
                </span>
                <span className="text-text-secondary hidden truncate text-sm md:block">
                  {m.warehouse.name}
                </span>
                <span className="hidden min-w-0 items-center gap-2 xl:flex">
                  {m.user ? (
                    <>
                      <UserAvatar user={m.user} size={24} />
                      <span className="text-text-secondary truncate text-sm">
                        {m.user.fullName}
                      </span>
                    </>
                  ) : (
                    <span className="text-text-tertiary text-sm">Sistema</span>
                  )}
                </span>
                <span className="text-text-secondary hidden text-right text-sm tabular-nums md:block">
                  {formatDateTime(m.createdAt)}
                </span>
                <span className="text-right">
                  <span
                    className={cn(
                      'block text-sm font-semibold tabular-nums',
                      m.qtyBase < 0 ? 'text-danger-text' : 'text-text-primary',
                    )}
                  >
                    {m.qtyBase < 0 ? '−' : '+'}
                    {formatNumber(abs)}
                  </span>
                  <span className="text-text-tertiary block text-xs">
                    {unitLabel(m.product.baseUnit, abs)}
                  </span>
                </span>
              </div>
            );
          })
        )}

        <TableFooter>
          <span>
            {movements.length} {movements.length === 1 ? 'movimiento' : 'movimientos'}
            {movements.length >= MOVEMENTS_LIMIT &&
              ` · se muestran los ${MOVEMENTS_LIMIT} más recientes del periodo`}
          </span>
        </TableFooter>
      </div>
    </div>
  );
}
