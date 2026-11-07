'use client';

/**
 * Productos (tab de Inventario) · M2 lista + ficha en panel (`?ver=`) con la
 * lista densa de presentaciones. El encabezado de la tabla es el `TableToolbar`
 * compartido: buscador con F, Activos · Inactivos · Todos y la primaria «Nuevo
 * producto» con `productos.crear`.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Egg, Package, PackageX, Plus, SearchX } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { PresentationModal } from '@/components/products/PresentationModal';
import { ProductDetailPanel } from '@/components/products/ProductDetailPanel';
import { ProductFormSheet } from '@/components/products/ProductFormSheet';
import {
  ActiveFilter,
  matchesActiveVista,
  parseActiveVista,
} from '@/components/shared/ActiveFilter';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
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
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/i18n/formatters';
import type { StockRow } from '@/lib/inventory/model';
import type { MaterialRow } from '@/lib/materials/model';
import type { PendingCostChange } from '@/lib/pricing/model';
import { setProductActiveAction } from '@/lib/products/actions';
import { defaultPresentation, type PresentationRow, type ProductRow } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_150px_112px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';

export function ProductsView({
  products,
  pendingCosts = [],
  stock = [],
  materials = [],
}: {
  products: ProductRow[];
  /** Cambios de costo sin trasladar (vacío sin `precios.editar`). */
  pendingCosts?: PendingCostChange[];
  /** Existencia por producto (vacía sin `inventario.ver`): la ficha dice cuánto hay. */
  stock?: StockRow[];
  /** Catálogo de materiales (0031): el modal de presentación los ofrece. */
  materials?: MaterialRow[];
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const canCreate = permissions.has('productos.crear');
  const canEdit = permissions.has('productos.editar');
  const canDeactivate = permissions.has('productos.desactivar');
  const canAdjustPrices = permissions.has('precios.editar');
  /** `inventario.ver`: «Ver movimientos» y la existencia en la ficha. */
  const canSeeMovements = permissions.has('inventario.ver');
  const stockById = React.useMemo(() => new Map(stock.map((s) => [s.productId, s.total])), [stock]);

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const vista = parseActiveVista(vistaParam);
  const query = q ?? '';

  const [sheet, setSheet] = React.useState<{ open: boolean; product: ProductRow | null }>({
    open: false,
    product: null,
  });
  const [presentationTarget, setPresentationTarget] = React.useState<{
    product: ProductRow;
    presentation: PresentationRow | null;
  } | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<ProductRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const needle = query.trim().toLowerCase();
  const base = products.filter((p) => {
    if (!needle) return true;
    const hay =
      `${p.name} ${p.folio} ${p.presentations.map((x) => x.name).join(' ')}`.toLowerCase();
    return hay.includes(needle);
  });
  const counts = {
    activos: base.filter((p) => p.isActive).length,
    inactivos: base.filter((p) => !p.isActive).length,
    todos: base.length,
  };
  const filtered = base.filter((p) => matchesActiveVista(vista, p.isActive));

  const selected = ver ? products.find((p) => p.id === ver) : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || vista !== 'activos');

  function clearFilters() {
    setQ(null, { replace: true, clear: ['vista'] });
  }

  async function setActive(product: ProductRow, active: boolean) {
    setBusyId(product.id);
    const res = await setProductActiveAction(product.id, active);
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(active ? `${product.name} reactivado` : `${product.name} desactivado`);
    router.refresh();
    return true;
  }

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondary = open ? 'hidden' : 'hidden lg:block';

  return (
    <div className="space-y-6">
      <HybridSplit
        onClose={() => setVer(null)}
        open={open}
        panelKey={selected?.id ?? null}
        wide
        list={
          <>
            <TableToolbar
              title="Productos"
              action={
                canCreate ? (
                  <Button size="sm" onClick={() => setSheet({ open: true, product: null })}>
                    <Plus className="size-3.5" strokeWidth={1.5} />
                    Nuevo producto
                  </Button>
                ) : undefined
              }
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar producto, presentación o folio…',
                ariaLabel: 'Buscar productos',
              }}
              views={
                <ActiveFilter
                  vista={vista}
                  counts={counts}
                  onChange={(v) => setVistaParam(v === 'activos' ? null : v)}
                />
              }
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Producto</span>
              <span className={cn('h-5 leading-5', secondary)}>Presentaciones</span>
              <span className={cn('h-5 text-right leading-5', secondary)}>Precio de lista</span>
              <span className="h-5 leading-5">Estado</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <Package size={24} strokeWidth={1.5} />
                  )
                }
                title={hasFilters ? 'Sin productos con esos filtros' : 'Todavía no hay productos'}
                description={
                  hasFilters
                    ? 'Prueba con otra búsqueda o limpia los filtros.'
                    : 'Da de alta el huevo y sus presentaciones (caja, cono…) para vender y comprar.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : canCreate ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSheet({ open: true, product: null })}
                    >
                      <Plus className="size-3.5" strokeWidth={1.5} />
                      Nuevo producto
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map((p, i) => {
                const isSelected = p.id === selected?.id;
                const def = defaultPresentation(p);
                const activePresentations = p.presentations.filter((x) => x.isActive);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setVer(p.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                  >
                    {isSelected && <SelectedStripe />}
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <ImageCircle
                        src={p.imageUrl}
                        alt={`Foto de ${p.name}`}
                        icon={Egg}
                        tone={p.isActive ? 'warning' : 'neutral'}
                      />
                      <span className="min-w-0">
                        <span className="text-text-primary block truncate text-sm font-semibold">
                          {p.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="tabular-nums">{p.folio}</span> · unidad: {p.baseUnit}
                          {def && ` · ${def.name} por defecto`}
                          {canAdjustPrices && pendingCosts.some((c) => c.productId === p.id) && (
                            <span className="text-warning-text"> · cambió el costo</span>
                          )}
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondary)}>
                      {activePresentations.length === 0
                        ? '—'
                        : activePresentations.map((x) => x.name).join(', ')}
                    </span>
                    <span
                      className={cn(
                        'text-text-primary text-right text-sm font-semibold tabular-nums',
                        secondary,
                      )}
                    >
                      {def ? formatCurrency(def.generalPrice) : '—'}
                    </span>
                    <span>
                      <ActiveStatusDot active={p.isActive} />
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'producto' : 'productos'}
              </span>
              <span>{counts.activos} activos</span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <ProductDetailPanel
              product={selected}
              stockTotal={canSeeMovements ? (stockById.get(selected.id) ?? 0) : null}
              canEdit={canEdit}
              canDeactivate={canDeactivate}
              canAdjustPrices={canAdjustPrices}
              canSeeMovements={canSeeMovements}
              pendingCosts={pendingCosts.filter((c) => c.productId === selected.id)}
              busy={busyId === selected.id}
              onClose={() => setVer(null)}
              onEdit={() => setSheet({ open: true, product: selected })}
              onAddPresentation={() =>
                setPresentationTarget({ product: selected, presentation: null })
              }
              onEditPresentation={(presentation) =>
                setPresentationTarget({ product: selected, presentation })
              }
              onDeactivate={() => setDeactivateTarget(selected)}
              onReactivate={() => void setActive(selected, true)}
              onChanged={() => router.refresh()}
            />
          ) : null
        }
      />

      <ProductFormSheet
        open={sheet.open}
        product={sheet.product}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        onSaved={(id) => {
          router.refresh();
          setVer(id);
        }}
      />

      <PresentationModal
        target={presentationTarget}
        materials={materials}
        onOpenChange={(o) => {
          if (!o) setPresentationTarget(null);
        }}
        onSaved={() => router.refresh()}
      />

      <ConfirmActionModal
        open={deactivateTarget !== null}
        icon={PackageX}
        title={deactivateTarget ? `¿Desactivar ${deactivateTarget.name}?` : '¿Desactivar producto?'}
        description="Dejará de aparecer en compras, ventas y cotizaciones nuevas. Sus movimientos se conservan y puedes reactivarlo cuando quieras."
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        busy={deactivateTarget !== null && busyId === deactivateTarget.id}
        onOpenChange={(o) => {
          if (!o) setDeactivateTarget(null);
        }}
        onConfirm={async () => {
          if (!deactivateTarget) return;
          const done = await setActive(deactivateTarget, false);
          if (done) setDeactivateTarget(null);
        }}
      />
    </div>
  );
}
