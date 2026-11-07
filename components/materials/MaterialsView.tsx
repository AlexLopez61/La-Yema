'use client';

/**
 * Inventario › Materiales · M1 lista plana como contenido de una tab
 * (`ModuleTabs` ya pone el `PageContainer`), con el `TableToolbar` compartido:
 * título, primaria «Nuevo material» (con `productos.editar`), buscador con F y
 * Activos · Inactivos · Todos en la URL (`?q&vista`). Cada material dice qué
 * presentaciones lo llevan y su costo por unidad a la derecha; la fila abre el
 * drawer M6 `MaterialFormSheet` en edición. Sin permiso son de solo lectura.
 *
 * Los materiales (0031) son lo que lleva una presentación además de su
 * contenido —botella, tapa, etiqueta, cartón— y su costo se suma al de ella.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Package, Plus, SearchX } from 'lucide-react';

import { MaterialFormSheet } from '@/components/materials/MaterialFormSheet';
import { EmptyState } from '@/components/patterns/EmptyState';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  ActiveFilter,
  matchesActiveVista,
  parseActiveVista,
} from '@/components/shared/ActiveFilter';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { searchable } from '@/lib/customers/phone';
import { formatUnitCost } from '@/lib/i18n/formatters';
import type { MaterialRow } from '@/lib/materials/model';
import type { ProductRow } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.7fr)_96px_120px]';

/** «Miel de abeja · Botella 1 kg y 2 más» */
export function usedByLine(m: MaterialRow): string {
  const [first] = m.usedBy;
  if (!first) return 'Ninguna presentación lo lleva';
  const head = `${first.productName} · ${first.presentationName}`;
  return m.usedBy.length === 1 ? head : `${head} y ${m.usedBy.length - 1} más`;
}

export function MaterialsView({
  materials,
  products,
}: {
  materials: MaterialRow[];
  /** Para decir cuánto queda costando cada presentación al cambiar un costo. */
  products: ProductRow[];
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const canEdit = permissions.has('productos.editar');
  const canDeactivate = permissions.has('productos.desactivar');
  const [q, setQ] = useShallowSearchParam('q');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const vista = parseActiveVista(vistaParam);
  const query = q ?? '';

  const [sheet, setSheet] = React.useState<{ open: boolean; material: MaterialRow | null }>({
    open: false,
    material: null,
  });

  const needle = searchable(query.trim());
  const base = materials.filter(
    (m) =>
      !needle ||
      searchable(
        `${m.name} ${m.usedBy.map((u) => `${u.productName} ${u.presentationName}`).join(' ')}`,
      ).includes(needle),
  );
  const counts = {
    activos: base.filter((m) => m.isActive).length,
    inactivos: base.filter((m) => !m.isActive).length,
    todos: base.length,
  };
  const filtered = base.filter((m) => matchesActiveVista(vista, m.isActive));
  const hasFilters = Boolean(needle || vista !== 'activos');
  const activeTotal = materials.filter((m) => m.isActive).length;

  function clearFilters() {
    setQ(null, { replace: true, clear: ['vista'] });
  }

  const newButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} onClick={() => setSheet({ open: true, material: null })}>
      <Plus className="size-3.5" strokeWidth={1.5} />
      Nuevo material
    </Button>
  );

  return (
    <div
      className={cn(
        DETAIL_CARD_CLASS,
        'animate-in fade-in-0 slide-in-from-bottom-1 flex flex-col overflow-hidden duration-300 ease-out motion-reduce:animate-none',
      )}
    >
      <TableToolbar
        title="Materiales"
        action={canEdit ? newButton('default') : undefined}
        search={{
          value: query,
          onChange: (v) => setQ(v, { replace: true }),
          placeholder: 'Buscar material o presentación…',
          ariaLabel: 'Buscar materiales',
        }}
        views={
          <ActiveFilter
            vista={vista}
            counts={counts}
            onChange={(v) => setVistaParam(v === 'activos' ? null : v)}
          />
        }
        hint="Botellas, tapas, etiquetas o cartones: lo que lleva una presentación además del producto. Su costo se suma al de cada presentación que lo lleva."
      />
      <span role="status" className="sr-only">
        {filtered.length} {filtered.length === 1 ? 'material' : 'materiales'}
      </span>

      <div className={cn(TABLE_HEAD_CLASS, GRID)}>
        <span className="h-5 leading-5">Material</span>
        <span className="hidden h-5 leading-5 md:block">Lo llevan</span>
        <span className="hidden h-5 leading-5 md:block">Estado</span>
        <span className="h-5 text-right leading-5">Costo</span>
      </div>

      {materials.length === 0 ? (
        <EmptyState
          className="min-h-[320px]"
          icon={<Package size={24} strokeWidth={1.5} />}
          title="Sin materiales"
          description="Da de alta botellas, tapas, etiquetas o cartones con lo que te cuestan; luego ponlos en cada presentación desde su ficha."
          action={canEdit ? newButton('outline') : undefined}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          className="min-h-[320px]"
          icon={<SearchX size={24} strokeWidth={1.5} />}
          title={needle ? 'Sin materiales con esa búsqueda' : 'Sin materiales en esta vista'}
          description={
            needle
              ? 'Prueba con otro nombre o presentación.'
              : 'Cambia la vista para ver los demás materiales.'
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
        filtered.map((m, i) => {
          const cells = (
            <>
              <span className="flex h-10 min-w-0 items-center gap-3">
                <IconCircle icon={Package} tone="neutral" />
                <span className="min-w-0">
                  <span
                    className={cn(
                      'block truncate text-sm font-semibold',
                      m.isActive ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {m.name}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    <span className="hidden md:inline">
                      por {m.unit}
                      {m.notes ? ` · ${m.notes}` : ''}
                    </span>
                    <span className="md:hidden">
                      {usedByLine(m)}
                      {m.isActive ? '' : ' · inactivo'}
                    </span>
                  </span>
                </span>
              </span>
              <span
                className={cn(
                  'hidden min-w-0 truncate text-sm md:block',
                  m.usedBy.length > 0 ? 'text-soft-foreground' : 'text-muted-foreground',
                )}
              >
                {usedByLine(m)}
              </span>
              <span className="hidden md:block">
                <ActiveStatusDot active={m.isActive} />
              </span>
              <span className="text-right text-sm tabular-nums">
                <span className="text-foreground font-semibold">{formatUnitCost(m.cost)}</span>
                <span className="text-muted-foreground block text-xs">por {m.unit}</span>
              </span>
            </>
          );
          const rowClass = cn('w-full', tableRowClass(false, i % 2 === 1), 'border-b-0', GRID);
          return canEdit ? (
            <button
              key={m.id}
              type="button"
              onClick={() => setSheet({ open: true, material: m })}
              className={rowClass}
            >
              {cells}
            </button>
          ) : (
            <div key={m.id} className={cn(rowClass, 'cursor-default')}>
              {cells}
            </div>
          );
        })
      )}

      <TableFooter>
        <span>
          {filtered.length} {filtered.length === 1 ? 'material' : 'materiales'}
        </span>
        <span>
          {activeTotal} {activeTotal === 1 ? 'activo' : 'activos'}
        </span>
      </TableFooter>

      {canEdit && (
        <MaterialFormSheet
          open={sheet.open}
          material={sheet.material}
          products={products}
          canDeactivate={canDeactivate}
          onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  );
}
