'use client';

/**
 * Por asignar (tab de Entregas, 0034) · M1 tipo buzón. Al crear un pedido a
 * domicilio solo se elige el día (Alex 04/11/2026); aquí la oficina le asigna
 * quién lo entrega.
 *   · «Sin repartidor»: los pedidos que esperan, agrupados por día (atrasados,
 *     hoy, mañana…). Se eligen con la casilla —uno, varios o todos los de un
 *     día— y «Asignar N» abre el M8 para elegir el repartidor (cada camioneta
 *     con su conductor de ese día y cuántas paradas ya lleva) y, si hace
 *     falta, otro día.
 *   · «Asignados»: los que ya tienen repartidor y todavía no salen, para
 *     cambiarlo o regresarlos al buzón.
 * Con `entregas.ver` se consulta; asignar pide `entregas.despachar`. Lo
 * asignado aparece en el Tablero y en «Mi ruta» de su repartidor.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Inbox, MoreHorizontal, Truck, UserRound } from 'lucide-react';
import { toast } from 'sonner';

import { VehicleAvatar } from '@/components/deliveries/parts';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { TableFooter } from '@/components/shared/DetailPanel';
import { FilterSelect } from '@/components/shared/FilterSelect';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/StepCard';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { NajaModal } from '@/components/ui/naja-modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { searchable, phoneDigits } from '@/lib/customers/phone';
import { assignDeliveriesAction } from '@/lib/deliveries/actions';
import {
  dayLabel,
  driverOnDay,
  formatQty,
  inboxBalance,
  inboxCollectLabel,
  routeFinishedOn,
  type DeliveryInbox,
  type DriverOption,
  type InboxOrder,
} from '@/lib/deliveries/model';
import { formatCurrency, formatWeekdayDate } from '@/lib/i18n/formatters';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import { cn } from '@/lib/utils';

type View = 'sin' | 'asignados';

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function plusDays(iso: string, days: number): string {
  return toIsoDate(addDays(parseIsoDate(iso), days));
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** «Atrasados», «Hoy · miércoles 04/11/2026», «Mañana · jueves …» o el día. */
function groupLabel(key: string, today: string): string {
  if (key === 'late') return 'Atrasados';
  const day = dayLabel(key, today);
  const full = capitalize(formatWeekdayDate(key));
  return day === 'Hoy' || day === 'Mañana' ? `${day} · ${formatWeekdayDate(key)}` : full;
}

function linesText(o: InboxOrder): string {
  return o.lines
    .map((l) => `${formatQty(l.qty)} ${l.presentationName} ${l.productName}`)
    .join(' · ');
}

function searchText(o: InboxOrder): string {
  return [o.customer.name, o.folio, o.address, o.zone?.name, phoneDigits(o.customer.phone)]
    .filter(Boolean)
    .join(' ');
}

export function DeliveryInboxView({
  inbox,
  canDispatch,
  drivers = [],
}: {
  inbox: DeliveryInbox;
  canDispatch: boolean;
  /** Quien puede manejar (con su rol): avisa si el conductor no es repartidor. */
  drivers?: DriverOption[];
}) {
  const router = useRouter();
  const [viewParam, setViewParam] = useShallowSearchParam('asignacion');
  const [q, setQ] = useShallowSearchParam('q');
  const [zoneParam, setZoneParam] = useShallowSearchParam('zona');
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [assigning, setAssigning] = React.useState<InboxOrder[] | null>(null);

  const view: View = viewParam === 'asignados' ? 'asignados' : 'sin';
  const today = inbox.today;
  const unassigned = inbox.orders.filter((o) => !o.vehicle);
  const assigned = inbox.orders.filter((o) => o.vehicle && o.status === 'por_entregar');
  const base = view === 'sin' ? unassigned : assigned;
  const zones = [
    ...new Map(base.flatMap((o) => (o.zone ? [[o.zone.id, o.zone]] : []))).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const zone = zones.find((z) => z.id === zoneParam) ?? null;
  const needle = searchable((q ?? '').trim());
  const shown = base.filter(
    (o) =>
      (!zone || o.zone?.id === zone.id) && (!needle || searchable(searchText(o)).includes(needle)),
  );
  const filtering = Boolean(zone || needle);

  const groups = [
    ...shown.reduce((map, o) => {
      const key = o.deliveryDate < today ? 'late' : o.deliveryDate;
      map.set(key, [...(map.get(key) ?? []), o]);
      return map;
    }, new Map<string, InboxOrder[]>()),
  ].sort(([a], [b]) => (a === 'late' ? -1 : b === 'late' ? 1 : a.localeCompare(b)));

  // La selección solo guarda lo que sigue a la vista.
  const shownIds = new Set(shown.map((o) => o.saleId));
  const picked = [...selected].filter((id) => shownIds.has(id));
  const pickedOrders = shown.filter((o) => picked.includes(o.saleId));
  const toCollect = shown.reduce(
    (sum, o) => sum + (o.pendingPayment || o.paymentMethod !== 'credito' ? inboxBalance(o) : 0),
    0,
  );

  function toggle(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <div className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 ease-out motion-reduce:animate-none">
      <section className={cn(DETAIL_CARD_CLASS, 'flex flex-col overflow-hidden')}>
        <TableToolbar
          title={view === 'sin' ? 'Pedidos por asignar' : 'Pedidos asignados'}
          action={
            canDispatch && picked.length > 0 ? (
              <Button size="sm" onClick={() => setAssigning(pickedOrders)}>
                <UserRound className="size-3.5" strokeWidth={1.5} />
                {view === 'sin' ? 'Asignar' : 'Cambiar repartidor'} · {picked.length}
              </Button>
            ) : undefined
          }
          search={{
            value: q ?? '',
            onChange: (v) => setQ(v, { replace: true }),
            placeholder: 'Cliente, folio o dirección…',
            ariaLabel: 'Buscar pedidos',
          }}
          views={
            <SegmentedControl
              variant="glass"
              aria-label="Qué pedidos ver"
              className="w-full sm:w-80"
              options={[
                { value: 'sin', label: 'Sin asignar' },
                { value: 'asignados', label: 'Asignados' },
              ]}
              value={view}
              onChange={(v) => {
                setSelected(new Set());
                setViewParam(v === 'sin' ? null : v, { replace: true });
              }}
            />
          }
          filters={
            zones.length > 0 ? (
              <FilterSelect
                label="Zona"
                allLabel="Todas las zonas"
                options={zones.map((z) => ({ value: z.id, label: z.name }))}
                value={zone?.id}
                onChange={(v) => setZoneParam(v ?? null)}
              />
            ) : undefined
          }
          applied={[
            { key: 'zona', label: 'Zona', text: zone?.name, clear: () => setZoneParam(null) },
          ]}
          hint={
            view === 'sin'
              ? canDispatch
                ? 'Elige los pedidos (uno, varios o todo un día) y asígnales quién los entrega. Después aparecen en el Tablero y en la ruta del repartidor.'
                : 'Los pedidos a domicilio que esperan repartidor. Los asigna quien despacha las entregas.'
              : 'Ya tienen repartidor y todavía no salen: cámbialo o regrésalos al buzón.'
          }
        />

        {groups.length === 0 ? (
          <EmptyState
            className="min-h-[300px]"
            icon={<Inbox size={24} strokeWidth={1.5} />}
            title={
              filtering
                ? 'Nada con estos filtros'
                : view === 'sin'
                  ? 'Todo tiene repartidor'
                  : 'Nada asignado por salir'
            }
            description={
              filtering
                ? 'Quita un filtro o cambia la búsqueda.'
                : view === 'sin'
                  ? 'Los pedidos a domicilio nuevos llegan aquí con su día para que les asignes quién los entrega.'
                  : 'Cuando asignes pedidos aparecen aquí hasta que salgan a entregarse.'
            }
          />
        ) : (
          groups.map(([key, orders]) => {
            const ids = orders.map((o) => o.saleId);
            const allPicked = ids.every((id) => picked.includes(id));
            const somePicked = !allPicked && ids.some((id) => picked.includes(id));
            return (
              <section key={key} aria-label={groupLabel(key, today)}>
                <header className="bg-bg-base border-border-subtle flex items-center gap-3 border-b px-4 py-2">
                  {canDispatch && (
                    <Checkbox
                      checked={allPicked ? true : somePicked ? 'indeterminate' : false}
                      onCheckedChange={(v) => toggle(ids, v === true)}
                      aria-label={`Elegir todos: ${groupLabel(key, today)}`}
                    />
                  )}
                  <p
                    className={cn(
                      'text-sm font-semibold',
                      key === 'late' ? 'text-destructive' : 'text-foreground',
                    )}
                  >
                    {groupLabel(key, today)}
                  </p>
                  <p className="text-muted-foreground ml-auto text-xs tabular-nums">
                    {plural(orders.length, 'pedido', 'pedidos')}
                  </p>
                </header>
                <ul>
                  {orders.map((o) => (
                    <InboxRow
                      key={o.saleId}
                      order={o}
                      today={today}
                      showDriver={view === 'asignados'}
                      canDispatch={canDispatch}
                      checked={picked.includes(o.saleId)}
                      onCheck={(on) => toggle([o.saleId], on)}
                      onAssign={() => setAssigning([o])}
                    />
                  ))}
                </ul>
              </section>
            );
          })
        )}

        {shown.length > 0 && (
          <TableFooter>
            <span>
              {plural(shown.length, 'pedido', 'pedidos')}
              {picked.length > 0 && ` · ${picked.length} elegidos`}
            </span>
            {toCollect > 0 && (
              <span className="tabular-nums">
                {formatCurrency(toCollect)} por cobrar al entregar
              </span>
            )}
          </TableFooter>
        )}
      </section>

      <AssignModal
        orders={assigning}
        inbox={inbox}
        drivers={drivers}
        onOpenChange={(open) => !open && setAssigning(null)}
        onDone={(ids) => {
          toggle(ids, false);
          setAssigning(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function InboxRow({
  order: o,
  today,
  showDriver,
  canDispatch,
  checked,
  onCheck,
  onAssign,
}: {
  order: InboxOrder;
  today: string;
  showDriver: boolean;
  canDispatch: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onAssign: () => void;
}) {
  const late = o.deliveryDate < today;
  return (
    <li
      className={cn(
        'border-border-subtle relative flex items-start gap-3 border-b px-4 py-3 transition-colors duration-150 last:border-0',
        checked ? 'bg-bg-elevated' : 'hover:bg-row-hover',
        canDispatch && 'cursor-pointer',
      )}
      onClick={canDispatch ? () => onCheck(!checked) : undefined}
    >
      {canDispatch && (
        <Checkbox
          checked={checked}
          onCheckedChange={(v) => onCheck(v === true)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Elegir ${o.customer.name} · ${o.folio}`}
          className="mt-0.5"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-foreground truncate text-sm font-semibold">{o.customer.name}</span>
          <span className="text-muted-foreground text-xs tabular-nums">{o.folio}</span>
          {late && (
            <span className="text-destructive text-xs tabular-nums">
              era para el {dayLabel(o.deliveryDate, today).toLowerCase()}
            </span>
          )}
        </p>
        <p className="text-soft-foreground truncate text-xs">
          {o.address ?? 'Sin dirección'}
          {o.zone && ` · ${o.zone.name}`}
        </p>
        <p className="text-muted-foreground truncate text-xs">{linesText(o)}</p>
        {showDriver && o.vehicle && (
          <p className="text-soft-foreground mt-0.5 flex items-center gap-1 text-xs">
            <Truck className="size-3" strokeWidth={1.5} aria-hidden />
            {o.driver ? `${o.driver} · ${o.vehicle.name}` : `${o.vehicle.name} · sin conductor`}
          </p>
        )}
        <p className="text-foreground mt-0.5 text-xs tabular-nums sm:hidden">
          {inboxCollectLabel(o)}
        </p>
      </div>
      <p className="text-foreground hidden shrink-0 text-right text-sm tabular-nums sm:block">
        {inboxCollectLabel(o)}
      </p>
      <div
        className="flex shrink-0 items-center gap-1"
        onClick={(e) => e.stopPropagation()}
        role="presentation"
      >
        {canDispatch && (
          <Button variant="outline" size="sm" onClick={onAssign}>
            {o.vehicle ? 'Cambiar' : 'Asignar'}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Más acciones de ${o.folio}`}>
              <MoreHorizontal className="size-4" strokeWidth={1.5} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem asChild>
              <Link href={`/pedidos?ver=${o.saleId}` as Route}>Ver el pedido</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Asignar repartidor (M8)
// ---------------------------------------------------------------------------

const KEEP = 'keep';
const NONE = 'none';

function AssignModal({
  orders,
  inbox,
  drivers,
  onOpenChange,
  onDone,
}: {
  /** null = cerrado. */
  orders: InboxOrder[] | null;
  inbox: DeliveryInbox;
  drivers: DriverOption[];
  onOpenChange: (open: boolean) => void;
  onDone: (ids: string[]) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [label, setLabel] = React.useState('Asignar');
  const count = orders?.length ?? 0;
  const allAssigned = Boolean(orders?.every((o) => o.vehicle));
  const dates = [...new Set((orders ?? []).map((o) => o.deliveryDate))];
  const description = orders
    ? count === 1
      ? `${orders[0]!.customer.name} · ${orders[0]!.folio} · ${dayLabel(orders[0]!.deliveryDate, inbox.today).toLowerCase()}`
      : `${count} pedidos · ${dates.length === 1 ? dayLabel(dates[0]!, inbox.today).toLowerCase() : 'días distintos'}`
    : undefined;
  return (
    <NajaModal
      open={orders !== null}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={UserRound}
      title={allAssigned ? 'Cambiar repartidor' : 'Asignar repartidor'}
      description={description}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" form="assign-delivery-form" disabled={busy}>
            {busy ? 'Guardando…' : label}
          </Button>
        </>
      }
    >
      {orders && (
        <AssignForm
          key={orders.map((o) => o.saleId).join()}
          orders={orders}
          inbox={inbox}
          drivers={drivers}
          allAssigned={allAssigned}
          onBusy={setBusy}
          onLabel={setLabel}
          onDone={onDone}
        />
      )}
    </NajaModal>
  );
}

function AssignForm({
  orders,
  inbox,
  drivers,
  allAssigned,
  onBusy,
  onLabel,
  onDone,
}: {
  orders: InboxOrder[];
  inbox: DeliveryInbox;
  drivers: DriverOption[];
  allAssigned: boolean;
  onBusy: (busy: boolean) => void;
  /** El texto de la primaria del pie nombra a quién se asigna. */
  onLabel: (label: string) => void;
  onDone: (ids: string[]) => void;
}) {
  const today = inbox.today;
  const tomorrow = plusDays(today, 1);
  const dateId = React.useId();
  const single = orders.length === 1 ? orders[0]! : null;
  const [vehicleId, setVehicleId] = React.useState<string>(
    () => (single?.vehicle ? single.vehicle.id : '') || '',
  );
  const [dayChoice, setDayChoice] = React.useState<string>(KEEP);
  const [otherDate, setOtherDate] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const newDate =
    dayChoice === KEEP
      ? null
      : dayChoice === 'hoy'
        ? today
        : dayChoice === 'manana'
          ? tomorrow
          : otherDate || null;
  // El día con el que se cuentan las paradas y el conductor: el nuevo o el de
  // los pedidos si todos comparten uno (los atrasados salen hoy).
  const dates = [...new Set(orders.map((o) => (o.deliveryDate < today ? today : o.deliveryDate)))];
  const day = newDate ?? (dates.length === 1 ? dates[0]! : null);
  const ids = orders.map((o) => o.saleId);

  const options = inbox.vehicles.map((v) => {
    const driver = day ? driverOnDay(inbox, v, day) : (v.driver?.name ?? null);
    const stops = day
      ? inbox.orders.filter(
          (o) =>
            o.vehicle?.id === v.id &&
            (o.deliveryDate < today ? today : o.deliveryDate) === day &&
            !ids.includes(o.saleId),
        ).length
      : null;
    const finished = day ? routeFinishedOn(inbox, v.id, day) : false;
    // La ruta del día solo trae el nombre: se busca por nombre (un aviso, no una regla).
    const notDriver = driver
      ? drivers.some((d) => d.name === driver && !d.isDriver) &&
        !drivers.some((d) => d.name === driver && d.isDriver)
      : false;
    return { vehicle: v, driver, stops, finished, notDriver };
  });
  const chosen = options.find((o) => o.vehicle.id === vehicleId);
  const label =
    vehicleId === NONE
      ? 'Regresar a Por asignar'
      : chosen
        ? `Asignar a ${chosen.driver ?? chosen.vehicle.name}`
        : 'Asignar';
  React.useEffect(() => onLabel(label), [label, onLabel]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!vehicleId) {
      setError('Elige quién lo entrega.');
      return;
    }
    if (dayChoice === 'otro' && !otherDate) {
      setError('Elige el día.');
      return;
    }
    onBusy(true);
    const res = await assignDeliveriesAction({
      saleIds: ids,
      vehicleId: vehicleId === NONE ? null : vehicleId,
      date: newDate ?? undefined,
    });
    onBusy(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    const n = res.data.assigned;
    toast.success(
      vehicleId === NONE
        ? `${plural(n, 'pedido regresó', 'pedidos regresaron')} a Por asignar`
        : `${plural(n, 'pedido asignado', 'pedidos asignados')} a ${res.data.driver ?? res.data.vehicle}${res.data.driver && res.data.vehicle ? ` · ${res.data.vehicle}` : ''}`,
    );
    onDone(ids);
  }

  return (
    <form id="assign-delivery-form" onSubmit={submit} noValidate className="space-y-4">
      <Field label="¿Quién lo entrega?" required error={error && !vehicleId ? error : undefined}>
        <div className="grid gap-2" role="radiogroup" aria-label="Quién lo entrega">
          {options.map((o) => (
            <AssignOption
              key={o.vehicle.id}
              active={vehicleId === o.vehicle.id}
              disabled={o.finished}
              onSelect={() => {
                setVehicleId(o.vehicle.id);
                setError(undefined);
              }}
              lead={<VehicleAvatar vehicle={o.vehicle} size="sm" />}
              title={o.driver ?? o.vehicle.name}
              description={[
                o.driver ? o.vehicle.name : 'Sin conductor asignado: nadie lo verá en Mi ruta',
                o.notDriver ? 'no es repartidor: ningún repartidor lo verá en Mi ruta' : null,
                o.finished
                  ? 'ya terminó su ruta ese día'
                  : o.stops !== null
                    ? o.stops === 0
                      ? 'sin paradas ese día'
                      : `${plural(o.stops, 'parada', 'paradas')} ese día`
                    : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ))}
          {allAssigned && (
            <AssignOption
              active={vehicleId === NONE}
              onSelect={() => {
                setVehicleId(NONE);
                setError(undefined);
              }}
              title="Quitar repartidor"
              description="Regresa a Por asignar"
            />
          )}
        </div>
        {inbox.vehicles.length === 0 && (
          <p className="text-soft-foreground text-xs">
            Da de alta las camionetas y su conductor en Entregas › Vehículos.
          </p>
        )}
      </Field>

      <Field
        label="¿Qué día?"
        error={error && vehicleId ? error : undefined}
        hint={
          newDate
            ? capitalize(formatWeekdayDate(newDate))
            : dates.length === 1
              ? `Se queda ${dayLabel(dates[0]!, today).toLowerCase() === 'hoy' ? 'hoy' : `el ${formatWeekdayDate(dates[0]!)}`}`
              : 'Cada pedido conserva su día'
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Qué día">
            {[
              { value: KEEP, label: 'Sin cambiar' },
              { value: 'hoy', label: 'Hoy' },
              { value: 'manana', label: 'Mañana' },
              { value: 'otro', label: 'Otro día' },
            ].map((d) => (
              <button
                key={d.value}
                type="button"
                role="radio"
                aria-checked={dayChoice === d.value}
                onClick={() => {
                  setDayChoice(d.value);
                  setError(undefined);
                }}
                className={cn(
                  'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none',
                  dayChoice === d.value ? CHIP_ACTIVE : CHIP_IDLE,
                )}
              >
                {d.label}
              </button>
            ))}
          </div>
          {dayChoice === 'otro' && (
            <DatePicker
              id={dateId}
              value={otherDate}
              min={today}
              onChange={(next) => {
                setOtherDate(next);
                setError(undefined);
              }}
              className="w-44"
            />
          )}
        </div>
      </Field>

      <ActionErrorAlert state={alert} />
    </form>
  );
}

function AssignOption({
  active,
  disabled = false,
  onSelect,
  lead,
  title,
  description,
}: {
  active: boolean;
  disabled?: boolean;
  onSelect: () => void;
  lead?: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'focus-visible:border-ring/50 focus-visible:shadow-focus flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-150 outline-none',
        active ? CHIP_ACTIVE : CHIP_IDLE,
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-full border',
          active ? 'border-foreground' : 'border-border-strong',
        )}
      >
        {active && <span className="bg-foreground size-2 rounded-full" />}
      </span>
      {lead}
      <span className="min-w-0">
        <span className="text-foreground block truncate text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground block truncate text-xs">{description}</span>
      </span>
    </button>
  );
}
