'use client';

/**
 * «Mi ruta» · M1 móvil del conductor (sin desviarse del kit: toolbar, cards
 * nivel 3 y una primaria). De arriba abajo:
 *   1. La camioneta, su avance y lo cobrado.
 *   2. Antes de salir, la hoja de carga como checklist; en ruta, la
 *      siguiente parada con Navegar · Llamar · WhatsApp.
 *   3. Las paradas en su orden (lista o mapa), con «Ordenar por cercanía» y
 *      «Navegar la ruta».
 * Abajo, fija en el celular, la acción que sigue: Iniciar ruta → Voy en
 * camino → Entregar → Terminar ruta.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  CircleCheck,
  Flag,
  ListOrdered,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Phone,
  Play,
  Route as RouteIcon,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';

import { LoadSheetCard } from '@/components/deliveries/LoadSheetCard';
import {
  DayNav,
  DeliveryMapLazy,
  RouteStagePill,
  StopNumber,
  VehicleAvatar,
} from '@/components/deliveries/parts';
import type { StopPermissions } from '@/components/deliveries/StopSheet';
import { StopList } from '@/components/deliveries/StopList';
import { useStopFlows } from '@/components/deliveries/useStopFlows';
import { EmptyState } from '@/components/patterns/EmptyState';
import { useClaimMobileBar } from '@/components/shell/MobileTabBar';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { DETAIL_CARD_CLASS, Meter } from '@/components/shared/DetailCard';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { finishRouteAction, setRouteOrderAction, startRouteAction } from '@/lib/deliveries/actions';
import {
  collectedTotal,
  collectLabel,
  dayLabel,
  linesSummary,
  navigationUrl,
  nearestOrder,
  nextStop,
  onTheWayMessage,
  pendingToCollect,
  routeNavigationUrl,
  routeProgress,
  routeStage,
  stopsToLoad,
  stopsToReturn,
  loadSheet,
  vehicleDescription,
  whatsappUrl,
  workStops,
  formatQty,
  type DeliveryBoard,
  type DeliveryRoute,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import type { Coordinates } from '@/lib/locations/model';
import { formatCurrency, formatDateTime } from '@/lib/i18n/formatters';
import { currentPosition } from '@/lib/utils/geolocation';
import { cn } from '@/lib/utils';

export function MyRouteView({
  board,
  routes,
  permissions,
}: {
  board: DeliveryBoard;
  /** Las rutas que maneja el usuario ese día (normalmente una). */
  routes: DeliveryRoute[];
  permissions: StopPermissions;
}) {
  // Mi ruta manda en el borde de abajo: la barra de navegación se retira.
  useClaimMobileBar();
  const [vehicleParam, setVehicleParam] = useShallowSearchParam('camioneta');
  const [navigating, setNavigating] = React.useState(false);
  const route = routes.find((r) => r.vehicle.id === vehicleParam) ?? routes[0] ?? null;

  if (!route) {
    return (
      <div className="space-y-4">
        <DayNav date={board.date} today={board.today} onNavigate={setNavigating} />
        <div className={cn(DETAIL_CARD_CLASS, navigating && 'opacity-60')}>
          <EmptyState
            className="min-h-[320px]"
            icon={<Truck size={24} strokeWidth={1.5} />}
            title={`Sin ruta ${dayLabel(board.date, board.today) === 'Hoy' ? 'hoy' : 'ese día'}`}
            description="Cuando la oficina te asigne una camioneta con entregas, aquí aparecen tus paradas."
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
  navigating,
  onNavigating,
  onVehicle,
}: {
  board: DeliveryBoard;
  route: DeliveryRoute;
  routes: DeliveryRoute[];
  permissions: StopPermissions;
  navigating: boolean;
  onNavigating: (pending: boolean) => void;
  onVehicle: (id: string) => void;
}) {
  const router = useRouter();
  const flows = useStopFlows({ board, permissions });
  const [vista, setVista] = useShallowSearchParam('vista');
  const [me, setMe] = React.useState<Coordinates | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [loaded, setLoaded] = React.useState({ complete: false, checked: 0, total: 0 });
  const [confirmFinish, setConfirmFinish] = React.useState(false);

  const isToday = board.date === board.today;
  const stage = routeStage(route);
  const work = workStops(route.stops);
  const stale = route.stops.filter((s) => s.toReschedule);
  const progress = routeProgress(route.stops);
  const next = nextStop(work);
  const toLoad = stopsToLoad(route.stops);
  const showMap = vista === 'mapa';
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

  return (
    <div className={cn('space-y-4 pb-24 sm:pb-0', navigating && 'opacity-60')}>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <DayNav date={board.date} today={board.today} onNavigate={onNavigating} />
        {routes.length > 1 && (
          <SegmentedControl
            aria-label="Camioneta"
            className="w-max"
            options={routes.map((r) => ({ value: r.vehicle.id, label: r.vehicle.name }))}
            value={route.vehicle.id}
            onChange={onVehicle}
          />
        )}
      </div>

      <section className={cn(DETAIL_CARD_CLASS, 'space-y-4 p-4 sm:p-5 print:hidden')}>
        <div className="flex items-start gap-3">
          <VehicleAvatar vehicle={route.vehicle} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-text-primary text-base font-semibold">{route.vehicle.name}</h2>
              <RouteStagePill stage={stage} />
            </div>
            <p className="text-text-tertiary truncate text-xs">
              {[vehicleDescription(route.vehicle), dayLabel(board.date, board.today)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {primary && (
            <Button
              className="hidden md:inline-flex"
              disabled={primaryBusy}
              onClick={primary.onClick}
            >
              <primary.icon className="size-4" strokeWidth={1.5} />
              {primaryBusy ? 'Guardando…' : primary.label}
            </Button>
          )}
        </div>
        <Meter
          label="Entregadas"
          value={`${progress.delivered} de ${progress.total}`}
          pct={progress.total ? (progress.delivered / progress.total) * 100 : 0}
          tone="success"
          sub={[
            progress.pending + progress.inTransit > 0 &&
              `${progress.pending + progress.inTransit} por entregar`,
            progress.failed > 0 && `${progress.failed} no entregadas`,
            progress.late > 0 && `${progress.late} atrasadas`,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <dl className="grid grid-cols-3 gap-2">
          <Stat label="Cobrado" value={formatCurrency(collectedTotal(route.collected))} />
          <Stat label="Efectivo" value={formatCurrency(route.collected.efectivo)} />
          <Stat
            label="Por cobrar"
            value={formatCurrency(pendingToCollect(route.stops))}
            tone={pendingToCollect(route.stops) > 0 ? 'warning' : undefined}
          />
        </dl>
      </section>

      {stage === 'sin_salir' && toLoad.length > 0 && (
        <LoadSheetCard
          stops={toLoad}
          title="Hoja de carga"
          subtitle={`${toLoad.length} ${toLoad.length === 1 ? 'entrega' : 'entregas'} · palomea lo que subes a la camioneta`}
          checklistKey={isToday ? `la-yema:carga:${board.date}:${route.vehicle.id}` : undefined}
          onCompleteChange={onLoaded}
        />
      )}
      {stage === 'sin_salir' &&
        isToday &&
        toLoad.length > 0 &&
        !loaded.complete &&
        loaded.total > 0 && (
          <p className="text-text-tertiary -mt-2 text-xs print:hidden">
            Faltan {loaded.total - loaded.checked} por palomear. Puedes salir igual si ya subiste
            todo.
          </p>
        )}

      {stage === 'en_ruta' && next && (
        <NextStopCard
          stop={next}
          number={route.stops.indexOf(next) + 1}
          driverName={route.driver?.name ?? null}
          onOpen={() => flows.openStop(next.saleId)}
          onFail={permissions.canMark ? () => flows.handlers.onFail(next) : undefined}
        />
      )}

      {(stage === 'terminada' || stage === 'liquidada') && <FinishedCard route={route} />}

      <section className={cn(DETAIL_CARD_CLASS, 'overflow-hidden print:hidden')}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3 sm:px-5">
          <h2 className="text-text-primary text-sm font-semibold">Paradas · {work.length}</h2>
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

        {work.length === 0 ? (
          <EmptyState
            className="border-border-subtle min-h-[220px] border-t"
            icon={<PackageCheck size={24} strokeWidth={1.5} />}
            title="Sin paradas"
            description="Las ventas a domicilio de esta camioneta aparecen aquí."
          />
        ) : showMap ? (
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
                {route.stops.length - mapStops.length} sin ubicación en el mapa: están en la lista.
              </p>
            )}
          </div>
        ) : (
          <div className="border-border-subtle border-t">
            <StopList
              stops={work}
              selectedId={flows.selectedId}
              onSelect={flows.openStop}
              numberOf={(s) => route.stops.indexOf(s) + 1}
            />
          </div>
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
              numberOf={(s) => route.stops.indexOf(s) + 1}
            />
          </div>
        )}
      </section>

      {primary && (
        <div className="bg-background border-border-subtle fixed inset-x-0 bottom-0 z-40 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden print:hidden">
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
          const done = await run(() => finishRouteAction(key), 'Ruta terminada');
          if (done) setConfirmFinish(false);
        }}
      />

      {flows.element}
    </div>
  );
}

function shortName(stop: DeliveryStop): string {
  const name = stop.customer.name;
  return name.length > 22 ? `${name.slice(0, 20)}…` : name;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warning' }) {
  return (
    <div className="bg-bg-base rounded-2xl px-3 py-2">
      <dt className="text-text-tertiary text-xs">{label}</dt>
      <dd
        className={cn(
          'truncate text-sm font-semibold tabular-nums',
          tone === 'warning' ? 'text-warning-text' : 'text-text-primary',
        )}
      >
        {value}
      </dd>
    </div>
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
  const whatsapp = whatsappUrl(stop.customer.phone, onTheWayMessage(stop, driverName));
  return (
    <section
      className={cn(DETAIL_CARD_CLASS, 'space-y-3 p-4 sm:p-5 print:hidden')}
      aria-label="Siguiente parada"
    >
      <p className="text-text-secondary text-xs font-semibold">
        {stop.status === 'en_camino' ? 'Vas en camino a' : 'Siguiente parada'}
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="focus-visible:shadow-focus flex w-full cursor-pointer items-start gap-3 rounded-sm text-left outline-none"
      >
        <StopNumber n={number} status={stop.status} />
        <span className="min-w-0 flex-1">
          <span className="text-text-primary block text-base font-semibold">
            {stop.customer.name}
          </span>
          <span className="text-text-secondary block text-sm">
            {stop.address ?? 'Sin dirección'}
            {stop.references && <span className="text-text-tertiary"> · {stop.references}</span>}
          </span>
          <span className="text-text-tertiary mt-1 block text-xs">{linesSummary(stop.lines)}</span>
        </span>
        <span
          className={cn(
            'shrink-0 text-sm font-semibold tabular-nums',
            stop.balance > 0 ? 'text-warning-text' : 'text-text-secondary',
          )}
        >
          {collectLabel(stop)}
        </span>
      </button>
      <div className="grid grid-cols-3 gap-2">
        <QuickLink href={nav} icon={Navigation} label="Navegar" external />
        <QuickLink
          href={stop.customer.phone ? `tel:${stop.customer.phone}` : null}
          icon={Phone}
          label="Llamar"
        />
        <QuickLink href={whatsapp} icon={MessageCircle} label="WhatsApp" external />
      </div>
      {onFail && (
        <button
          type="button"
          onClick={onFail}
          className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm text-sm underline-offset-2 outline-none hover:underline"
        >
          No se pudo entregar
        </button>
      )}
    </section>
  );
}

function QuickLink({
  href,
  icon: Icon,
  label,
  external = false,
}: {
  href: string | null;
  icon: typeof Phone;
  label: string;
  external?: boolean;
}) {
  const cls =
    'border-border-subtle flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors duration-150 outline-none focus-visible:shadow-focus';
  if (!href) {
    return (
      <span className={cn(cls, 'text-text-disabled')} aria-disabled>
        <Icon className="size-4" strokeWidth={1.5} />
        {label}
      </span>
    );
  }
  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
      className={cn(cls, 'text-text-primary hover:bg-row-hover cursor-pointer')}
    >
      <Icon className="size-4" strokeWidth={1.5} />
      {label}
    </a>
  );
}

function FinishedCard({ route }: { route: DeliveryRoute }) {
  const settled = route.route?.settledAt;
  const toReturn = loadSheet(stopsToReturn(route.stops));
  return (
    <section className={cn(DETAIL_CARD_CLASS, 'space-y-3 p-4 sm:p-5 print:hidden')}>
      <div>
        <h2 className="text-text-primary text-sm font-semibold">
          {settled ? 'Ruta liquidada' : 'Ruta terminada'}
        </h2>
        <p className="text-text-tertiary text-xs tabular-nums">
          {route.route?.finishedAt && `Regresó ${formatDateTime(route.route.finishedAt)}`}
          {settled && route.route?.settledBy && ` · liquidó ${route.route.settledBy}`}
        </p>
      </div>
      {settled ? (
        <p className="text-text-primary text-sm tabular-nums">
          Entregó {formatCurrency(route.route?.cashCounted ?? 0)} en efectivo
          {route.route?.cashDifference
            ? route.route.cashDifference < 0
              ? ` · faltaron ${formatCurrency(-route.route.cashDifference)}`
              : ` · sobraron ${formatCurrency(route.route.cashDifference)}`
            : ' · cuadró'}
        </p>
      ) : (
        <p className="text-text-primary text-sm tabular-nums">
          Entrega en la oficina {formatCurrency(route.collected.efectivo)} en efectivo.
        </p>
      )}
      {toReturn.length > 0 && (
        <div>
          <p className="text-text-secondary text-xs font-semibold">Regresa a la bodega</p>
          <ul className="text-sm">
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
    </section>
  );
}
