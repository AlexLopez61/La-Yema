'use client';

/**
 * «Mi ruta» · M1 móvil del conductor, por etapas. Arriba, una sola franja con
 * la camioneta, su etapa, el día (chip «Hoy») y el dinero; debajo, lo que toca
 * hacer ahora:
 *   1. Antes de salir: la hoja de carga como checklist y las paradas en su
 *      orden, con «Ordenar por cercanía» y «Navegar la ruta».
 *   2. En ruta: la siguiente parada en grande (cliente, dirección, qué lleva,
 *      cuánto cobrar) con Navegar · Llamar · WhatsApp; debajo, las que siguen,
 *      y las hechas plegadas.
 *   3. Al regresar: el efectivo que entrega en la oficina, lo que regresa a la
 *      bodega y lo que no se entregó.
 * Mientras la ruta no se liquide, «Traes en efectivo» suma el fondo de cambio
 * y lo cobrado en efectivo menos los gastos que pagó con eso (cada uno con la
 * foto de su ticket, 0033); al regresar es lo que entrega en la oficina.
 * Abajo, fija en el celular, la acción que sigue: Iniciar ruta → Voy en
 * camino → Entregar → Terminar ruta. «Mapa» cambia la lista por un mapa de
 * pantalla completa.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronRight,
  CircleCheck,
  Flag,
  ListOrdered,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Play,
  Receipt,
  Route as RouteIcon,
  TriangleAlert,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { LoadSheetCard } from '@/components/deliveries/LoadSheetCard';
import {
  DayChip,
  DeliveryMapLazy,
  RouteStageStatus,
  StopStatus,
  VehicleAvatar,
} from '@/components/deliveries/parts';
import { RouteExpenseModal, VoidRouteExpenseModal } from '@/components/deliveries/RouteMoneyModals';
import type { StopPermissions } from '@/components/deliveries/StopSheet';
import { StopList } from '@/components/deliveries/StopList';
import { useStopFlows } from '@/components/deliveries/useStopFlows';
import { EmptyState } from '@/components/patterns/EmptyState';
import { useClaimMobileBar } from '@/components/shell/MobileTabBar';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { PanelTile } from '@/components/shared/DetailPanel';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  finishRouteAction,
  setDeliveryStatusAction,
  setRouteOrderAction,
  startRouteAction,
} from '@/lib/deliveries/actions';
import {
  canAddExpense,
  collectedTotal,
  collectsOnDelivery,
  dayLabel,
  FAILED_REASON_LABEL,
  formatQty,
  linesSummary,
  loadSheet,
  navigationUrl,
  nearestOrder,
  nextStop,
  onTheWayMessage,
  pendingToCollect,
  routeNavigationUrl,
  routeCash,
  routeProgress,
  routeStage,
  stopsToLoad,
  stopsToReturn,
  whatsappUrl,
  workStops,
  type DeliveryBoard,
  type DeliveryRoute,
  type DeliveryStop,
  type RouteExpense,
  type RouteStage,
} from '@/lib/deliveries/model';
import type { Coordinates } from '@/lib/locations/model';
import { formatCurrency, formatDateTime } from '@/lib/i18n/formatters';
import { currentPosition } from '@/lib/utils/geolocation';
import { cn } from '@/lib/utils';

export function MyRouteView({
  board,
  routes,
  permissions,
  userId,
}: {
  board: DeliveryBoard;
  /** Las rutas que maneja el usuario ese día (normalmente una). */
  routes: DeliveryRoute[];
  permissions: StopPermissions;
  userId: string;
}) {
  // Mi ruta manda en el borde de abajo: la barra de navegación se retira.
  useClaimMobileBar();
  const [vehicleParam, setVehicleParam] = useShallowSearchParam('camioneta');
  const [navigating, setNavigating] = React.useState(false);
  const route = routes.find((r) => r.vehicle.id === vehicleParam) ?? routes[0] ?? null;

  if (!route) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <DayChip date={board.date} today={board.today} onNavigate={setNavigating} />
        </div>
        <div className={cn(DETAIL_CARD_CLASS, navigating && 'opacity-60')}>
          <EmptyState
            className="min-h-[320px]"
            icon={<Truck size={24} strokeWidth={1.5} />}
            title={`Sin ruta ${dayLabel(board.date, board.today) === 'Hoy' ? 'hoy' : 'ese día'}`}
            description="No manejas ninguna camioneta este día. Tus entregas aparecen aquí cuando en la oficina te ponen de conductor de tu camioneta (Entregas › Vehículos) o de la ruta de este día (Tablero)."
          />
        </div>
      </div>
    );
  }

  return (
    <RouteScreen
      key={route.vehicle.id}
      board={board}
      route={route}
      routes={routes}
      permissions={permissions}
      userId={userId}
      navigating={navigating}
      onNavigating={setNavigating}
      onVehicle={(id) => setVehicleParam(id)}
    />
  );
}

function RouteScreen({
  board,
  route,
  routes,
  permissions,
  userId,
  navigating,
  onNavigating,
  onVehicle,
}: {
  board: DeliveryBoard;
  route: DeliveryRoute;
  routes: DeliveryRoute[];
  permissions: StopPermissions;
  userId: string;
  navigating: boolean;
  onNavigating: (pending: boolean) => void;
  onVehicle: (id: string) => void;
}) {
  const router = useRouter();
  const flows = useStopFlows({ board, permissions, surface: 'route', userId });
  const [vista, setVista] = useShallowSearchParam('vista');
  const [me, setMe] = React.useState<Coordinates | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [loaded, setLoaded] = React.useState({ complete: false, checked: 0, total: 0 });
  const [confirmFinish, setConfirmFinish] = React.useState(false);
  const [expenseOpen, setExpenseOpen] = React.useState(false);
  const [voidExpense, setVoidExpense] = React.useState<RouteExpense | null>(null);

  const isToday = board.date === board.today;
  const stage = routeStage(route);
  const canSpend = permissions.canCollect && canAddExpense(route, board.date, board.today);
  // Rutas de otros días de este conductor que no se han liquidado (aviso).
  const owed = board.unsettled.filter(
    (u) =>
      u.driverId === (route.driver?.id ?? userId) &&
      !(u.vehicle.id === route.vehicle.id && u.date === board.date),
  );
  const work = workStops(route.stops);
  const stale = route.stops.filter((s) => s.toReschedule);
  const progress = routeProgress(route.stops);
  const next = nextStop(work);
  const toLoad = stopsToLoad(route.stops);
  const showMap = vista === 'mapa';
  const fullMap = showMap && !flows.isDesktop;
  const onLoaded = React.useCallback(
    (complete: boolean, checked: number, total: number) => setLoaded({ complete, checked, total }),
    [],
  );

  React.useEffect(() => {
    if (showMap && !me) void currentPosition(5000).then(setMe);
  }, [showMap, me]);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    const res = await action();
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error ?? 'No se pudo completar la operación.');
      return false;
    }
    toast.success(success);
    router.refresh();
    return true;
  }

  const key = { date: board.date, vehicleId: route.vehicle.id };

  async function orderByDistance() {
    const start = me ?? (await currentPosition(5000));
    if (start) setMe(start);
    const done = route.stops.filter((s) => s.status === 'entregada' || s.status === 'no_entregada');
    const pending = route.stops.filter(
      (s) => s.status === 'por_entregar' || s.status === 'en_camino',
    );
    const ids = [...done.map((s) => s.saleId), ...nearestOrder(pending, start)];
    await run(
      () => setRouteOrderAction({ ...key, saleIds: ids }),
      start ? 'Paradas ordenadas desde donde estás' : 'Paradas ordenadas por cercanía',
    );
  }

  /**
   * Una parada que quedó «en camino» desde otro día no deja terminar la ruta
   * (`route_stop_in_progress`): primero regresa a por entregar.
   */
  async function finishRoute() {
    setBusy(true);
    for (const s of route.stops.filter((stop) => stop.staleTransit)) {
      const res = await setDeliveryStatusAction({ saleId: s.saleId, status: 'por_entregar' });
      if (!res.ok) {
        setBusy(false);
        toast.error(res.error);
        return false;
      }
    }
    setBusy(false);
    return run(() => finishRouteAction(key), 'Ruta terminada');
  }

  // Acción que sigue (una sola primaria).
  let primary: { label: string; icon: typeof Play; onClick: () => void } | null = null;
  if (permissions.canMark && isToday) {
    if (stage === 'sin_salir' && toLoad.length > 0) {
      primary = {
        label: 'Iniciar ruta',
        icon: Play,
        onClick: () => void run(() => startRouteAction(key), `${route.vehicle.name} en ruta`),
      };
    } else if (stage === 'en_ruta' && next) {
      primary =
        next.status === 'en_camino'
          ? {
              label: `Entregar a ${shortName(next)}`,
              icon: CircleCheck,
              onClick: () => flows.handlers.onDeliver(next),
            }
          : {
              label: `Voy en camino a ${shortName(next)}`,
              icon: Truck,
              onClick: () => flows.handlers.onOnTheWay(next),
            };
    } else if (stage === 'en_ruta') {
      primary = { label: 'Terminar ruta', icon: Flag, onClick: () => setConfirmFinish(true) };
    }
  }
  const primaryBusy = busy || flows.busy;
  // Regresar antes con paradas sin entregar (se terminan desde aquí; la primaria sigue la ruta).
  const canFinishEarly =
    permissions.canMark &&
    isToday &&
    stage === 'en_ruta' &&
    next !== null &&
    progress.inTransit === 0;

  const mapStops = route.stops.flatMap((s, i) =>
    s.point
      ? [
          {
            id: s.saleId,
            point: s.point,
            label: String(i + 1),
            status: s.status,
            title: s.customer.name,
          },
        ]
      : [],
  );
  const routeOpen = stage === 'sin_salir' || stage === 'en_ruta';
  const navRoute = routeOpen ? routeNavigationUrl(work) : null;
  const canSort = routeOpen && permissions.canMark && progress.pending + progress.inTransit > 1;
  const numberOf = (s: DeliveryStop) => route.stops.indexOf(s) + 1;

  // En ruta se listan las que siguen (sin la de la tarjeta) y las hechas se pliegan.
  const listStops =
    stage === 'en_ruta'
      ? work.filter((s) => s !== next && (s.status === 'por_entregar' || s.status === 'en_camino'))
      : work;
  const done = work.filter((s) => s.status === 'entregada' || s.status === 'no_entregada');
  const listTitle =
    stage === 'en_ruta' ? `Después · ${listStops.length}` : `Paradas · ${work.length}`;

  const viewToggle = (
    <SegmentedControl
      aria-label="Ver paradas como"
      className="w-max"
      options={[
        { value: 'lista', label: 'Lista', icon: ListOrdered },
        { value: 'mapa', label: 'Mapa', icon: MapPin },
      ]}
      value={showMap ? 'mapa' : 'lista'}
      onChange={(v) => setVista(v === 'lista' ? null : v, { replace: true })}
    />
  );

  return (
    <div className={cn('space-y-3 pb-28 lg:space-y-4 lg:pb-0', navigating && 'opacity-60')}>
      <RouteStrip
        board={board}
        route={route}
        onNavigating={onNavigating}
        action={
          primary && (
            <Button
              className="hidden lg:inline-flex"
              disabled={primaryBusy}
              onClick={primary.onClick}
            >
              <primary.icon className="size-4" strokeWidth={1.5} />
              {primaryBusy ? 'Guardando…' : primary.label}
            </Button>
          )
        }
      />
      {routes.length > 1 && (
        <SegmentedControl
          aria-label="Camioneta"
          className="w-max print:hidden"
          options={routes.map((r) => ({ value: r.vehicle.id, label: r.vehicle.name }))}
          value={route.vehicle.id}
          onChange={onVehicle}
        />
      )}

      {owed.length > 0 && (
        <div
          role="status"
          className="border-warning/40 bg-warning-subtle text-warning-text flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm print:hidden"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <p className="tabular-nums">
            {owed.length === 1
              ? `Tu ruta ${dayLabel(owed[0]!.date, board.today) === 'Ayer' ? 'de ayer' : `del ${dayLabel(owed[0]!.date, board.today)}`} no se ha liquidado`
              : `Tienes ${owed.length} rutas sin liquidar`}
            {owed.some((u) => u.amount > 0) &&
              `: entrega ${formatCurrency(owed.reduce((sum, u) => sum + u.amount, 0))} en la oficina`}
            .
          </p>
        </div>
      )}

      {stage === 'sin_salir' && toLoad.length > 0 && (
        <LoadSheetCard
          stops={toLoad}
          title="Sube a la camioneta"
          subtitle="Toca cada renglón cuando lo subas."
          checklistKey={isToday ? `la-yema:carga:${board.date}:${route.vehicle.id}` : undefined}
          onCompleteChange={onLoaded}
          printable={false}
        />
      )}

      {stage === 'en_ruta' && next && (
        <NextStopCard
          stop={next}
          number={numberOf(next)}
          driverName={route.driver?.name ?? null}
          onOpen={() => flows.openStop(next.saleId)}
          onFail={permissions.canMark ? () => flows.handlers.onFail(next) : undefined}
        />
      )}

      <RouteMoneyCard
        route={route}
        stage={stage}
        canSpend={canSpend}
        onAdd={() => setExpenseOpen(true)}
        onVoid={setVoidExpense}
      />

      {(stage === 'terminada' || stage === 'liquidada') && <FinishedCard route={route} />}

      {route.stops.length > 0 && (
        <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden print:hidden')}>
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3 sm:px-5">
            <h2 className="text-text-primary text-sm font-semibold">{listTitle}</h2>
            {mapStops.length > 0 && viewToggle}
          </div>
          {(navRoute || canSort || canFinishEarly) && (
            <div className="flex flex-wrap gap-2 px-4 pb-3 sm:px-5">
              {navRoute && (
                <Button asChild variant="outline" size="sm">
                  <a href={navRoute} target="_blank" rel="noreferrer">
                    <RouteIcon className="size-3.5" strokeWidth={1.5} />
                    Navegar la ruta
                  </a>
                </Button>
              )}
              {canSort && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void orderByDistance()}
                >
                  <Navigation className="size-3.5" strokeWidth={1.5} />
                  Ordenar por cercanía
                </Button>
              )}
              {canFinishEarly && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmFinish(true)}
                >
                  <Flag className="size-3.5" strokeWidth={1.5} />
                  Terminar ruta
                </Button>
              )}
            </div>
          )}

          {showMap && flows.isDesktop ? (
            <div className="border-border-subtle border-t">
              <DeliveryMapLazy
                className="h-[60vh] min-h-[320px]"
                stops={mapStops}
                selectedId={flows.selectedId}
                onSelect={flows.openStop}
                route
                me={me}
                fitKey={`${route.vehicle.id}:${mapStops.length}:${me ? 1 : 0}`}
              />
              {mapStops.length < route.stops.length && (
                <p className="text-text-tertiary px-4 py-2 text-xs sm:px-5">
                  {route.stops.length - mapStops.length} sin ubicación en el mapa: están en la
                  lista.
                </p>
              )}
            </div>
          ) : listStops.length === 0 ? (
            <EmptyState
              className="border-border-subtle min-h-[160px] border-t"
              icon={<CircleCheck size={24} strokeWidth={1.5} />}
              title={stage === 'en_ruta' ? 'Es la última' : 'Sin paradas'}
              description={
                stage === 'en_ruta'
                  ? 'Después de esta parada ya puedes terminar la ruta.'
                  : 'Las ventas a domicilio de esta camioneta aparecen aquí.'
              }
            />
          ) : (
            <div className="border-border-subtle border-t">
              <StopList
                stops={listStops}
                selectedId={flows.selectedId}
                onSelect={flows.openStop}
                numberOf={numberOf}
              />
            </div>
          )}

          {stage === 'en_ruta' && done.length > 0 && !showMap && (
            <Collapsible className="border-border-subtle border-t">
              <CollapsibleTrigger className="group text-text-primary hover:bg-row-hover focus-visible:shadow-focus flex w-full cursor-pointer items-center gap-2 px-4 py-3 text-left text-sm font-semibold transition-colors duration-150 outline-none sm:px-5">
                <ChevronRight
                  className="text-text-tertiary size-4 transition-transform duration-200 group-data-[state=open]:rotate-90"
                  strokeWidth={1.5}
                />
                Hechas · {done.length}
              </CollapsibleTrigger>
              <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
                <div className="border-border-subtle border-t">
                  <StopList
                    stops={done}
                    selectedId={flows.selectedId}
                    onSelect={flows.openStop}
                    numberOf={numberOf}
                  />
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}

          {stale.length > 0 && !showMap && (
            <div className="border-border-subtle border-t">
              <p className="bg-bg-base text-text-secondary px-4 py-2 text-xs font-semibold sm:px-5">
                De días anteriores · la oficina las reprograma
              </p>
              <StopList
                stops={stale}
                selectedId={flows.selectedId}
                onSelect={flows.openStop}
                numberOf={numberOf}
              />
            </div>
          )}
        </section>
      )}

      {fullMap && (
        <div className="bg-background fixed inset-0 z-30 flex flex-col print:hidden">
          <DeliveryMapLazy
            className="min-h-0 flex-1"
            stops={mapStops}
            selectedId={flows.selectedId}
            onSelect={flows.openStop}
            route
            me={me}
            fitKey={`${route.vehicle.id}:${mapStops.length}:${me ? 1 : 0}`}
            coverBottom={primary ? 88 : 0}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-start justify-between gap-2 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pl-14">
              <p className="bg-card/90 text-text-secondary pointer-events-auto rounded-lg px-2.5 py-1.5 text-xs shadow-xs">
                {mapStops.length} en el mapa
                {mapStops.length < route.stops.length &&
                  ` · ${route.stops.length - mapStops.length} sin ubicación`}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="pointer-events-auto"
                onClick={() => setVista(null, { replace: true })}
              >
                <ListOrdered className="size-3.5" strokeWidth={1.5} />
                Lista
              </Button>
            </div>
          </DeliveryMapLazy>
        </div>
      )}

      {primary && (
        <div className="bg-background border-border-subtle fixed inset-x-0 bottom-0 z-40 space-y-2 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden print:hidden">
          {stage === 'sin_salir' && isToday && !loaded.complete && loaded.total > 0 && (
            <p className="text-text-tertiary text-center text-xs">
              Faltan {loaded.total - loaded.checked} por palomear. Puedes salir igual si ya subiste
              todo.
            </p>
          )}
          <Button
            className="h-11 w-full text-base"
            disabled={primaryBusy}
            onClick={primary.onClick}
          >
            <primary.icon className="size-4" strokeWidth={1.5} />
            {primaryBusy ? 'Guardando…' : primary.label}
          </Button>
        </div>
      )}

      <ConfirmActionModal
        open={confirmFinish}
        title="¿Terminar la ruta?"
        description={route.vehicle.name}
        detail={
          progress.pending + progress.inTransit > 0
            ? `Quedan ${progress.pending + progress.inTransit} sin entregar: regresan a la bodega y la oficina las reprograma.`
            : 'Entrega en la oficina el efectivo que cobraste para liquidar la ruta.'
        }
        confirmLabel="Terminar ruta"
        busyLabel="Terminando…"
        icon={Flag}
        tone="brand"
        busy={busy}
        onOpenChange={setConfirmFinish}
        onConfirm={async () => {
          const finished = await finishRoute();
          if (finished) setConfirmFinish(false);
        }}
      />

      {canSpend && (
        <RouteExpenseModal
          route={route}
          date={board.date}
          open={expenseOpen}
          onOpenChange={setExpenseOpen}
          onDone={() => router.refresh()}
        />
      )}
      <VoidRouteExpenseModal
        expense={voidExpense}
        onOpenChange={(open) => !open && setVoidExpense(null)}
        onDone={() => router.refresh()}
      />

      {flows.element}
    </div>
  );
}

function shortName(stop: DeliveryStop): string {
  const name = stop.customer.name;
  return name.length > 22 ? `${name.slice(0, 20)}…` : name;
}

/** Camioneta, etapa, día y dinero en una sola franja. */
function RouteStrip({
  board,
  route,
  onNavigating,
  action,
}: {
  board: DeliveryBoard;
  route: DeliveryRoute;
  onNavigating: (pending: boolean) => void;
  /** Primaria en escritorio (en el celular va fija abajo). */
  action?: React.ReactNode;
}) {
  const stage = routeStage(route);
  const progress = routeProgress(route.stops);
  const collected = collectedTotal(route.collected);
  const toCollect = pendingToCollect(route.stops);
  const work = workStops(route.stops);
  const summary =
    stage === 'sin_salir'
      ? [
          `${work.length} ${work.length === 1 ? 'parada' : 'paradas'}`,
          toCollect > 0 && `cobrar ${formatCurrency(toCollect)} al entregar`,
        ]
      : [
          collected > 0
            ? `Cobrado ${formatCurrency(collected)}`
            : stage === 'en_ruta'
              ? 'Sin cobros todavía'
              : 'Sin cobros',
          route.collected.efectivo > 0 &&
            route.collected.efectivo !== collected &&
            `${formatCurrency(route.collected.efectivo)} en efectivo`,
          toCollect > 0 && `faltan ${formatCurrency(toCollect)}`,
        ];
  if (stage === 'sin_salir' && (route.route?.floatAmount ?? 0) > 0) {
    summary.push(`fondo ${formatCurrency(route.route?.floatAmount ?? 0)}`);
  }

  return (
    <section className={cn(DETAIL_CARD_CLASS, 'space-y-2.5 p-3.5 sm:p-4 print:hidden')}>
      <div className="flex items-center gap-3">
        <VehicleAvatar vehicle={route.vehicle} size="sm" />
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
          <span className="text-text-primary truncate text-sm font-semibold">
            {route.vehicle.name}
          </span>
          <RouteStageStatus stage={stage} />
        </p>
        <DayChip date={board.date} today={board.today} onNavigate={onNavigating} />
        {action}
      </div>
      {stage !== 'sin_salir' && progress.total > 0 && (
        <div className="flex items-center gap-3">
          <div aria-hidden className="bg-success-subtle h-1.5 flex-1 overflow-hidden rounded-full">
            <div
              className="bg-success-dot h-full rounded-full"
              style={{ width: `${Math.round((progress.delivered / progress.total) * 100)}%` }}
            />
          </div>
          <span className="text-text-primary shrink-0 text-xs font-semibold tabular-nums">
            {progress.delivered} de {progress.total} entregadas
          </span>
        </div>
      )}
      <p className="text-text-tertiary text-xs tabular-nums">
        {summary.filter(Boolean).join(' · ')}
      </p>
    </section>
  );
}

function NextStopCard({
  stop,
  number,
  driverName,
  onOpen,
  onFail,
}: {
  stop: DeliveryStop;
  number: number;
  driverName: string | null;
  onOpen: () => void;
  onFail?: () => void;
}) {
  const nav = navigationUrl(stop);
  const phone = stop.customer.phone;
  const whatsapp = whatsappUrl(phone, onTheWayMessage(stop, driverName));
  const links = [
    nav && { key: 'nav', href: nav, icon: Navigation, label: 'Navegar', external: true },
    phone && { key: 'tel', href: `tel:${phone}`, icon: Phone, label: 'Llamar', external: false },
    whatsapp && {
      key: 'wa',
      href: whatsapp,
      icon: MessageCircle,
      label: 'WhatsApp',
      external: true,
    },
  ].filter(Boolean) as {
    key: string;
    href: string;
    icon: typeof Phone;
    label: string;
    external: boolean;
  }[];

  return (
    <section
      className={cn(DETAIL_CARD_CLASS, 'space-y-4 p-4 sm:p-5 print:hidden')}
      aria-label="Siguiente parada"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-text-secondary text-xs font-semibold">
          {stop.status === 'en_camino' ? 'Vas en camino' : 'Siguiente'} · parada {number}
        </p>
        <StopStatus stop={stop} />
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="focus-visible:shadow-focus block w-full cursor-pointer rounded-sm text-left outline-none"
      >
        <span className="text-text-primary block text-lg leading-tight font-semibold">
          {stop.customer.name}
        </span>
        <span className="text-text-secondary mt-1 block text-sm">
          {stop.address ?? 'Sin dirección'}
          {stop.references && <span className="text-text-tertiary"> · {stop.references}</span>}
        </span>
        <span className="text-text-tertiary mt-1 block text-xs">
          Lleva {linesSummary(stop.lines)} · {stop.folio}
        </span>
      </button>
      {stop.balance > 0 ? (
        <PanelTile
          className="bg-bg-base p-3.5"
          label={collectsOnDelivery(stop) ? 'Cobrar al entregar' : 'Saldo a crédito'}
          value={formatCurrency(stop.balance)}
          valueClassName="text-2xl"
          sub={collectsOnDelivery(stop) ? undefined : 'Lo cobra la oficina.'}
        />
      ) : (
        <p className="text-text-tertiary text-xs">Pagada: no hay que cobrar.</p>
      )}
      {links.length > 0 && (
        <div
          className={cn(
            'grid gap-2',
            links.length === 3 ? 'grid-cols-3' : links.length === 2 ? 'grid-cols-2' : 'grid-cols-1',
          )}
        >
          {links.map((l) => (
            <a
              key={l.key}
              href={l.href}
              {...(l.external ? { target: '_blank', rel: 'noreferrer' } : {})}
              className="border-border-subtle text-text-primary hover:bg-row-hover focus-visible:shadow-focus flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors duration-150 outline-none"
            >
              <l.icon className="size-4" strokeWidth={1.5} />
              {l.label}
            </a>
          ))}
        </div>
      )}
      {!phone && <p className="text-text-tertiary -mt-2 text-xs">Sin teléfono registrado.</p>}
      {onFail && (
        <button
          type="button"
          onClick={onFail}
          className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm text-sm underline underline-offset-2 outline-none"
        >
          No se pudo entregar
        </button>
      )}
    </section>
  );
}

/**
 * El efectivo del repartidor: fondo + cobrado en efectivo − gastos. En ruta es
 * lo que trae; al regresar, lo que entrega en la oficina. Debajo, sus gastos
 * con el ticket y «Registrar gasto» mientras la ruta no se liquide.
 */
function RouteMoneyCard({
  route,
  stage,
  canSpend,
  onAdd,
  onVoid,
}: {
  route: DeliveryRoute;
  stage: RouteStage;
  canSpend: boolean;
  onAdd: () => void;
  onVoid: (expense: RouteExpense) => void;
}) {
  const cash = routeCash(route);
  const debt = route.driver?.debt ?? 0;
  if (stage === 'liquidada' && route.expenses.length === 0) return null;
  if (stage === 'sin_salir' && cash.float === 0) return null;

  const parts = [
    cash.float > 0 && `fondo ${formatCurrency(cash.float)}`,
    `cobrado ${formatCurrency(cash.collected)}`,
    cash.spent > 0 && `gastos −${formatCurrency(cash.spent)}`,
  ].filter(Boolean);
  const label =
    stage === 'sin_salir'
      ? 'Llevas de fondo de cambio'
      : stage === 'en_ruta'
        ? 'Traes en efectivo'
        : stage === 'terminada'
          ? 'Entrega en la oficina'
          : 'Efectivo de la ruta';
  const sub =
    stage === 'sin_salir'
      ? 'Te lo dio la oficina para el cambio: lo regresas al hacer cuentas.'
      : stage === 'terminada'
        ? `${parts.join(' · ')}. Las transferencias y tarjetas van directo al banco.`
        : parts.join(' · ');

  return (
    <section
      className={cn(DETAIL_CARD_CLASS, 'space-y-3 p-4 sm:p-5 print:hidden')}
      aria-label={label}
    >
      <div className="flex items-start gap-3">
        <PanelTile
          className="bg-recessed min-w-0 flex-1 p-3.5"
          label={label}
          value={formatCurrency(stage === 'sin_salir' ? cash.float : cash.inHand)}
          sub={sub}
        />
      </div>
      {debt > 0 && stage !== 'sin_salir' && (
        <p className="text-muted-foreground text-xs tabular-nums">
          Debes {formatCurrency(debt)} de faltantes de otras rutas.
        </p>
      )}
      {route.expenses.length > 0 && (
        <ul className="divide-border-subtle border-border-subtle divide-y rounded-lg border text-sm">
          {route.expenses.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-3 py-2">
              <Receipt className="text-muted-foreground size-4 shrink-0" strokeWidth={1.5} />
              <span className="min-w-0 flex-1">
                <span className="text-foreground block truncate">
                  {x.label}
                  {x.notes && <span className="text-muted-foreground"> · {x.notes}</span>}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {formatDateTime(x.createdAt)}
                  {x.receiptUrl && (
                    <>
                      {' · '}
                      <a
                        href={x.receiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-link focus-visible:shadow-focus rounded-sm underline underline-offset-2 outline-none"
                      >
                        Ver ticket
                      </a>
                    </>
                  )}
                </span>
              </span>
              <span className="text-foreground shrink-0 font-semibold tabular-nums">
                −{formatCurrency(x.amount)}
              </span>
              {canSpend && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Quitar ${x.label}`}
                  onClick={() => onVoid(x)}
                >
                  <X className="size-4" strokeWidth={1.5} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canSpend && stage !== 'sin_salir' && (
        <Button variant="outline" className="w-full sm:w-auto" onClick={onAdd}>
          <Receipt className="size-4" strokeWidth={1.5} />
          Registrar gasto
        </Button>
      )}
    </section>
  );
}

function FinishedCard({ route }: { route: DeliveryRoute }) {
  const settled = route.route?.settledAt;
  const toReturn = loadSheet(stopsToReturn(route.stops));
  const failed = workStops(route.stops).filter((s) => s.status === 'no_entregada');
  return (
    <section className={cn(DETAIL_CARD_CLASS, 'space-y-4 p-4 sm:p-5 print:hidden')}>
      <div>
        <h2 className="text-text-primary text-sm font-semibold">
          {settled ? 'Ruta liquidada' : 'Ruta terminada'}
        </h2>
        <p className="text-text-tertiary text-xs tabular-nums">
          {route.route?.finishedAt && `Regresó ${formatDateTime(route.route.finishedAt)}`}
          {settled && route.route?.settledBy && ` · liquidó ${route.route.settledBy}`}
        </p>
      </div>
      {settled && (
        <p className="text-text-primary text-sm tabular-nums">
          Entregó {formatCurrency(route.route?.cashCounted ?? 0)} en efectivo
          {route.route?.cashDifference
            ? route.route.cashDifference < 0
              ? ` · faltaron ${formatCurrency(-route.route.cashDifference)}, quedan a tu cargo`
              : ` · sobraron ${formatCurrency(route.route.cashDifference)}`
            : ' · cuadró'}
        </p>
      )}
      {toReturn.length > 0 && (
        <div>
          <h3 className="text-text-secondary text-xs font-semibold">Regresa a la bodega</h3>
          <ul className="mt-1 text-sm">
            {toReturn.map((item) => (
              <li key={item.key} className="flex justify-between gap-3 py-0.5">
                <span className="text-text-primary">
                  {item.productName} · {item.presentationName}
                </span>
                <span className="text-text-primary font-semibold tabular-nums">
                  {formatQty(item.qty)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {failed.length > 0 && (
        <div>
          <h3 className="text-text-secondary text-xs font-semibold">
            No entregadas · {failed.length}
          </h3>
          <ul className="mt-1 space-y-1 text-sm">
            {failed.map((s) => (
              <li key={s.saleId} className="flex flex-wrap justify-between gap-x-3">
                <span className="text-text-primary">{s.customer.name}</span>
                <span className="text-danger-text text-xs">
                  {s.failedReason ? FAILED_REASON_LABEL[s.failedReason] : 'Sin motivo'}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-text-tertiary mt-1 text-xs">La oficina las reprograma.</p>
        </div>
      )}
    </section>
  );
}
