'use client';

/**
 * Entregas › Vehículos · M1 lista plana como contenido de una tab (`ModuleTabs`
 * ya pone el `PageContainer`), con la misma tabla que Ventas: título, primaria
 * «Nueva camioneta» (con `entregas.vehiculos`) y toolbar dentro de la tarjeta;
 * buscador con F y Activas · Inactivas · Todas en la URL (`?q&vista`); filas
 * sin divisoria y la cifra (por entregar) a la derecha. Cada fila abre el
 * drawer M6 `VehicleSheet` en edición; sin permiso son de solo lectura.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, SearchX, Truck, X } from 'lucide-react';

import { VehicleSheet } from '@/components/deliveries/VehicleSheet';
import { EmptyState } from '@/components/patterns/EmptyState';
import {
  matchesActiveVista,
  parseActiveVista,
  type ActiveVista,
} from '@/components/shared/ActiveFilter';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import { VehicleAvatar } from '@/components/deliveries/parts';
import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { searchable } from '@/lib/customers/phone';
import { vehicleModelLine, type DriverOption, type VehicleRow } from '@/lib/deliveries/model';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_96px] md:grid-cols-[minmax(0,1.6fr)_104px_minmax(0,1fr)_124px_96px]';

function matchesQuery(v: VehicleRow, needle: string): boolean {
  if (!needle) return true;
  return searchable(
    `${v.name} ${v.brand ?? ''} ${v.model ?? ''} ${v.plates ?? ''} ${v.driver?.name ?? ''}`,
  ).includes(needle);
}

export function VehiclesView({
  vehicles,
  drivers,
  canEdit,
}: {
  vehicles: VehicleRow[];
  drivers: DriverOption[];
  /** `entregas.vehiculos`: alta y edición. */
  canEdit: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useShallowSearchParam('q');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const vista = parseActiveVista(vistaParam);
  const query = q ?? '';
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef);

  const [sheet, setSheet] = React.useState<{ open: boolean; vehicle: VehicleRow | null }>({
    open: false,
    vehicle: null,
  });

  const needle = searchable(query.trim());
  const base = vehicles.filter((v) => matchesQuery(v, needle));
  const counts: Record<ActiveVista, number> = {
    activos: base.filter((v) => v.isActive).length,
    inactivos: base.filter((v) => !v.isActive).length,
    todos: base.length,
  };
  const filtered = base.filter((v) => matchesActiveVista(vista, v.isActive));
  const hasFilters = Boolean(needle || vista !== 'activos');
  const activeTotal = vehicles.filter((v) => v.isActive).length;

  // ActiveFilter con los conteos en femenino («camionetas»).
  const vistaOptions: SegmentedOption<ActiveVista>[] = [
    { value: 'activos', label: `Activas · ${counts.activos}` },
    { value: 'inactivos', label: `Inactivas · ${counts.inactivos}` },
    { value: 'todos', label: `Todas · ${counts.todos}` },
  ];

  function clearFilters() {
    setQ(null, { replace: true, clear: ['vista'] });
  }

  function openNew() {
    setSheet({ open: true, vehicle: null });
  }

  const newButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} onClick={openNew}>
      <Plus className="size-3.5" strokeWidth={1.5} />
      Nueva camioneta
    </Button>
  );

  return (
    <div
      className={cn(
        DETAIL_CARD_CLASS,
        'animate-in fade-in-0 slide-in-from-bottom-1 flex flex-col overflow-hidden duration-300 ease-out motion-reduce:animate-none',
      )}
    >
      <div className="border-border-subtle space-y-4 border-b p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-text-primary text-base font-semibold">Vehículos</h2>
          {canEdit && newButton('default')}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="search"
            className="relative min-w-0 basis-full sm:min-w-56 sm:flex-1 sm:basis-56"
          >
            <Search
              aria-hidden
              className="text-text-tertiary pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              strokeWidth={1.5}
            />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => setQ(e.target.value, { replace: true })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.blur();
              }}
              placeholder="Buscar por nombre, placas o conductor…"
              aria-label="Buscar camionetas"
              className="bg-bg-overlay h-9 rounded-lg border-transparent pr-10 pl-9 shadow-none"
            />
            {query ? (
              <button
                type="button"
                aria-label="Borrar búsqueda"
                className="text-text-tertiary hover:text-text-primary focus-visible:shadow-focus absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-md outline-none"
                onClick={() => setQ(null, { replace: true })}
              >
                <X aria-hidden className="size-3.5" />
              </button>
            ) : (
              <Kbd className="bg-bg-surface absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
            )}
          </div>
          <SegmentedControl
            variant="switch"
            className="w-auto"
            aria-label="Vista"
            options={vistaOptions}
            value={vista}
            onChange={(v) => setVistaParam(v === 'activos' ? null : v)}
          />
        </div>
        <span role="status" className="sr-only">
          {filtered.length} {filtered.length === 1 ? 'camioneta' : 'camionetas'}
        </span>
      </div>

      <div className={cn(TABLE_HEAD_CLASS, GRID)}>
        <span className="h-5 leading-5">Camioneta</span>
        <span className="hidden h-5 leading-5 md:block">Placas</span>
        <span className="hidden h-5 leading-5 md:block">Conductor</span>
        <span className="hidden h-5 leading-5 md:block">Estado</span>
        <span className="h-5 truncate text-right leading-5">Por entregar</span>
      </div>

      {vehicles.length === 0 ? (
        <EmptyState
          className="min-h-[320px]"
          icon={<Truck size={24} strokeWidth={1.5} />}
          title="Sin camionetas"
          description="Da de alta las camionetas que reparten para asignarles conductor y ver su ruta."
          action={canEdit ? newButton('outline') : undefined}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          className="min-h-[320px]"
          icon={<SearchX size={24} strokeWidth={1.5} />}
          title={needle ? 'Sin camionetas con esa búsqueda' : 'Sin camionetas en esta vista'}
          description={
            needle
              ? 'Prueba con otro nombre, placas o conductor.'
              : 'Cambia la vista para ver las demás camionetas.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setVistaParam('todos')}>
                Ver todas
              </Button>
            )
          }
        />
      ) : (
        filtered.map((v, i) => {
          const modelLine = [vehicleModelLine(v), v.color].filter(Boolean).join(' · ');
          const mobileLine = [
            vehicleModelLine(v),
            v.plates,
            v.driver?.name ?? 'sin conductor',
            v.isActive ? null : 'inactiva',
          ]
            .filter(Boolean)
            .join(' · ');
          const cells = (
            <>
              <span className="flex h-10 min-w-0 items-center gap-3">
                <VehicleAvatar vehicle={v} size="sm" />
                <span className="min-w-0">
                  <span
                    className={cn(
                      'block truncate text-sm font-medium',
                      v.isActive ? 'text-text-primary' : 'text-text-tertiary',
                    )}
                  >
                    {v.name}
                  </span>
                  <span className="text-text-tertiary block truncate text-xs">
                    <span className="hidden md:inline">{modelLine || 'Sin marca ni modelo'}</span>
                    <span className="md:hidden">{mobileLine}</span>
                  </span>
                </span>
              </span>
              <span className="text-text-secondary hidden truncate font-mono text-xs md:block">
                {v.plates ?? '—'}
              </span>
              <span className="hidden min-w-0 truncate text-sm md:block">
                {v.driver ? (
                  <span className="text-text-secondary">{v.driver.name}</span>
                ) : (
                  <span className="text-text-tertiary">Sin conductor</span>
                )}
              </span>
              <span className="hidden md:block">
                <ActiveStatusDot active={v.isActive} />
              </span>
              <span
                className={cn(
                  'text-right text-sm tabular-nums',
                  v.pendingDeliveries > 0 ? 'text-text-primary font-medium' : 'text-text-tertiary',
                )}
              >
                {v.pendingDeliveries}
              </span>
            </>
          );
          const rowClass = cn('w-full', tableRowClass(false, i % 2 === 1), 'border-b-0', GRID);

          return canEdit ? (
            <button
              key={v.id}
              type="button"
              onClick={() => setSheet({ open: true, vehicle: v })}
              className={rowClass}
            >
              {cells}
            </button>
          ) : (
            <div key={v.id} className={cn(rowClass, 'cursor-default')}>
              {cells}
            </div>
          );
        })
      )}

      <TableFooter>
        <span>
          {filtered.length} {filtered.length === 1 ? 'camioneta' : 'camionetas'}
        </span>
        <span>
          {activeTotal} {activeTotal === 1 ? 'activa' : 'activas'}
        </span>
      </TableFooter>

      {canEdit && (
        <VehicleSheet
          open={sheet.open}
          vehicle={sheet.vehicle}
          drivers={drivers}
          onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  );
}
