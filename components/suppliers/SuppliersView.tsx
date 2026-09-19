'use client';

/**
 * Proveedores · toolbar M1 (buscador con F, Activos · Inactivos · Todos,
 * primaria «Nuevo proveedor» con `proveedores.crear`) + M2 lista + ficha en
 * panel (`?ver=`).
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, SearchX, Truck } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  ActiveFilter,
  matchesActiveVista,
  parseActiveVista,
} from '@/components/shared/ActiveFilter';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { SupplierDetailPanel } from '@/components/suppliers/SupplierDetailPanel';
import { SupplierFormSheet } from '@/components/suppliers/SupplierFormSheet';
import { SupplierProductsModal } from '@/components/suppliers/SupplierProductsModal';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import type { ProductOption } from '@/lib/products/queries';
import type { SupplierPurchaseData } from '@/lib/purchases/model';
import { setSupplierActiveAction } from '@/lib/suppliers/actions';
import type { SupplierRow } from '@/lib/suppliers/queries';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_112px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';

export function SuppliersView({
  suppliers,
  products,
  purchaseData,
}: {
  suppliers: SupplierRow[];
  products: ProductOption[];
  /** Compras e historial de precios de todos los proveedores (vacío sin `compras.ver`). */
  purchaseData: SupplierPurchaseData;
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const canCreate = permissions.has('proveedores.crear');
  const canEdit = permissions.has('proveedores.editar');
  const canDeactivate = permissions.has('proveedores.desactivar');
  const canSeePurchases = permissions.has('compras.ver');
  const canRegisterPurchase = permissions.has('compras.registrar');

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const vista = parseActiveVista(vistaParam);
  const query = q ?? '';

  const [sheet, setSheet] = React.useState<{ open: boolean; supplier: SupplierRow | null }>({
    open: false,
    supplier: null,
  });
  const [productsTarget, setProductsTarget] = React.useState<SupplierRow | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<SupplierRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef);

  const needle = query.trim().toLowerCase();
  const base = suppliers.filter((s) => {
    if (!needle) return true;
    const hay =
      `${s.name} ${s.company ?? ''} ${s.phone ?? ''} ${s.folio} ${s.products.map((p) => p.name).join(' ')}`.toLowerCase();
    return hay.includes(needle);
  });
  const counts = {
    activos: base.filter((s) => s.isActive).length,
    inactivos: base.filter((s) => !s.isActive).length,
    todos: base.length,
  };
  const filtered = base.filter((s) => matchesActiveVista(vista, s.isActive));

  const selected = ver ? suppliers.find((s) => s.id === ver) : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || vista !== 'activos');

  function clearFilters() {
    setQ(null, { replace: true, clear: ['vista'] });
  }

  async function setActive(supplier: SupplierRow, active: boolean) {
    setBusyId(supplier.id);
    const res = await setSupplierActiveAction(supplier.id, active);
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(active ? `${supplier.name} reactivado` : `${supplier.name} desactivado`);
    router.refresh();
    return true;
  }

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondary = open ? 'hidden' : 'hidden lg:block';

  return (
    <PageContainer>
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
            placeholder="Buscar por nombre, empresa, producto o folio…"
            aria-label="Buscar proveedores"
            className="bg-bg-surface h-8 pr-9 pl-8"
          />
          <Kbd className="absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
        </div>
        <ActiveFilter
          vista={vista}
          counts={counts}
          onChange={(v) => setVistaParam(v === 'activos' ? null : v)}
        />
        {canCreate && (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => setSheet({ open: true, supplier: null })}
          >
            <Plus className="size-3.5" strokeWidth={1.5} />
            Nuevo proveedor
          </Button>
        )}
      </div>

      <HybridSplit
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Proveedor</span>
              <span className={cn('h-5 leading-5', secondary)}>Productos que surte</span>
              <span className="h-5 leading-5">Estado</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <Truck size={24} strokeWidth={1.5} />
                  )
                }
                title={
                  hasFilters ? 'Sin proveedores con esos filtros' : 'Todavía no hay proveedores'
                }
                description={
                  hasFilters
                    ? 'Prueba con otra búsqueda o limpia los filtros.'
                    : 'Registra a quién le compras el huevo para llevar sus precios.'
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
                      onClick={() => setSheet({ open: true, supplier: null })}
                    >
                      <Plus className="size-3.5" strokeWidth={1.5} />
                      Nuevo proveedor
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map((s, i) => {
                const isSelected = s.id === selected?.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setVer(s.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                  >
                    {isSelected && <SelectedStripe />}
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <Avatar name={s.company ?? s.name} size={32} square tone="neutral" />
                      <span className="min-w-0">
                        <span className="text-text-primary block truncate text-sm font-medium">
                          {s.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="font-mono">{s.folio}</span>
                          {s.company && ` · ${s.company}`}
                          {s.phone && ` · ${s.phone}`}
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondary)}>
                      {s.products.length === 0 ? (
                        <span className="text-text-tertiary">Sin productos</span>
                      ) : (
                        s.products.map((p) => p.name).join(', ')
                      )}
                    </span>
                    <span>
                      <ActiveStatusDot active={s.isActive} />
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'proveedor' : 'proveedores'}
              </span>
              <span>{counts.activos} activos</span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <SupplierDetailPanel
              supplier={selected}
              purchases={purchaseData.purchases.filter((p) => p.supplierId === selected.id)}
              prices={purchaseData.prices.filter((p) => p.supplierId === selected.id)}
              canSeePurchases={canSeePurchases}
              canRegisterPurchase={canRegisterPurchase}
              canEdit={canEdit}
              canDeactivate={canDeactivate}
              busy={busyId === selected.id}
              onClose={() => setVer(null)}
              onEdit={() => setSheet({ open: true, supplier: selected })}
              onEditProducts={() => setProductsTarget(selected)}
              onDeactivate={() => setDeactivateTarget(selected)}
              onReactivate={() => void setActive(selected, true)}
            />
          ) : null
        }
      />

      <SupplierFormSheet
        open={sheet.open}
        supplier={sheet.supplier}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        onSaved={(id) => {
          router.refresh();
          setVer(id);
        }}
      />

      <SupplierProductsModal
        supplier={productsTarget}
        products={products}
        onOpenChange={(o) => {
          if (!o) setProductsTarget(null);
        }}
        onSaved={() => router.refresh()}
      />

      <ConfirmActionModal
        open={deactivateTarget !== null}
        icon={Truck}
        title={
          deactivateTarget ? `¿Desactivar a ${deactivateTarget.name}?` : '¿Desactivar proveedor?'
        }
        description="Dejará de aparecer al registrar compras. Su historial se conserva y puedes reactivarlo cuando quieras."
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
    </PageContainer>
  );
}
