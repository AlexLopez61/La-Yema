'use client';

/**
 * Tablero de entregas · mesa de trabajo M5, hermana de Ubicaciones: responde
 * «¿cómo van las entregas hoy?» y deja actuar sin salir de la pantalla.
 *   · Cuatro indicadores que filtran (`?estado=`): Avance, Por entregar,
 *     Requieren atención (atrasadas y no entregadas) y Cobro en ruta.
 *   · La lista de paradas con el encabezado de las demás listas (día,
 *     buscador con F y filtros por camioneta y zona); cada camioneta es un
 *     encabezado de grupo con su conductor, etapa, avance, dinero, hoja de
 *     carga y su menú (conductor del día, fondo de cambio, orden, liquidar).
 *   · Arriba, el aviso de las rutas de otros días que no se han liquidado
 *     (0033: el efectivo entra a la caja al hacer cuentas).
 *   · El mapa, alto y fijo junto a la lista: pines numerados con el color de su
 *     estado y la parada elegida en una tarjeta encima (`?parada=`). En
 *     celular la lista va primero y «Lista | Mapa» cambia entre las dos.
 * Se refresca solo cada 30 s mientras la pestaña está a la vista.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDownUp,
  Banknote,
  CalendarClock,
  CircleCheck,
  ClipboardList,
  HandCoins,
  Inbox,
  ListOrdered,
  MapPin,
  Maximize,
  MoreHorizontal,
  Navigation,
  PackageCheck,
  TriangleAlert,
  UserRound,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { toast } from 'sonner';

import { LoadSheetCard } from '@/components/deliveries/LoadSheetCard';
import {
  DayNav,
  DeliveryMapLazy,
  RouteStageStatus,
  VehicleAvatar,
} from '@/components/deliveries/parts';
import { BulkRescheduleModal, SettleRouteModal } from '@/components/deliveries/RouteModals';
import { RouteFloatModal } from '@/components/deliveries/RouteMoneyModals';
import { StopMapCard, type StopPermissions } from '@/components/deliveries/StopSheet';
import { StopList } from '@/components/deliveries/StopList';
import { useStopFlows } from '@/components/deliveries/useStopFlows';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DETAIL_CARD_CLASS, KpiTile } from '@/components/shared/DetailCard';
import { TableFooter } from '@/components/shared/DetailPanel';
import { FilterSelect } from '@/components/shared/FilterSelect';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { assignRouteDriverAction, setRouteOrderAction } from '@/lib/deliveries/actions';
import {
  boardKpis,
  canChangeFloat,
  canCorrectSettlement,
  collectedTotal,
  dayLabel,
  isStopFilter,
  nearestOrder,
  needsAttention,
  notADriver,
  pendingToCollect,
  routeCash,
  routeProgress,
  routeStage,
  STOP_FILTER_TEST,
  stopSearchText,
  stopsToLoad,
  type DeliveryBoard,
  type DeliveryRoute,
  type DeliveryStop,
  type DriverOption,
  type StopFilter,
  type UnsettledRoute,
} from '@/lib/deliveries/model';
import { searchable } from '@/lib/customers/phone';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const REFRESH_MS = 30_000;

const FILTER_HINT: Record<StopFilter, string> = {
  pendientes: 'Por entregar y en camino, en el orden de cada ruta.',
  atencion: 'Atrasadas y no entregadas: márcalas entregadas o reprográmalas.',
  entregadas: 'Las que ya se entregaron este día.',
  cobro: 'Las que se cobran al entregar.',
};

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** «de mañana», «de ayer» o «del 30/10/2026». */
function dayPhrase(date: string, today: string): string {
  const label = dayLabel(date, today);
  return label === 'Mañana' || label === 'Ayer' ? `de ${label.toLowerCase()}` : `del ${label}`;
}

/** Alto de un elemento mientras está montado (la tarjeta encima del mapa). */
function useElementHeight<T extends HTMLElement>(): [(node: T | null) => void, number] {
  const [height, setHeight] = React.useState(0);
  const observer = React.useRef<ResizeObserver | null>(null);
  const ref = React.useCallback((node: T | null) => {
    observer.current?.disconnect();
    if (!node) {
      setHeight(0);
      return;
    }
    observer.current = new ResizeObserver(() => setHeight(node.offsetHeight));
    observer.current.observe(node);
    setHeight(node.offsetHeight);
  }, []);
  return [ref, height];
}

export function DeliveryBoardView({
  board,
  drivers,
  permissions,
  userId,
  unassigned = null,
}: {
  board: DeliveryBoard;
  drivers: DriverOption[];
  permissions: StopPermissions;
  userId: string;
  /** Pedidos a domicilio sin repartidor (0034): en total y para hoy o antes. */
  unassigned?: { total: number; due: number } | null;
}) {
  const router = useRouter();
  const flows = useStopFlows({ board, permissions, surface: 'board', userId });
  const [vehicleParam, setVehicleParam] = useShallowSearchParam('camioneta');
  const [zoneParam, setZoneParam] = useShallowSearchParam('zona');
  const [filterParam, setFilterParam] = useShallowSearchParam('estado');
  const [q, setQ] = useShallowSearchParam('q');
  const [vista, setVista] = useShallowSearchParam('vista');
  const [navigating, setNavigating] = React.useState(false);
  const [fitTick, setFitTick] = React.useState(0);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [cardRef, cardHeight] = useElementHeight<HTMLDivElement>();

  const isToday = board.date === board.today;
  const filter: StopFilter | null = isStopFilter(filterParam) ? filterParam : null;
  const scoped = board.routes.find((r) => r.vehicle.id === vehicleParam) ?? null;
  const kpis = boardKpis(board.routes);
  const query = q ?? '';
  const needle = searchable(query.trim());

  const zones = [
    ...new Map(
      board.routes.flatMap((r) => r.stops).flatMap((s) => (s.zone ? [[s.zone.id, s.zone]] : [])),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const zone = zones.find((z) => z.id === zoneParam) ?? null;

  const matches = (s: DeliveryStop) =>
    (!filter || STOP_FILTER_TEST[filter](s)) &&
    (!zone || s.zone?.id === zone.id) &&
    (!needle || searchable(stopSearchText(s)).includes(needle));
  const filtering = Boolean(filter || zone || needle);

  const scopedRoutes = scoped ? [scoped] : board.routes;
  const groups = scopedRoutes
    .map((route) => ({ route, stops: route.stops.filter(matches) }))
    .filter(
      ({ route, stops }) =>
        stops.length > 0 || (!filtering && (route.vehicle.isActive || route.stops.length > 0)),
    );
  const shownStops = groups.flatMap((g) => g.stops);
  const withStops = groups.filter((g) => g.stops.length > 0);

  const mapStops = groups.flatMap(({ route, stops }) =>
    stops.flatMap((s) =>
      s.point
        ? [
            {
              id: s.saleId,
              point: s.point,
              label: String(route.stops.indexOf(s) + 1),
              status: s.status,
              title: s.customer.name,
            },
          ]
        : [],
    ),
  );
  const fallbackPoints = scopedRoutes.flatMap((r) =>
    r.stops.flatMap((s) => (s.point ? [s.point] : [])),
  );
  const unlocated = shownStops.filter((s) => !s.point).length;
  const showMap = flows.isDesktop || vista === 'mapa';

  const attention = board.routes.flatMap((route) =>
    route.stops.filter(needsAttention).map((stop) => ({ stop, route })),
  );
  const canBulk = permissions.canDispatch && filter === 'atencion' && attention.length > 0;
  // Un solo relleno Yema: la parada abierta manda; si no, reprogramar las
  // atrasadas (con ese filtro) o liquidar la primera ruta que regresó.
  const settleFirst = board.routes.find(
    (r) => routeStage(r) === 'terminada' && permissions.canDispatch,
  );
  const yemaFree = !flows.detail;

  // El tablero se mantiene al día mientras está a la vista.
  React.useEffect(() => {
    if (!isToday) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [isToday, router]);

  const toggleFilter = (f: StopFilter) => setFilterParam(filter === f ? null : f);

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

  const oldestLate = board.routes
    .flatMap((r) => r.stops)
    .filter((s) => s.late && (s.status === 'por_entregar' || s.status === 'en_camino'))
    .map((s) => s.deliveryDate)
    .sort()[0];
  const attentionDetail =
    [
      kpis.late > 0 &&
        `${plural(kpis.late, 'atrasada', 'atrasadas')}${oldestLate ? ` desde el ${formatDate(oldestLate)}` : ''}`,
      kpis.failed > 0 && plural(kpis.failed, 'no entregada', 'no entregadas'),
      kpis.toReschedule > 0 && `${kpis.toReschedule} por reprogramar`,
    ]
      .filter(Boolean)
      .join(' · ') || 'Todo en tiempo';
  // Sin camionetas en ruta ni por salir, lo pendiente es lo que regresó sin entregarse.
  const pendingDetail =
    [
      kpis.inTransit > 0 && `${kpis.inTransit} en camino`,
      kpis.vehiclesOut > 0 && `${plural(kpis.vehiclesOut, 'camioneta', 'camionetas')} en ruta`,
      kpis.vehiclesWaiting > 0 &&
        `${plural(kpis.vehiclesWaiting, 'camioneta', 'camionetas')} sin salir`,
    ]
      .filter(Boolean)
      .join(' · ') ||
    (kpis.pending + kpis.inTransit > 0 ? 'Quedaron sin entregar' : 'Nada pendiente');
  const expected = kpis.collected + kpis.toCollect;

  const hint = (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {filter
        ? FILTER_HINT[filter]
        : isToday
          ? 'Las de hoy y las que quedaron pendientes de días anteriores.'
          : `Las entregas ${dayPhrase(board.date, board.today)}.`}
      {filter && (
        <button
          type="button"
          onClick={() => setFilterParam(null)}
          className="text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm underline underline-offset-2 outline-none"
        >
          Quitar filtro
        </button>
      )}
    </span>
  );

  return (
    <div className={cn('space-y-4', navigating && 'opacity-60')}>
      {unassigned && unassigned.total > 0 && <UnassignedNotice {...unassigned} />}
      {permissions.canDispatch && board.unsettled.length > 0 && (
        <UnsettledNotice routes={board.unsettled} today={board.today} />
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden">
        <KpiTile
          label="Avance"
          icon={CircleCheck}
          value={`${kpis.delivered} de ${kpis.total}`}
          detail={
            kpis.total
              ? `${Math.round((kpis.delivered / kpis.total) * 100)}% entregado`
              : 'Sin entregas este día'
          }
          onClick={() => toggleFilter('entregadas')}
          active={filter === 'entregadas'}
        />
        <KpiTile
          label="Por entregar"
          icon={PackageCheck}
          value={kpis.pending + kpis.inTransit}
          detail={pendingDetail}
          onClick={() => toggleFilter('pendientes')}
          active={filter === 'pendientes'}
        />
        <KpiTile
          label="Requieren atención"
          icon={TriangleAlert}
          value={kpis.attention}
          valueClassName={kpis.attention > 0 ? 'text-danger-text' : undefined}
          detail={attentionDetail}
          onClick={() => toggleFilter('atencion')}
          active={filter === 'atencion'}
        />
        <KpiTile
          label="Cobro en ruta"
          icon={Banknote}
          value={formatCurrency(kpis.collected)}
          detail={
            expected > kpis.collected
              ? `de ${formatCurrency(expected)} · ${formatCurrency(kpis.collectedCash)} en efectivo`
              : `${formatCurrency(kpis.collectedCash)} en efectivo`
          }
          onClick={() => toggleFilter('cobro')}
          active={filter === 'cobro'}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
        <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden')} aria-label="Paradas">
          <div className="print:hidden">
            <TableToolbar
              title="Paradas"
              action={
                canBulk ? (
                  <Button
                    size="sm"
                    variant={yemaFree ? 'default' : 'outline'}
                    onClick={() => setBulkOpen(true)}
                  >
                    <CalendarClock className="size-3.5" strokeWidth={1.5} />
                    Reprogramar {attention.length}
                  </Button>
                ) : undefined
              }
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Cliente, folio o dirección…',
                ariaLabel: 'Buscar paradas',
              }}
              controls={
                <DayNav
                  date={board.date}
                  today={board.today}
                  onNavigate={setNavigating}
                  size="md"
                />
              }
              // En escritorio el mapa siempre está a la vista; en celular se elige.
              views={
                <SegmentedControl
                  variant="glass"
                  aria-label="Ver paradas como"
                  className="w-max"
                  options={[
                    { value: 'lista', label: 'Lista', icon: ListOrdered },
                    { value: 'mapa', label: 'Mapa', icon: MapPin },
                  ]}
                  value={vista === 'mapa' ? 'mapa' : 'lista'}
                  onChange={(v) => setVista(v === 'lista' ? null : v, { replace: true })}
                />
              }
              viewsClassName="lg:hidden"
              filters={
                board.routes.length > 1 || zones.length > 0 ? (
                  <>
                    {board.routes.length > 1 && (
                      <FilterSelect
                        label="Camioneta"
                        allLabel="Todas las camionetas"
                        options={board.routes.map((r) => ({
                          value: r.vehicle.id,
                          label: r.vehicle.name,
                        }))}
                        value={scoped?.vehicle.id}
                        onChange={(v) => setVehicleParam(v ?? null)}
                      />
                    )}
                    {zones.length > 0 && (
                      <FilterSelect
                        label="Zona"
                        allLabel="Todas las zonas"
                        options={zones.map((z) => ({ value: z.id, label: z.name }))}
                        value={zone?.id}
                        onChange={(v) => setZoneParam(v ?? null)}
                      />
                    )}
                  </>
                ) : undefined
              }
              applied={[
                {
                  key: 'camioneta',
                  label: 'Camioneta',
                  text: scoped?.vehicle.name,
                  clear: () => setVehicleParam(null),
                },
                { key: 'zona', label: 'Zona', text: zone?.name, clear: () => setZoneParam(null) },
              ]}
              hint={hint}
            />
          </div>

          <div className={cn(vista === 'mapa' && 'max-lg:hidden')}>
            {groups.length === 0 ? (
              <EmptyState
                className="min-h-[260px] print:hidden"
                icon={<PackageCheck size={24} strokeWidth={1.5} />}
                title={filtering ? 'Nada con estos filtros' : 'Nada por entregar'}
                description={
                  filtering
                    ? 'Quita un filtro o cambia la búsqueda para ver las demás paradas.'
                    : 'Las ventas a domicilio de este día aparecen aquí para cargarlas y repartirlas.'
                }
              />
            ) : (
              groups.map(({ route, stops }) => (
                <RouteGroup
                  key={route.vehicle.id}
                  board={board}
                  route={route}
                  stops={stops}
                  filtering={filtering}
                  drivers={drivers}
                  permissions={permissions}
                  manyRoutes={board.routes.length > 1}
                  scoped={scoped?.vehicle.id === route.vehicle.id}
                  onScope={(on) => setVehicleParam(on ? route.vehicle.id : null)}
                  settleProminent={yemaFree && !canBulk && settleFirst === route}
                  selectedStopId={flows.selectedId}
                  onOpenStop={flows.openStop}
                />
              ))
            )}
          </div>

          <div className="print:hidden">
            <TableFooter>
              <span>
                {plural(shownStops.length, 'parada', 'paradas')}
                {withStops.length > 1 && ` en ${withStops.length} camionetas`}
              </span>
              {isToday && <span>Se actualiza sola cada 30 segundos</span>}
            </TableFooter>
          </div>
        </section>

        {showMap && (
          <section
            aria-label="Mapa de las paradas"
            className={cn(
              DETAIL_CARD_CLASS,
              'relative overflow-hidden print:hidden lg:sticky lg:top-4',
            )}
          >
            <DeliveryMapLazy
              className="h-[65vh] min-h-[360px] w-full lg:h-[calc(100vh-16rem)] lg:min-h-[480px]"
              stops={mapStops}
              fallbackPoints={fallbackPoints}
              selectedId={flows.selectedId}
              onSelect={flows.openStop}
              route={withStops.length === 1}
              fitKey={`${scoped?.vehicle.id ?? 'todas'}|${filter ?? ''}|${zone?.id ?? ''}|${needle}|${vista ?? ''}|${fitTick}`}
              coverBottom={flows.detail && flows.isDesktop ? cardHeight : 0}
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-start justify-between gap-2 py-2 pr-2 pl-12">
                <p className="bg-card/90 text-text-secondary pointer-events-auto rounded-lg px-2.5 py-1.5 text-xs shadow-xs">
                  {mapStops.length === 0 && shownStops.length === 0
                    ? filtering
                      ? 'Nada con estos filtros'
                      : 'Sin paradas este día'
                    : `${plural(mapStops.length, 'parada', 'paradas')} en el mapa${unlocated ? ` · ${unlocated} sin ubicación` : ''}`}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="pointer-events-auto"
                  onClick={() => setFitTick((n) => n + 1)}
                >
                  <Maximize className="size-3.5" strokeWidth={1.5} />
                  Ver todas
                </Button>
              </div>
              {!flows.detail && <MapLegend className="absolute bottom-6 left-2 z-[500]" />}
              {flows.detail && flows.isDesktop && (
                <div
                  ref={cardRef}
                  className="absolute inset-x-2 bottom-2 z-[550] flex max-h-[72%] flex-col"
                >
                  <StopMapCard
                    {...flows.detailProps}
                    stop={flows.detail.stop}
                    onClose={flows.closeStop}
                  />
                </div>
              )}
            </DeliveryMapLazy>
          </section>
        )}
      </div>

      <BulkRescheduleModal
        open={bulkOpen}
        items={attention}
        vehicles={board.routes
          .filter((r) => r.vehicle.isActive)
          .map((r) => ({ id: r.vehicle.id, name: r.vehicle.name }))}
        today={board.today}
        onOpenChange={setBulkOpen}
        onDone={() => router.refresh()}
      />

      {flows.element}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Leyenda del mapa
// ---------------------------------------------------------------------------

const LEGEND: { label: string; dot: string }[] = [
  { label: 'Por entregar', dot: 'bg-text-secondary' },
  { label: 'En camino', dot: 'bg-info' },
  { label: 'Entregada', dot: 'bg-success-dot' },
  { label: 'No entregada', dot: 'bg-danger' },
];

function MapLegend({ className }: { className?: string }) {
  return (
    <ul
      aria-label="Colores de los pines"
      className={cn(
        'bg-card/90 text-text-secondary flex flex-wrap gap-x-3 gap-y-1 rounded-lg px-2.5 py-1.5 text-xs shadow-xs',
        className,
      )}
    >
      {LEGEND.map((l) => (
        <li key={l.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn('size-2 rounded-full', l.dot)} />
          {l.label}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Grupo de una camioneta
// ---------------------------------------------------------------------------

function RouteGroup({
  board,
  route,
  stops,
  filtering,
  drivers,
  permissions,
  manyRoutes,
  scoped,
  onScope,
  settleProminent,
  selectedStopId,
  onOpenStop,
}: {
  board: DeliveryBoard;
  route: DeliveryRoute;
  /** Las paradas que pasan los filtros, en el orden de la ruta. */
  stops: DeliveryStop[];
  filtering: boolean;
  drivers: DriverOption[];
  permissions: StopPermissions;
  manyRoutes: boolean;
  scoped: boolean;
  onScope: (on: boolean) => void;
  /** «Liquidar ruta» como la primaria de la pantalla (si no hay otra). */
  settleProminent: boolean;
  selectedStopId: string | null;
  onOpenStop: (saleId: string) => void;
}) {
  const router = useRouter();
  const [view, setView] = React.useState<'paradas' | 'carga'>('paradas');
  const [order, setOrder] = React.useState<string[] | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [settleOpen, setSettleOpen] = React.useState(false);
  const [floatOpen, setFloatOpen] = React.useState(false);

  const stage = routeStage(route);
  const progress = routeProgress(route.stops);
  const key = { date: board.date, vehicleId: route.vehicle.id };
  const byId = new Map(route.stops.map((s) => [s.saleId, s]));
  const ordered = order ? order.map((id) => byId.get(id)!).filter(Boolean) : null;
  const pending = route.stops.filter(
    (s) => s.status === 'por_entregar' || s.status === 'en_camino',
  );
  const canReorder =
    permissions.canDispatch && pending.length > 1 && stage !== 'liquidada' && !filtering;
  const toLoad = stopsToLoad(route.stops);
  const collected = collectedTotal(route.collected);
  const toCollect = pendingToCollect(route.stops);
  const cash = routeCash(route);
  const money = [
    cash.float > 0 && `fondo ${formatCurrency(cash.float)}`,
    collected > 0 && `cobrado ${formatCurrency(collected)}`,
    cash.spent > 0 && `gastos ${formatCurrency(cash.spent)}`,
    toCollect > 0 && `cobrar ${formatCurrency(toCollect)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const canSettle = stage === 'terminada' && permissions.canDispatch;
  const canFloat = permissions.canDispatch && canChangeFloat(route, board.date, board.today);
  const canCorrect = permissions.canDispatch && canCorrectSettlement(route);
  const difference = stage === 'liquidada' ? (route.route?.cashDifference ?? null) : null;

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
      ? [{ id: route.driver.id, name: route.driver.name, role: '', isDriver: false }, ...drivers]
      : drivers;
  // El conductor no es repartidor: ningún repartidor verá esta ruta en Mi ruta.
  const misassigned = notADriver(route.driver, drivers);
  const hasMenu = permissions.canDispatch || manyRoutes;

  return (
    <section
      aria-label={route.vehicle.name}
      className={cn(
        'border-border-subtle border-t first:border-t-0',
        view !== 'carga' && 'print:hidden',
      )}
    >
      <header className="bg-bg-base flex items-center gap-3 px-4 py-2.5 print:hidden">
        <VehicleAvatar vehicle={route.vehicle} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="text-text-primary truncate text-sm font-semibold">
              {route.vehicle.name}
            </span>
            <RouteStageStatus stage={stage} />
          </p>
          <p className="text-text-tertiary flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums">
            <span
              className={cn(
                'inline-flex items-center gap-1',
                (!route.driver || misassigned) && 'text-warning-text',
              )}
              title={
                misassigned
                  ? `${misassigned.name} es ${misassigned.role || 'otro rol'}: ningún repartidor ve esta ruta en Mi ruta`
                  : undefined
              }
            >
              <UserRound className="size-3" strokeWidth={1.5} aria-hidden />
              {route.driver?.name ?? 'Sin conductor'}
              {misassigned && ' · no es repartidor'}
            </span>
            <span aria-hidden>·</span>
            <span>
              {progress.delivered} de {progress.total}
            </span>
            {money && (
              <>
                <span aria-hidden>·</span>
                <span>{money}</span>
              </>
            )}
            {difference !== null && (
              <>
                <span aria-hidden>·</span>
                <span className={cn(difference < 0 && 'text-destructive')}>
                  {difference === 0
                    ? 'cuadró'
                    : difference < 0
                      ? `faltaron ${formatCurrency(-difference)}`
                      : `sobraron ${formatCurrency(difference)}`}
                </span>
              </>
            )}
          </p>
        </div>
        {order ? (
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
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
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-1.5">
            {canFloat && stage === 'sin_salir' && cash.float === 0 && toLoad.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setFloatOpen(true)}>
                <Wallet className="size-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Dar fondo</span>
                <span className="sm:hidden">Fondo</span>
              </Button>
            )}
            {canSettle && (
              <Button
                size="sm"
                variant={settleProminent ? 'default' : 'outline'}
                onClick={() => setSettleOpen(true)}
              >
                <HandCoins className="size-3.5" strokeWidth={1.5} />
                Liquidar ruta
              </Button>
            )}
            {toLoad.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                aria-pressed={view === 'carga'}
                aria-label={view === 'carga' ? 'Ver las paradas' : 'Ver la hoja de carga'}
                onClick={() => setView(view === 'carga' ? 'paradas' : 'carga')}
                className={cn(view === 'carga' && 'bg-bg-elevated')}
              >
                <ClipboardList className="size-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">
                  {view === 'carga' ? 'Paradas' : 'Hoja de carga'}
                </span>
              </Button>
            )}
            {hasMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Más acciones de ${route.vehicle.name}`}
                  >
                    <MoreHorizontal className="size-4" strokeWidth={1.5} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  {permissions.canDispatch && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <UserRound />
                        Conductor de este día
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-56">
                        <DropdownMenuRadioGroup
                          value={route.driver?.id ?? 'none'}
                          onValueChange={(v) => void assignDriver(v)}
                        >
                          <DropdownMenuRadioItem value="none">Sin conductor</DropdownMenuRadioItem>
                          {driverOptions.map((d) => (
                            <DropdownMenuRadioItem key={d.id} value={d.id}>
                              {d.isDriver || !d.role ? d.name : `${d.name} · ${d.role}`}
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                  {canFloat && (
                    <DropdownMenuItem onSelect={() => setFloatOpen(true)}>
                      <Wallet />
                      {cash.float > 0 ? 'Cambiar fondo de cambio' : 'Dar fondo de cambio'}
                    </DropdownMenuItem>
                  )}
                  {canCorrect && (
                    <DropdownMenuItem onSelect={() => setSettleOpen(true)}>
                      <HandCoins />
                      Corregir liquidación
                    </DropdownMenuItem>
                  )}
                  {canReorder && (
                    <DropdownMenuItem
                      onSelect={() => {
                        setView('paradas');
                        setOrder(route.stops.map((s) => s.saleId));
                      }}
                    >
                      <ArrowDownUp />
                      Cambiar orden
                    </DropdownMenuItem>
                  )}
                  {manyRoutes && (
                    <>
                      {permissions.canDispatch && <DropdownMenuSeparator />}
                      <DropdownMenuItem onSelect={() => onScope(!scoped)}>
                        <MapPin />
                        {scoped ? 'Ver todas las camionetas' : 'Ver solo esta camioneta'}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
      </header>

      {view === 'carga' ? (
        <LoadSheetCard
          bare
          stops={toLoad}
          title={`Hoja de carga · ${route.vehicle.name}`}
          subtitle={`${dayLabel(board.date, board.today)} · ${toLoad.length} ${toLoad.length === 1 ? 'entrega' : 'entregas'} por hacer${route.driver ? ` · ${route.driver.name}` : ''}`}
        />
      ) : ordered ? (
        <StopList
          stops={ordered}
          selectedId={selectedStopId}
          onSelect={onOpenStop}
          reorder
          onMove={move}
        />
      ) : stops.length === 0 ? (
        <p className="text-text-tertiary px-4 py-3 text-xs">
          {route.stops.length === 0
            ? 'Sin paradas este día.'
            : 'Nada de esta camioneta con estos filtros.'}
        </p>
      ) : (
        <StopList
          stops={stops}
          selectedId={selectedStopId}
          onSelect={onOpenStop}
          numberOf={(s) => route.stops.indexOf(s) + 1}
        />
      )}

      <SettleRouteModal
        route={settleOpen ? route : null}
        date={board.date}
        onOpenChange={setSettleOpen}
        onDone={() => router.refresh()}
      />
      <RouteFloatModal
        route={floatOpen ? route : null}
        date={board.date}
        dayText={dayLabel(board.date, board.today).toLowerCase()}
        onOpenChange={setFloatOpen}
        onDone={() => router.refresh()}
      />
    </section>
  );
}

/**
 * Pedidos a domicilio que esperan repartidor (0034): urgente si alguno es para
 * hoy o ya pasó su día; si no, solo informa. Lleva al buzón.
 */
function UnassignedNotice({ total, due }: { total: number; due: number }) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3.5 py-3 text-sm print:hidden',
        due > 0
          ? 'border-warning/40 bg-warning-subtle text-warning-text'
          : 'bg-card text-soft-foreground border-transparent',
      )}
    >
      <Inbox className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
      <p className="tabular-nums">
        <span className="font-semibold">
          {total === 1 ? 'Un pedido espera repartidor' : `${total} pedidos esperan repartidor`}
        </span>
        {due > 0
          ? ` · ${due === total ? (due === 1 ? 'es para hoy o ya pasó su día' : 'son para hoy o ya pasó su día') : `${due} para hoy o atrasados`}`
          : ' · para los próximos días'}
      </p>
      <Link
        href={'/entregas?tab=por-asignar' as Route}
        className="focus-visible:shadow-focus rounded-sm font-semibold underline underline-offset-2 outline-none"
      >
        Asignar
      </Link>
    </div>
  );
}

/**
 * Aviso, no bloqueo (Alex 04/11/2026): rutas de días anteriores que salieron
 * o traen dinero y no se han liquidado. Cada una lleva a su día.
 */
function UnsettledNotice({ routes, today }: { routes: UnsettledRoute[]; today: string }) {
  const total = routes.reduce((sum, r) => sum + r.amount, 0);
  return (
    <div
      role="status"
      className="border-warning/40 bg-warning-subtle text-warning-text flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm print:hidden"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold tabular-nums">
          {routes.length === 1 ? 'Una ruta' : `${routes.length} rutas`} de días anteriores sin
          liquidar{total > 0 && ` · ${formatCurrency(total)} con los repartidores`}
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {routes.map((r) => (
            <li key={r.routeId}>
              <Link
                href={`/entregas?fecha=${r.date}&camioneta=${r.vehicle.id}` as Route}
                className="focus-visible:shadow-focus rounded-sm tabular-nums underline underline-offset-2 outline-none"
              >
                {r.vehicle.name} · {dayLabel(r.date, today).toLowerCase()}
                {r.driver && ` · ${r.driver}`}
                {r.amount > 0 && ` · ${formatCurrency(r.amount)}`}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
