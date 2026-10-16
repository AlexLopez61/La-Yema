'use client';

/**
 * Tablero de entregas (M5 del módulo, pensado para escritorio y usable en el
 * celular). Responde «¿cómo van las entregas hoy?»:
 *   · KPIs del día (los de estado filtran la lista y el mapa).
 *   · Una tarjeta por camioneta: conductor, etapa, avance y cobro.
 *   · Mapa con las paradas (número y color de su estado).
 *   · El panel de la camioneta elegida (`?camioneta=`): conductor del día,
 *     orden de las paradas, hoja de carga y la liquidación al volver.
 * Se refresca solo cada 30 s mientras la pestaña está a la vista.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDownUp,
  Banknote,
  CircleCheck,
  CircleX,
  Clock,
  HandCoins,
  Navigation,
  PackageCheck,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';

import { LoadSheetCard } from '@/components/deliveries/LoadSheetCard';
import {
  DayNav,
  DeliveryMapLazy,
  RouteStagePill,
  VehicleAvatar,
} from '@/components/deliveries/parts';
import { SettleRouteModal } from '@/components/deliveries/RouteModals';
import type { StopPermissions } from '@/components/deliveries/StopSheet';
import { StopList } from '@/components/deliveries/StopList';
import { useStopFlows } from '@/components/deliveries/useStopFlows';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DETAIL_CARD_CLASS, KpiTile, Meter } from '@/components/shared/DetailCard';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { assignRouteDriverAction, setRouteOrderAction } from '@/lib/deliveries/actions';
import {
  boardKpis,
  collectedTotal,
  dayLabel,
  nearestOrder,
  nextStop,
  pendingToCollect,
  routeProgress,
  routeStage,
  stopsToLoad,
  vehicleDescription,
  workStops,
  type DeliveryBoard,
  type DeliveryRoute,
  type DeliveryStop,
  type DriverOption,
} from '@/lib/deliveries/model';
import { formatCurrency, formatDateTime } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

type StatusFilter = 'pendientes' | 'entregadas' | 'no_entregadas';

const FILTERS: Record<StatusFilter, (s: DeliveryStop) => boolean> = {
  pendientes: (s) => !s.toReschedule && (s.status === 'por_entregar' || s.status === 'en_camino'),
  entregadas: (s) => s.status === 'entregada',
  no_entregadas: (s) => s.status === 'no_entregada',
};

const REFRESH_MS = 30_000;

export function DeliveryBoardView({
  board,
  drivers,
  permissions,
}: {
  board: DeliveryBoard;
  drivers: DriverOption[];
  permissions: StopPermissions;
}) {
  const router = useRouter();
  const flows = useStopFlows({ board, permissions });
  const [vehicleParam, setVehicleParam] = useShallowSearchParam('camioneta');
  const [filterParam, setFilterParam] = useShallowSearchParam('estado');
  const [navigating, setNavigating] = React.useState(false);

  const filter = (
    filterParam && filterParam in FILTERS ? filterParam : null
  ) as StatusFilter | null;
  const selected = board.routes.find((r) => r.vehicle.id === vehicleParam) ?? null;
  const kpis = boardKpis(board.routes);
  const withStops = board.routes.filter((r) => r.stops.length > 0 || r.vehicle.isActive);

  // El tablero se mantiene al día mientras está a la vista.
  React.useEffect(() => {
    if (board.date !== board.today) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [board.date, board.today, router]);

  const toggleFilter = (f: StatusFilter) => setFilterParam(filter === f ? null : f);
  const visibleRoutes = selected ? [selected] : board.routes;
  const mapStops = visibleRoutes.flatMap((r) =>
    r.stops.flatMap((s, i) =>
      s.point && (!filter || FILTERS[filter](s))
        ? [
            {
              id: s.saleId,
              point: s.point,
              label: String(i + 1),
              status: s.status,
              title: `${s.customer.name} · ${r.vehicle.name}`,
            },
          ]
        : [],
    ),
  );
  const locatedTotal = visibleRoutes.reduce((n, r) => n + r.stops.filter((s) => s.point).length, 0);
  const stopTotal = visibleRoutes.reduce((n, r) => n + r.stops.length, 0);

  if (board.routes.length === 0) {
    return (
      <div className="space-y-4">
        <DayNav date={board.date} today={board.today} onNavigate={setNavigating} />
        <div className={cn(DETAIL_CARD_CLASS, navigating && 'opacity-60')}>
          <EmptyState
            className="min-h-[360px]"
            icon={<PackageCheck size={24} strokeWidth={1.5} />}
            title="Sin camionetas"
            description="Da de alta las camionetas en la tab Vehículos para repartir las ventas a domicilio."
          />
        </div>
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', navigating && 'opacity-60')}>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <DayNav date={board.date} today={board.today} onNavigate={setNavigating} />
        {board.date === board.today && (
          <span className="text-text-tertiary inline-flex items-center gap-1.5 text-xs">
            <Clock className="size-3.5" strokeWidth={1.5} />
            Se actualiza sola cada 30 segundos
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 print:hidden">
        <KpiTile
          label="Entregadas"
          icon={CircleCheck}
          value={`${kpis.delivered} de ${kpis.total}`}
          detail={
            kpis.total
              ? `${Math.round((kpis.delivered / kpis.total) * 100)}% del día`
              : 'Sin entregas'
          }
          onClick={() => toggleFilter('entregadas')}
          active={filter === 'entregadas'}
        />
        <KpiTile
          label="Por entregar"
          icon={PackageCheck}
          value={kpis.pending + kpis.inTransit}
          detail={
            [
              kpis.inTransit > 0 && `${kpis.inTransit} en camino`,
              kpis.late > 0 && `${kpis.late} atrasadas`,
            ]
              .filter(Boolean)
              .join(' · ') || `${kpis.vehiclesOut} camionetas en ruta`
          }
          onClick={() => toggleFilter('pendientes')}
          active={filter === 'pendientes'}
        />
        <KpiTile
          label="No entregadas"
          icon={CircleX}
          value={kpis.failed + kpis.toReschedule}
          valueClassName={kpis.failed + kpis.toReschedule > 0 ? 'text-danger-text' : undefined}
          detail={
            kpis.toReschedule > 0 ? `${kpis.toReschedule} de días anteriores` : 'Por reprogramar'
          }
          onClick={() => toggleFilter('no_entregadas')}
          active={filter === 'no_entregadas'}
        />
        <KpiTile
          label="Cobrado en ruta"
          icon={Banknote}
          value={formatCurrency(kpis.collected)}
          detail={`${formatCurrency(kpis.collectedCash)} en efectivo`}
        />
        <KpiTile
          label="Por cobrar al entregar"
          icon={HandCoins}
          value={formatCurrency(kpis.toCollect)}
          valueClassName={kpis.toCollect > 0 ? 'text-warning-text' : undefined}
          detail="Pagos pendientes en las paradas"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div className="space-y-3 print:hidden">
          {withStops.map((route) => (
            <RouteCard
              key={route.vehicle.id}
              route={route}
              selected={route === selected}
              onClick={() => setVehicleParam(route === selected ? null : route.vehicle.id)}
            />
          ))}
        </div>
        <div
          className={cn(
            DETAIL_CARD_CLASS,
            'relative h-[360px] overflow-hidden lg:sticky lg:top-4 lg:h-[560px] print:hidden',
          )}
        >
          <DeliveryMapLazy
            className="size-full"
            stops={mapStops}
            selectedId={flows.selectedId}
            onSelect={flows.openStop}
            route={Boolean(selected)}
            fitKey={`${selected?.vehicle.id ?? 'todas'}:${filter ?? ''}:${mapStops.length}`}
          />
          {locatedTotal < stopTotal && (
            <p className="bg-bg-surface text-text-secondary absolute bottom-3 left-3 z-[500] rounded-lg px-3 py-1.5 text-xs shadow-lg">
              {stopTotal - locatedTotal} sin ubicación en el mapa
            </p>
          )}
        </div>
      </div>

      {selected ? (
        <RoutePanel
          key={selected.vehicle.id}
          board={board}
          route={selected}
          drivers={drivers}
          permissions={permissions}
          filter={filter}
          selectedStopId={flows.selectedId}
          onOpenStop={flows.openStop}
        />
      ) : (
        <AllStops
          routes={board.routes}
          filter={filter}
          selectedStopId={flows.selectedId}
          onOpenStop={flows.openStop}
        />
      )}

      {flows.element}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tarjeta de camioneta
// ---------------------------------------------------------------------------

function RouteCard({
  route,
  selected,
  onClick,
}: {
  route: DeliveryRoute;
  selected: boolean;
  onClick: () => void;
}) {
  const stage = routeStage(route);
  const progress = routeProgress(route.stops);
  const next = nextStop(workStops(route.stops));
  const collected = collectedTotal(route.collected);
  const toCollect = pendingToCollect(route.stops);
  const activity =
    stage === 'terminada' || stage === 'liquidada'
      ? route.route?.finishedAt
        ? `Regresó ${formatDateTime(route.route.finishedAt)}`
        : 'Ruta terminada'
      : next
        ? next.status === 'en_camino'
          ? `En camino a ${next.customer.name}`
          : `Sigue ${next.customer.name}`
        : progress.total > 0
          ? 'Todo resuelto'
          : 'Sin entregas';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        DETAIL_CARD_CLASS,
        'block w-full cursor-pointer space-y-3 p-4 text-left transition-colors duration-150 outline-none focus-visible:shadow-focus',
        selected ? 'ring-ring/50 ring-1' : 'hover:bg-row-hover',
      )}
    >
      <span className="flex items-start gap-3">
        <VehicleAvatar vehicle={route.vehicle} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-text-primary truncate text-sm font-semibold">
              {route.vehicle.name}
            </span>
            <RouteStagePill stage={stage} />
          </span>
          <span className="text-text-tertiary block truncate text-xs">
            {vehicleDescription(route.vehicle) || 'Sin datos del vehículo'}
          </span>
          <span
            className={cn(
              'mt-0.5 inline-flex items-center gap-1 text-xs',
              route.driver ? 'text-text-secondary' : 'text-warning-text',
            )}
          >
            <UserRound className="size-3.5" strokeWidth={1.5} />
            {route.driver?.name ?? 'Sin conductor'}
          </span>
        </span>
      </span>
      <Meter
        label={activity}
        value={`${progress.delivered}/${progress.total}`}
        pct={progress.total ? (progress.delivered / progress.total) * 100 : 0}
        tone="success"
        sub={
          [
            progress.failed > 0 && `${progress.failed} no entregadas`,
            collected > 0 && `cobrado ${formatCurrency(collected)}`,
            toCollect > 0 && `por cobrar ${formatCurrency(toCollect)}`,
          ]
            .filter(Boolean)
            .join(' · ') || undefined
        }
      />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Panel de la camioneta elegida
// ---------------------------------------------------------------------------

function RoutePanel({
  board,
  route,
  drivers,
  permissions,
  filter,
  selectedStopId,
  onOpenStop,
}: {
  board: DeliveryBoard;
  route: DeliveryRoute;
  drivers: DriverOption[];
  permissions: StopPermissions;
  filter: StatusFilter | null;
  selectedStopId: string | null;
  onOpenStop: (saleId: string) => void;
}) {
  const router = useRouter();
  const [view, setView] = React.useState<'paradas' | 'carga'>('paradas');
  const [order, setOrder] = React.useState<string[] | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [settleOpen, setSettleOpen] = React.useState(false);

  const stage = routeStage(route);
  const key = { date: board.date, vehicleId: route.vehicle.id };
  const byId = new Map(route.stops.map((s) => [s.saleId, s]));
  const ordered = order ? order.map((id) => byId.get(id)!).filter(Boolean) : route.stops;
  const shown = filter ? ordered.filter(FILTERS[filter]) : ordered;
  const pending = route.stops.filter(
    (s) => s.status === 'por_entregar' || s.status === 'en_camino',
  );
  const canReorder = permissions.canDispatch && pending.length > 1 && stage !== 'liquidada';
  const toLoad = stopsToLoad(route.stops);

  async function assignDriver(value: string) {
    const res = await assignRouteDriverAction({
      ...key,
      driverId: value === 'none' ? null : value,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(value === 'none' ? 'Ruta sin conductor' : 'Conductor asignado para este día');
    router.refresh();
  }

  function move(index: number, delta: -1 | 1) {
    const ids = [...(order ?? route.stops.map((s) => s.saleId))];
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setOrder(ids);
  }

  function byDistance() {
    const done = route.stops.filter((s) => s.status === 'entregada' || s.status === 'no_entregada');
    setOrder([...done.map((s) => s.saleId), ...nearestOrder(pending, null)]);
  }

  async function saveOrder() {
    if (!order) return;
    setSaving(true);
    const res = await setRouteOrderAction({ ...key, saleIds: order });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Orden de la ruta guardado');
    setOrder(null);
    router.refresh();
  }

  const driverOptions =
    route.driver && !drivers.some((d) => d.id === route.driver!.id)
      ? [{ id: route.driver.id, name: route.driver.name, role: '' }, ...drivers]
      : drivers;

  return (
    <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden')} aria-label={route.vehicle.name}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5 print:hidden">
        <div className="flex min-w-0 items-start gap-3">
          <VehicleAvatar vehicle={route.vehicle} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-text-primary text-base font-semibold">{route.vehicle.name}</h2>
              <RouteStagePill stage={stage} />
            </div>
            <p className="text-text-tertiary text-xs">
              {[vehicleDescription(route.vehicle), dayLabel(board.date, board.today)]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="text-text-tertiary text-xs tabular-nums">
              {[
                route.route?.startedAt && `Salió ${formatDateTime(route.route.startedAt)}`,
                route.route?.finishedAt && `regresó ${formatDateTime(route.route.finishedAt)}`,
                route.route?.settledAt &&
                  `liquidada por ${route.route.settledBy ?? '—'}: entregó ${formatCurrency(route.route.cashCounted ?? 0)}${
                    route.route.cashDifference
                      ? route.route.cashDifference < 0
                        ? `, faltaron ${formatCurrency(-route.route.cashDifference)}`
                        : `, sobraron ${formatCurrency(route.route.cashDifference)}`
                      : ', cuadró'
                  }`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {permissions.canDispatch ? (
            <Select value={route.driver?.id ?? 'none'} onValueChange={(v) => void assignDriver(v)}>
              <SelectTrigger size="sm" className="w-52" aria-label="Conductor de este día">
                <UserRound className="text-text-tertiary size-3.5" strokeWidth={1.5} />
                <SelectValue placeholder="Conductor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin conductor</SelectItem>
                {driverOptions.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="text-text-secondary inline-flex items-center gap-1 text-sm">
              <UserRound className="size-3.5" strokeWidth={1.5} />
              {route.driver?.name ?? 'Sin conductor'}
            </span>
          )}
          {stage === 'terminada' && permissions.canDispatch && !order && (
            <Button onClick={() => setSettleOpen(true)}>
              <HandCoins className="size-4" strokeWidth={1.5} />
              Liquidar ruta
            </Button>
          )}
        </div>
      </div>

      <div className="border-border-subtle flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-5 print:hidden">
        <SegmentedControl
          aria-label="Ver"
          className="w-max"
          options={[
            { value: 'paradas', label: `Paradas · ${route.stops.length}` },
            { value: 'carga', label: 'Hoja de carga' },
          ]}
          value={view}
          onChange={(v) => {
            setView(v);
            setOrder(null);
          }}
        />
        {view === 'paradas' && canReorder && (
          <div className="flex flex-wrap gap-2">
            {order ? (
              <>
                <Button variant="outline" size="sm" onClick={byDistance}>
                  <Navigation className="size-3.5" strokeWidth={1.5} />
                  Por cercanía
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setOrder(null)}>
                  Cancelar
                </Button>
                <Button size="sm" disabled={saving} onClick={() => void saveOrder()}>
                  {saving ? 'Guardando…' : 'Guardar orden'}
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOrder(route.stops.map((s) => s.saleId))}
              >
                <ArrowDownUp className="size-3.5" strokeWidth={1.5} />
                Cambiar orden
              </Button>
            )}
          </div>
        )}
      </div>

      {view === 'carga' ? (
        <LoadSheetCard
          bare
          stops={toLoad}
          title={`Hoja de carga · ${route.vehicle.name}`}
          subtitle={`${dayLabel(board.date, board.today)} · ${toLoad.length} ${toLoad.length === 1 ? 'entrega' : 'entregas'} por hacer${route.driver ? ` · ${route.driver.name}` : ''}`}
        />
      ) : shown.length === 0 ? (
        <EmptyState
          className="border-border-subtle min-h-[220px] border-t"
          icon={<PackageCheck size={24} strokeWidth={1.5} />}
          title={filter ? 'Nada con ese filtro' : 'Sin paradas'}
          description={
            filter
              ? 'Quita el filtro de los indicadores para ver todas las paradas.'
              : 'Las ventas a domicilio de esta camioneta aparecen aquí.'
          }
        />
      ) : (
        <div className="border-border-subtle border-t">
          <StopList
            stops={shown}
            selectedId={selectedStopId}
            onSelect={onOpenStop}
            reorder={Boolean(order) && !filter}
            onMove={move}
            numberOf={(s) => ordered.indexOf(s) + 1}
          />
        </div>
      )}

      <SettleRouteModal
        route={settleOpen ? route : null}
        date={board.date}
        onOpenChange={setSettleOpen}
        onDone={() => router.refresh()}
      />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Todas las paradas (sin camioneta elegida)
// ---------------------------------------------------------------------------

function AllStops({
  routes,
  filter,
  selectedStopId,
  onOpenStop,
}: {
  routes: DeliveryRoute[];
  filter: StatusFilter | null;
  selectedStopId: string | null;
  onOpenStop: (saleId: string) => void;
}) {
  const groups = routes
    .map((r) => ({ route: r, stops: filter ? r.stops.filter(FILTERS[filter]) : r.stops }))
    .filter((g) => g.stops.length > 0);

  return (
    <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden print:hidden')}>
      <div className="p-4 pb-3 sm:px-5">
        <h2 className="text-text-primary text-sm font-semibold">Todas las paradas</h2>
        <p className="text-text-tertiary text-xs">
          Elige una camioneta arriba para ordenar su ruta, cambiar el conductor o liquidarla.
        </p>
      </div>
      {groups.length === 0 ? (
        <EmptyState
          className="border-border-subtle min-h-[220px] border-t"
          icon={<PackageCheck size={24} strokeWidth={1.5} />}
          title={filter ? 'Nada con ese filtro' : 'Nada por entregar'}
          description={
            filter
              ? 'Quita el filtro de los indicadores para ver todas las paradas.'
              : 'Las ventas a domicilio de este día aparecen aquí para cargarlas y repartirlas.'
          }
        />
      ) : (
        groups.map(({ route, stops }) => (
          <div key={route.vehicle.id} className="border-border-subtle border-t">
            <p className="bg-bg-base text-text-secondary px-4 py-2 text-xs font-semibold sm:px-5">
              {route.vehicle.name}
              {route.driver && ` · ${route.driver.name}`} · {stops.length}{' '}
              {stops.length === 1 ? 'parada' : 'paradas'}
            </p>
            <StopList
              stops={stops}
              selectedId={selectedStopId}
              onSelect={onOpenStop}
              numberOf={(s) => route.stops.indexOf(s) + 1}
            />
          </div>
        ))
      )}
    </section>
  );
}
