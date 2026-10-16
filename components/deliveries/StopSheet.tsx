'use client';

/**
 * Detalle de una parada (drawer). Sirve al conductor y al despacho: a quién
 * y dónde, cómo llegar (Google Maps, Waze), llamar o escribir por WhatsApp,
 * qué lleva, cuánto cobrar, la prueba de entrega y el historial. Abajo, la
 * acción que sigue según el estado (una sola primaria).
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
  type LucideIcon,
} from 'lucide-react';

import { StopNumber, StopStatus } from '@/components/deliveries/parts';
import { Button } from '@/components/ui/button';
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

export function StopSheet({
  stop,
  number,
  driverName,
  permissions,
  handlers,
  busy,
  onOpenChange,
}: {
  stop: DeliveryStop | null;
  number: number | null;
  driverName: string | null;
  permissions: StopPermissions;
  handlers: StopHandlers;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={stop !== null} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-lg">
        {stop && (
          <StopDetail
            stop={stop}
            number={number}
            driverName={driverName}
            permissions={permissions}
            handlers={handlers}
            busy={busy}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function StopDetail({
  stop,
  number,
  driverName,
  permissions: p,
  handlers: h,
  busy,
  onClose,
}: {
  stop: DeliveryStop;
  number: number | null;
  driverName: string | null;
  permissions: StopPermissions;
  handlers: StopHandlers;
  busy: boolean;
  onClose: () => void;
}) {
  const nav = navigationUrl(stop);
  const waze = wazeUrl(stop);
  const whatsapp = whatsappUrl(
    stop.customer.phone,
    stop.status === 'en_camino'
      ? onTheWayMessage(stop, driverName)
      : `Hola, le escribimos de LA YEMA por su pedido ${stop.folio}.`,
  );
  const open = stop.status === 'por_entregar' || stop.status === 'en_camino';
  const canCollectHere =
    p.canCollect && stop.balance > 0 && stop.status !== 'no_entregada' && !stop.toReschedule;

  // Acciones secundarias (lista), la primaria va en el pie.
  const secondary: {
    key: string;
    icon: LucideIcon;
    label: string;
    onClick?: () => void;
    href?: string;
  }[] = [];
  if (p.canMark && stop.status === 'por_entregar' && !stop.toReschedule) {
    secondary.push({
      key: 'deliver',
      icon: CircleCheck,
      label: 'Entregar sin avisar que voy',
      onClick: () => h.onDeliver(stop),
    });
  }
  if (canCollectHere) {
    secondary.push({
      key: 'collect',
      icon: Banknote,
      label: stop.status === 'entregada' ? 'Registrar un cobro' : 'Cobrar sin entregar todavía',
      onClick: () => h.onCollect(stop),
    });
  }
  if (p.canDispatch && stop.status !== 'entregada' && !(stop.status === 'no_entregada')) {
    secondary.push({
      key: 'reschedule',
      icon: CalendarClock,
      label: 'Reprogramar',
      onClick: () => h.onReschedule(stop),
    });
  }
  if (p.canMark && stop.status === 'en_camino') {
    secondary.push({
      key: 'reset',
      icon: Undo2,
      label: 'Ya no voy',
      onClick: () => h.onReset(stop),
    });
  }
  if (p.canMark && stop.status === 'entregada') {
    secondary.push({
      key: 'undo',
      icon: Undo2,
      label: 'Deshacer entrega',
      onClick: () => h.onReset(stop),
    });
  }
  secondary.push({
    key: 'receipt',
    icon: FileText,
    label: stop.status === 'entregada' ? 'Comprobante de entrega' : 'Comprobante para firmar',
    href: `/api/deliveries/${stop.saleId}/receipt`,
  });
  if (p.canSeeSale) {
    secondary.push({
      key: 'sale',
      icon: ArrowUpRight,
      label: 'Ver la venta',
      href: `/pedidos?ver=${stop.saleId}`,
    });
  }

  let primary: React.ReactNode = null;
  if (p.canMark && !stop.toReschedule) {
    if (stop.status === 'por_entregar') {
      primary = (
        <Button disabled={busy} onClick={() => h.onOnTheWay(stop)}>
          <Truck className="size-4" strokeWidth={1.5} />
          {busy ? 'Guardando…' : 'Voy en camino'}
        </Button>
      );
    } else if (stop.status === 'en_camino') {
      primary = (
        <Button disabled={busy} onClick={() => h.onDeliver(stop)}>
          <CircleCheck className="size-4" strokeWidth={1.5} />
          Entregar
        </Button>
      );
    }
  }
  if (stop.status === 'no_entregada' || stop.toReschedule) {
    primary = p.canDispatch ? (
      <Button onClick={() => h.onReschedule(stop)}>
        <CalendarClock className="size-4" strokeWidth={1.5} />
        Reprogramar
      </Button>
    ) : p.canMark && !stop.toReschedule ? (
      <Button disabled={busy} onClick={() => h.onReset(stop)}>
        <Undo2 className="size-4" strokeWidth={1.5} />
        Volver a intentar
      </Button>
    ) : null;
  }

  return (
    <>
      <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
        <div className="flex items-center gap-3">
          {number !== null && <StopNumber n={number} status={stop.status} />}
          <div className="min-w-0">
            <SheetTitle className="truncate text-base font-semibold">
              {stop.customer.name}
            </SheetTitle>
            <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="tabular-nums text-xs">{stop.folio}</span>
              <StopStatus stop={stop} />
              {stop.late && (
                <span className="text-warning-text text-xs tabular-nums">
                  era para el {formatDate(stop.deliveryDate)}
                </span>
              )}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <section className="space-y-1">
          <p className="text-text-primary inline-flex items-start gap-2 text-sm">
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
            <p className="text-text-tertiary pl-6 text-xs">
              Sin ubicación en el mapa: se abre la dirección o el link que tenga.
            </p>
          )}
        </section>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <ContactButton href={nav} icon={Navigation} label="Google Maps" external />
          <ContactButton href={waze} icon={MapPin} label="Waze" external />
          <ContactButton
            href={stop.customer.phone ? `tel:${stop.customer.phone}` : null}
            icon={Phone}
            label={stop.customer.phone ? formatPhone(stop.customer.phone) : 'Sin teléfono'}
          />
          <ContactButton href={whatsapp} icon={MessageCircle} label="WhatsApp" external />
        </div>

        <section>
          <h3 className="text-text-primary mb-2 text-sm font-semibold">Lleva</h3>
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
        </section>

        <section className="bg-bg-base flex items-center justify-between gap-3 rounded-lg px-3.5 py-3">
          <span className="text-text-secondary text-sm">
            Total {formatCurrency(stop.total)}
            {stop.paid > 0 && ` · pagado ${formatCurrency(stop.paid)}`}
          </span>
          <span
            className={cn(
              'text-sm font-semibold tabular-nums',
              stop.balance > 0 && collectsOnDelivery(stop)
                ? 'text-warning-text'
                : 'text-text-primary',
            )}
          >
            {collectLabel(stop)}
          </span>
        </section>

        {stop.status === 'entregada' && (
          <section className="space-y-2">
            <h3 className="text-text-primary text-sm font-semibold">Prueba de entrega</h3>
            <p className="text-text-secondary text-sm">
              {stop.receivedBy ? `Recibió ${stop.receivedBy}` : 'Sin nombre de quien recibió'}
              {stop.deliveredAt && ` · ${formatDateTime(stop.deliveredAt)}`}
              {stop.deliveredBy && ` · entregó ${stop.deliveredBy}`}
            </p>
            <div className="flex flex-wrap gap-3">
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
          </section>
        )}

        {stop.status === 'no_entregada' && stop.failedReason && (
          <section className="bg-danger-subtle text-danger-text rounded-lg px-3.5 py-3 text-sm">
            <p className="font-semibold">{FAILED_REASON_LABEL[stop.failedReason]}</p>
            {stop.notes && <p>{stop.notes}</p>}
          </section>
        )}

        {secondary.length > 0 && (
          <section>
            <h3 className="text-text-primary mb-1 text-sm font-semibold">Acciones</h3>
            <ul className="divide-border-subtle border-border-subtle divide-y rounded-lg border">
              {secondary.map((a) => {
                const inner = (
                  <>
                    <a.icon className="text-text-tertiary size-4" strokeWidth={1.5} />
                    <span className="flex-1">{a.label}</span>
                  </>
                );
                const cls =
                  'hover:bg-row-hover focus-visible:shadow-focus text-text-primary flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors duration-150 outline-none';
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
        )}

        {stop.events.length > 0 && (
          <section>
            <h3 className="text-text-primary mb-2 text-sm font-semibold">Historial</h3>
            <ol className="space-y-3">
              {[...stop.events].reverse().map((e, i) => (
                <EventRow key={`${e.at}-${i}`} event={e} />
              ))}
            </ol>
          </section>
        )}
      </div>

      <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
        {open && p.canMark && !stop.toReschedule && (
          <Button variant="outline" disabled={busy} onClick={() => h.onFail(stop)}>
            <CircleX className="size-4" strokeWidth={1.5} />
            No se pudo
          </Button>
        )}
        {primary ?? (
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
        )}
      </SheetFooter>
    </>
  );
}

function ContactButton({
  href,
  icon: Icon,
  label,
  external = false,
}: {
  href: string | null;
  icon: LucideIcon;
  label: string;
  external?: boolean;
}) {
  const cls =
    'border-border-subtle bg-bg-surface flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center text-xs transition-colors duration-150 outline-none focus-visible:shadow-focus';
  if (!href) {
    return (
      <span className={cn(cls, 'text-text-disabled')}>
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
      <span className="max-w-full truncate">{label}</span>
    </a>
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
                className="hover:text-text-secondary underline-offset-2 hover:underline"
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
