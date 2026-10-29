'use client';

/**
 * Detalle de una parada: a quién y dónde, cómo llegar (Google Maps, Waze),
 * llamar o escribir por WhatsApp, qué lleva, cuánto cobrar, la prueba de
 * entrega y el historial. El mismo contenido va en tres envolturas:
 *   · `StopMapCard` — Tablero en escritorio: tarjeta encima del mapa, con el
 *     pin de la parada marcado (como la ficha de Ubicaciones).
 *   · `StopScreen` — celular (Tablero y Mi ruta): la ficha ES la pantalla, con
 *     «Volver», el botón atrás y deslizar a la derecha para cerrar (M2/M3).
 *   · `StopSheet` — Mi ruta en escritorio: cajón a la derecha.
 *
 * Dos modos: `driver` para quien maneja la camioneta ese día (Voy en camino →
 * Entregar, con «No se pudo» a la vista) y `office` para la oficina, cuya
 * acción es «Marcar entregada ⌄» con el resto en el menú.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CircleCheck,
  CircleX,
  FileText,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Truck,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';

import { StopNumber, StopStatus } from '@/components/deliveries/parts';
import { useClaimMobileBar } from '@/components/shell/MobileTabBar';
import {
  DetailPanelFrame,
  PanelHero,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { useSwipeToDismiss } from '@/components/shared/useSwipeToDismiss';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  collectLabel,
  collectsOnDelivery,
  EVENT_LABEL,
  FAILED_REASON_LABEL,
  formatQty,
  isFailedReason,
  navigationUrl,
  onTheWayMessage,
  wazeUrl,
  whatsappUrl,
  type DeliveryEvent,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import { formatPhone } from '@/lib/customers/phone';
import { MONEY_METHOD_LABEL } from '@/lib/finance/money';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';

export type StopPermissions = {
  canMark: boolean;
  canCollect: boolean;
  canDispatch: boolean;
  canSeeSale: boolean;
};

export type StopHandlers = {
  onOnTheWay: (stop: DeliveryStop) => void;
  onDeliver: (stop: DeliveryStop) => void;
  onFail: (stop: DeliveryStop) => void;
  onCollect: (stop: DeliveryStop) => void;
  onReschedule: (stop: DeliveryStop) => void;
  /** Regresa a «por entregar» (ya no voy, volver a intentar, deshacer entrega). */
  onReset: (stop: DeliveryStop) => void;
};

/** `driver`: quien maneja esa camioneta ese día. `office`: la oficina. */
export type StopMode = 'driver' | 'office';

type StopDetailProps = {
  stop: DeliveryStop;
  number: number | null;
  driverName: string | null;
  mode: StopMode;
  permissions: StopPermissions;
  handlers: StopHandlers;
  busy: boolean;
};

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------

type StopAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  /** Ruta interna (Link) o `/api/…` (pestaña nueva). */
  href?: string;
};

/**
 * Qué se puede hacer con la parada: la primaria (la acción que sigue), «No se
 * pudo» aparte para el repartidor y el resto para el menú o la lista.
 */
function stopActions(
  stop: DeliveryStop,
  mode: StopMode,
  p: StopPermissions,
  h: StopHandlers,
): { primary: StopAction | null; fail: StopAction | null; more: StopAction[] } {
  const open = stop.status === 'por_entregar' || stop.status === 'en_camino';
  const failed = stop.status === 'no_entregada' || stop.toReschedule;
  const canCollectHere =
    p.canCollect && stop.balance > 0 && stop.status !== 'no_entregada' && !stop.toReschedule;
  const driver = mode === 'driver';

  const onTheWay = (label: string): StopAction => ({
    key: 'on-the-way',
    icon: Truck,
    label,
    onClick: () => h.onOnTheWay(stop),
  });
  const deliver = (label: string, key = 'deliver'): StopAction => ({
    key,
    icon: CircleCheck,
    label,
    onClick: () => h.onDeliver(stop),
  });
  const collect = (label: string): StopAction => ({
    key: 'collect',
    icon: Banknote,
    label,
    onClick: () => h.onCollect(stop),
  });
  const reschedule: StopAction = {
    key: 'reschedule',
    icon: CalendarClock,
    label: 'Reprogramar',
    onClick: () => h.onReschedule(stop),
  };
  const retry: StopAction = {
    key: 'retry',
    icon: Undo2,
    label: 'Volver a intentar',
    onClick: () => h.onReset(stop),
  };
  const fallback = failed
    ? p.canDispatch
      ? reschedule
      : p.canMark && !stop.toReschedule
        ? retry
        : null
    : null;

  let primary: StopAction | null = null;
  let fail: StopAction | null = null;
  const more: StopAction[] = [];

  if (driver) {
    if (p.canMark && !stop.toReschedule) {
      if (stop.status === 'por_entregar') primary = onTheWay('Voy en camino');
      else if (stop.status === 'en_camino') primary = deliver('Entregar');
    }
    if (failed) primary = fallback;
    if (open && p.canMark && !stop.toReschedule) {
      fail = { key: 'fail', icon: CircleX, label: 'No se pudo', onClick: () => h.onFail(stop) };
    }
    if (p.canMark && stop.status === 'por_entregar' && !stop.toReschedule) {
      more.push(deliver('Entregar sin avisar que voy', 'deliver-direct'));
    }
    if (canCollectHere) {
      more.push(
        collect(stop.status === 'entregada' ? 'Registrar un cobro' : 'Cobrar sin entregar todavía'),
      );
    }
    if (p.canDispatch && open) more.push(reschedule);
    if (p.canMark && stop.status === 'en_camino') {
      more.push({ key: 'reset', icon: Undo2, label: 'Ya no voy', onClick: () => h.onReset(stop) });
    }
  } else {
    if (open && p.canMark) primary = deliver('Marcar entregada');
    else if (failed) primary = fallback;
    else if (stop.status === 'entregada' && canCollectHere) primary = collect('Registrar un cobro');
    if (open && p.canMark) {
      more.push({
        key: 'fail',
        icon: CircleX,
        label: 'No se entregó',
        onClick: () => h.onFail(stop),
      });
    }
    if (open && p.canDispatch) more.push(reschedule);
    if (p.canMark && stop.status === 'por_entregar' && !stop.toReschedule) {
      more.push(onTheWay('Marcar en camino'));
    }
    if (p.canMark && stop.status === 'en_camino') {
      more.push({
        key: 'reset',
        icon: Undo2,
        label: 'Regresar a por entregar',
        onClick: () => h.onReset(stop),
      });
    }
    if (canCollectHere && open) more.push(collect('Cobrar sin entregar todavía'));
  }
  if (p.canMark && stop.status === 'entregada') {
    more.push({
      key: 'undo',
      icon: Undo2,
      label: 'Deshacer entrega',
      onClick: () => h.onReset(stop),
    });
  }
  more.push({
    key: 'receipt',
    icon: FileText,
    label: stop.status === 'entregada' ? 'Comprobante de entrega' : 'Comprobante para firmar',
    href: `/api/deliveries/${stop.saleId}/receipt`,
  });
  if (p.canSeeSale) {
    more.push({
      key: 'sale',
      icon: ArrowUpRight,
      label: 'Ver la venta',
      href: `/pedidos?ver=${stop.saleId}`,
    });
  }
  return { primary, fail, more };
}

function menuItem(a: StopAction, busy: boolean): React.ReactNode {
  if (a.href) {
    return (
      <DropdownMenuItem key={a.key} asChild>
        {a.href.startsWith('/api/') ? (
          <a href={a.href} target="_blank" rel="noreferrer">
            <a.icon />
            {a.label}
          </a>
        ) : (
          <Link href={a.href as Route}>
            <a.icon />
            {a.label}
          </Link>
        )}
      </DropdownMenuItem>
    );
  }
  return (
    <DropdownMenuItem key={a.key} disabled={busy} onSelect={a.onClick}>
      <a.icon />
      {a.label}
    </DropdownMenuItem>
  );
}

/** «Acción | ⌄» con la primaria y el resto en el menú (sin primaria, un ⋯). */
function StopSplitActions({
  primary,
  menu,
  busy,
}: {
  primary: StopAction | null;
  menu: StopAction[];
  busy: boolean;
}) {
  return (
    <SplitActionButton
      primary={
        primary ? (
          <button
            type="button"
            className={SPLIT_ACTION_CLASS}
            disabled={busy}
            onClick={primary.onClick}
          >
            <primary.icon className="size-3.5" strokeWidth={1.5} />
            {busy ? 'Guardando…' : primary.label}
          </button>
        ) : null
      }
      menu={menu.map((a) => menuItem(a, busy))}
      menuLabel="Más acciones de la parada"
    />
  );
}

// ---------------------------------------------------------------------------
// Contenido
// ---------------------------------------------------------------------------

/** Folio, estado y desde cuándo está atrasada. */
function StopMeta({ stop }: { stop: DeliveryStop }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="text-text-tertiary text-xs tabular-nums">{stop.folio}</span>
      <StopStatus stop={stop} />
      {stop.late && (
        <span className="text-warning-text text-xs tabular-nums">
          era para el {formatDate(stop.deliveryDate)}
        </span>
      )}
    </span>
  );
}

function Section({
  title,
  cards,
  children,
}: {
  title?: string;
  /** En la pantalla de celular cada sección es una tarjeta blanca sobre el gris. */
  cards: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(cards && 'bg-bg-surface rounded-2xl p-4')}>
      {title && <h3 className="text-text-primary mb-2 text-sm font-semibold">{title}</h3>}
      {children}
    </section>
  );
}

/** Dónde, cómo llegar y contactar, qué lleva, el cobro y la prueba o el motivo. */
function StopFacts({
  stop,
  driverName,
  cards = false,
}: {
  stop: DeliveryStop;
  driverName: string | null;
  cards?: boolean;
}) {
  const nav = navigationUrl(stop);
  const waze = wazeUrl(stop);
  const phone = stop.customer.phone;
  const whatsapp = whatsappUrl(
    phone,
    stop.status === 'en_camino'
      ? onTheWayMessage(stop, driverName)
      : `Hola, le escribimos de Doña Huevos por su pedido ${stop.folio}.`,
  );
  const contacts: {
    key: string;
    href: string;
    icon: LucideIcon;
    label: string;
    external: boolean;
  }[] = [];
  if (nav)
    contacts.push({
      key: 'maps',
      href: nav,
      icon: Navigation,
      label: 'Google Maps',
      external: true,
    });
  if (waze) contacts.push({ key: 'waze', href: waze, icon: MapPin, label: 'Waze', external: true });
  if (phone) {
    contacts.push({
      key: 'tel',
      href: `tel:${phone}`,
      icon: Phone,
      label: formatPhone(phone),
      external: false,
    });
  }
  if (whatsapp) {
    contacts.push({
      key: 'wa',
      href: whatsapp,
      icon: MessageCircle,
      label: 'WhatsApp',
      external: true,
    });
  }

  return (
    <>
      <Section cards={cards}>
        <p className="text-text-primary flex items-start gap-2 text-sm">
          <MapPin className="text-text-tertiary mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <span>
            {stop.address ?? <span className="text-text-tertiary">Sin dirección</span>}
            {stop.references && (
              <span className="text-text-secondary block text-sm">{stop.references}</span>
            )}
            {stop.zone && (
              <span className="text-text-tertiary block text-xs">Zona {stop.zone.name}</span>
            )}
          </span>
        </p>
        {!stop.point && (
          <p className="text-text-tertiary mt-1 pl-6 text-xs">
            Sin ubicación en el mapa: se abre la dirección o el link que tenga.
          </p>
        )}
        {contacts.length > 0 && (
          <div
            className={cn(
              'mt-3 grid gap-2',
              contacts.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3',
            )}
          >
            {contacts.map((c) => (
              <a
                key={c.key}
                href={c.href}
                {...(c.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                className="border-border-subtle bg-bg-surface text-text-primary hover:bg-row-hover focus-visible:shadow-focus flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center text-xs transition-colors duration-150 outline-none"
              >
                <c.icon className="size-4" strokeWidth={1.5} />
                <span className="max-w-full truncate">{c.label}</span>
              </a>
            ))}
          </div>
        )}
        {!phone && <p className="text-text-tertiary mt-2 text-xs">Sin teléfono registrado.</p>}
      </Section>

      <Section title="Lleva" cards={cards}>
        <ul className="divide-border-subtle border-border-subtle divide-y rounded-lg border text-sm">
          {stop.lines.map((l) => (
            <li
              key={l.presentationId}
              className="flex items-center justify-between gap-3 px-3.5 py-2"
            >
              <span className="text-text-primary min-w-0">
                {l.productName} · {l.presentationName}
              </span>
              <span className="text-right tabular-nums">
                <span className="text-text-primary block font-semibold">{formatQty(l.qty)}</span>
                <span className="text-text-tertiary block text-xs">
                  {formatNumber(l.qty * l.factor)} {unitLabel(l.baseUnit, l.qty * l.factor)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section cards={cards}>
        <div
          className={cn(
            'flex items-center justify-between gap-3 rounded-lg',
            !cards && 'bg-bg-base px-3.5 py-3',
          )}
        >
          <span className="text-text-secondary text-sm">
            Total {formatCurrency(stop.total)}
            {stop.paid > 0 && ` · pagado ${formatCurrency(stop.paid)}`}
          </span>
          <span
            className={cn(
              'text-sm tabular-nums',
              stop.balance > 0 && collectsOnDelivery(stop)
                ? 'text-text-primary font-semibold'
                : 'text-text-secondary',
            )}
          >
            {collectLabel(stop)}
          </span>
        </div>
      </Section>

      {stop.status === 'entregada' && (
        <Section title="Prueba de entrega" cards={cards}>
          <p className="text-text-secondary text-sm">
            {stop.receivedBy ? `Recibió ${stop.receivedBy}` : 'Sin nombre de quien recibió'}
            {stop.deliveredAt && ` · ${formatDateTime(stop.deliveredAt)}`}
            {stop.deliveredBy && ` · entregó ${stop.deliveredBy}`}
          </p>
          {(stop.signatureUrl || stop.photoUrl) && (
            <div className="mt-2 flex flex-wrap gap-3">
              {stop.signatureUrl && (
                <span className="border-border-subtle bg-bg-base block rounded-lg border p-2">
                  {/* La firma es tinta oscura sobre transparente (para el PDF impreso): en
                      oscuro solo la tinta se invierte para leerse (token --ink-filter). */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={stop.signatureUrl}
                    alt="Firma de quien recibió"
                    className="h-20 object-contain [filter:var(--ink-filter)]"
                  />
                </span>
              )}
              {stop.photoUrl && (
                <a
                  href={stop.photoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="focus-visible:shadow-focus rounded-lg outline-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={stop.photoUrl}
                    alt="Foto de la entrega"
                    className="border-border-subtle h-24 rounded-lg border object-cover"
                  />
                </a>
              )}
            </div>
          )}
        </Section>
      )}

      {stop.status === 'no_entregada' && stop.failedReason && (
        <section className="bg-danger-subtle text-danger-text rounded-lg px-3.5 py-3 text-sm">
          <p className="font-semibold">{FAILED_REASON_LABEL[stop.failedReason]}</p>
          {stop.notes && <p>{stop.notes}</p>}
        </section>
      )}
    </>
  );
}

function StopHistory({ stop, cards = false }: { stop: DeliveryStop; cards?: boolean }) {
  if (stop.events.length === 0) return null;
  return (
    <Section title="Historial" cards={cards}>
      <ol className="space-y-3">
        {[...stop.events].reverse().map((e, i) => (
          <EventRow key={`${e.at}-${i}`} event={e} />
        ))}
      </ol>
    </Section>
  );
}

function ActionList({ actions, busy }: { actions: StopAction[]; busy: boolean }) {
  if (actions.length === 0) return null;
  const cls =
    'hover:bg-row-hover focus-visible:shadow-focus text-text-primary flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors duration-150 outline-none';
  return (
    <section>
      <h3 className="text-text-primary mb-1 text-sm font-semibold">Acciones</h3>
      <ul className="divide-border-subtle border-border-subtle divide-y rounded-lg border">
        {actions.map((a) => {
          const inner = (
            <>
              <a.icon className="text-text-tertiary size-4" strokeWidth={1.5} />
              <span className="flex-1">{a.label}</span>
            </>
          );
          return (
            <li key={a.key}>
              {a.href ? (
                a.href.startsWith('/api/') ? (
                  <a href={a.href} target="_blank" rel="noreferrer" className={cls}>
                    {inner}
                  </a>
                ) : (
                  <Link href={a.href as Route} className={cls}>
                    {inner}
                  </Link>
                )
              ) : (
                <button type="button" disabled={busy} onClick={a.onClick} className={cls}>
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Envolturas
// ---------------------------------------------------------------------------

/** Tablero en escritorio: la parada encima del mapa, con su pin marcado. */
export function StopMapCard({
  onClose,
  className,
  ...props
}: StopDetailProps & { onClose: () => void; className?: string }) {
  const { stop, number, driverName, mode, permissions, handlers, busy } = props;
  const headingId = React.useId();
  const { primary, fail, more } = stopActions(stop, mode, permissions, handlers);
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'bg-card animate-in fade-in-0 slide-in-from-bottom-1 flex max-h-full min-h-0 flex-col rounded-2xl shadow-lg duration-300 motion-reduce:animate-none',
        className,
      )}
    >
      <div className="flex items-start gap-3 p-4 pb-3">
        {number !== null && <StopNumber n={number} status={stop.status} selected />}
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="text-text-primary truncate text-sm font-semibold">
            {stop.customer.name}
          </h3>
          <StopMeta stop={stop} />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Cerrar parada" onClick={onClose}>
          <X className="size-4" strokeWidth={1.5} />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <StopFacts stop={stop} driverName={driverName} />
        <StopHistory stop={stop} />
      </div>
      <div className="border-border-subtle flex items-center gap-2 border-t px-4 py-3">
        <StopSplitActions primary={primary} menu={fail ? [fail, ...more] : more} busy={busy} />
      </div>
    </section>
  );
}

/**
 * Celular: la ficha de la parada ES la pantalla y entra y sale por la derecha,
 * como las fichas de las listas (`HybridSplit`). Se cierra con «Volver», el
 * botón atrás (la parada vive en `?parada=`) o arrastrándola con el dedo; la
 * barra inferior se retira mientras está abierta. Para el repartidor, «No se
 * pudo» y la acción que sigue van abajo, al alcance del pulgar.
 */
export function StopScreen({
  open,
  stop,
  onClose,
  ...props
}: Omit<StopDetailProps, 'stop'> & {
  open: boolean;
  stop: DeliveryStop | null;
  onClose: () => void;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  useClaimMobileBar(open);
  useSwipeToDismiss(panelRef, { enabled: open, onDismiss: onClose });

  // Retiene la última parada durante la animación de salida.
  const [retained, setRetained] = React.useState<DeliveryStop | null>(stop);
  if (stop && stop !== retained) setRetained(stop);
  const shown = stop ?? retained;

  return (
    <div
      ref={panelRef}
      aria-hidden={!open}
      inert={!open}
      className={cn(
        // `translate` va en la lista: los `translate-x-*` de Tailwind v4 escriben esa propiedad.
        'bg-bg-overlay fixed inset-0 z-40 flex touch-pan-y flex-col shadow-lg transition-[translate,visibility] duration-300 ease-out motion-reduce:transition-none',
        open ? 'visible translate-x-0' : 'invisible translate-x-full',
      )}
    >
      {shown && <ScreenBody {...props} stop={shown} onClose={onClose} />}
    </div>
  );
}

function ScreenBody({ onClose, ...props }: StopDetailProps & { onClose: () => void }) {
  const { stop, number, driverName, mode, permissions, handlers, busy } = props;
  const headingId = React.useId();
  const { primary, fail, more } = stopActions(stop, mode, permissions, handlers);
  const driverBar = mode === 'driver' && (primary || fail);

  return (
    <>
      <DetailPanelFrame
        headingId={headingId}
        onClose={onClose}
        actions={
          driverBar ? (
            <StopSplitActions primary={null} menu={more} busy={busy} />
          ) : (
            <StopSplitActions primary={primary} menu={more} busy={busy} />
          )
        }
      >
        <PanelHero>
          <div className="flex items-start gap-3 p-4">
            {number !== null && <StopNumber n={number} status={stop.status} />}
            <div className="min-w-0">
              <h2 id={headingId} className="text-text-primary text-base font-semibold break-words">
                {stop.customer.name}
              </h2>
              <StopMeta stop={stop} />
            </div>
          </div>
        </PanelHero>
        <StopFacts stop={stop} driverName={driverName} cards />
        <StopHistory stop={stop} cards />
      </DetailPanelFrame>
      {driverBar && (
        <div className="bg-background border-border-subtle flex shrink-0 gap-2 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {fail && (
            <Button
              variant="outline"
              className="h-11 flex-1"
              disabled={busy}
              onClick={fail.onClick}
            >
              <fail.icon className="size-4" strokeWidth={1.5} />
              {fail.label}
            </Button>
          )}
          {primary && (
            <Button className="h-11 flex-[2] text-base" disabled={busy} onClick={primary.onClick}>
              <primary.icon className="size-4" strokeWidth={1.5} />
              {busy ? 'Guardando…' : primary.label}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** Mi ruta en escritorio: cajón a la derecha. */
export function StopSheet({
  stop,
  onOpenChange,
  ...props
}: Omit<StopDetailProps, 'stop'> & {
  stop: DeliveryStop | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={stop !== null} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-lg">
        {stop && <SheetBody {...props} stop={stop} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ onClose, ...props }: StopDetailProps & { onClose: () => void }) {
  const { stop, number, driverName, mode, permissions, handlers, busy } = props;
  const { primary, fail, more } = stopActions(stop, mode, permissions, handlers);

  return (
    <>
      <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
        <div className="flex items-center gap-3">
          {number !== null && <StopNumber n={number} status={stop.status} />}
          <div className="min-w-0">
            <SheetTitle className="truncate text-base font-semibold">
              {stop.customer.name}
            </SheetTitle>
            <SheetDescription asChild>
              <div>
                <StopMeta stop={stop} />
              </div>
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <StopFacts stop={stop} driverName={driverName} />
        <ActionList actions={more} busy={busy} />
        <StopHistory stop={stop} />
      </div>

      <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
        {fail && (
          <Button variant="outline" disabled={busy} onClick={fail.onClick}>
            <fail.icon className="size-4" strokeWidth={1.5} />
            {fail.label}
          </Button>
        )}
        {primary ? (
          <Button disabled={busy} onClick={primary.onClick}>
            <primary.icon className="size-4" strokeWidth={1.5} />
            {busy ? 'Guardando…' : primary.label}
          </Button>
        ) : (
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
        )}
      </SheetFooter>
    </>
  );
}

function EventRow({ event: e }: { event: DeliveryEvent }) {
  const tone =
    e.kind === 'entregada' || e.kind === 'cobro'
      ? 'bg-success-dot'
      : e.kind === 'no_entregada'
        ? 'bg-danger'
        : e.kind === 'en_camino'
          ? 'bg-info'
          : 'bg-text-tertiary';
  const toDate = typeof e.details.to_date === 'string' ? e.details.to_date : null;
  return (
    <li className="flex gap-3">
      <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', tone)} />
      <div className="min-w-0 text-sm">
        <p className="text-text-primary">
          {e.kind === 'cobro' && e.amount !== null
            ? `Cobró ${formatCurrency(e.amount)}${e.method ? ` en ${MONEY_METHOD_LABEL[e.method].toLowerCase()}` : ''}`
            : e.kind === 'reprogramada' && toDate
              ? `Reprogramada para el ${formatDate(toDate)}`
              : EVENT_LABEL[e.kind]}
          {e.kind === 'no_entregada' &&
            isFailedReason(e.reason) &&
            ` · ${FAILED_REASON_LABEL[e.reason]}`}
        </p>
        <p className="text-text-tertiary text-xs tabular-nums">
          {formatDateTime(e.at)}
          {e.by && ` · ${e.by}`}
          {e.point && (
            <>
              {' · '}
              <a
                href={`https://www.google.com/maps?q=${e.point.lat},${e.point.lng}`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-text-secondary underline underline-offset-2"
              >
                ver dónde
              </a>
            </>
          )}
        </p>
        {e.notes && e.kind !== 'cobro' && <p className="text-text-secondary text-xs">{e.notes}</p>}
      </div>
    </li>
  );
}
