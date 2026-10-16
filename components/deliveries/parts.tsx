'use client';

/**
 * Piezas chicas de Entregas compartidas por el Tablero y «Mi ruta»: día en la
 * URL, estado de una parada, foto de la camioneta y el mapa diferido.
 */

import * as React from 'react';
import dynamic from 'next/dynamic';
import type { Route } from 'next';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Truck } from 'lucide-react';

import type { DeliveryMapProps } from '@/components/deliveries/DeliveryMap';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ROUTE_STAGE_LABEL,
  type DeliveryStatus,
  type DeliveryStop,
  type DeliveryVehicle,
  type RouteStage,
} from '@/lib/deliveries/model';
import { DELIVERY_STATUS_LABEL } from '@/lib/sales/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import { cn } from '@/lib/utils';

export const DeliveryMapLazy = dynamic<DeliveryMapProps>(
  () => import('@/components/deliveries/DeliveryMap'),
  { ssr: false, loading: () => <Skeleton className="size-full min-h-[280px] rounded-none" /> },
);

// ---------------------------------------------------------------------------
// Día
// ---------------------------------------------------------------------------

/** ‹ fecha › y «Hoy»: `?fecha=` en la URL (sin parámetro = hoy). Navega al servidor. */
export function DayNav({
  date,
  today,
  onNavigate,
}: {
  date: string;
  today: string;
  onNavigate?: (pending: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = React.useTransition();
  React.useEffect(() => onNavigate?.(pending), [pending, onNavigate]);

  function goTo(next: string) {
    const params = new URLSearchParams(window.location.search);
    if (next === today) params.delete('fecha');
    else params.set('fecha', next);
    params.delete('parada');
    const qs = params.toString();
    startTransition(() => router.push((qs ? `${pathname}?${qs}` : pathname) as Route));
  }
  const shift = (days: number) => goTo(toIsoDate(addDays(parseIsoDate(date), days)));

  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon-sm" aria-label="Día anterior" onClick={() => shift(-1)}>
        <ChevronLeft className="size-4" strokeWidth={1.5} />
      </Button>
      <DatePicker
        value={date}
        onChange={(next) => next && goTo(next)}
        aria-label="Día de entrega"
        className="bg-bg-surface h-8 w-40"
      />
      <Button variant="outline" size="icon-sm" aria-label="Día siguiente" onClick={() => shift(1)}>
        <ChevronRight className="size-4" strokeWidth={1.5} />
      </Button>
      {date !== today && (
        <Button variant="ghost" size="sm" onClick={() => goTo(today)}>
          Hoy
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

const STATUS_TONE: Record<DeliveryStatus, { dot: string; text: string }> = {
  por_entregar: { dot: 'bg-text-tertiary', text: 'text-text-secondary' },
  en_camino: { dot: 'bg-info', text: 'text-info-text' },
  entregada: { dot: 'bg-success-dot', text: 'text-success-text' },
  no_entregada: { dot: 'bg-danger', text: 'text-danger-text' },
};

/** Estado de la parada como «punto + texto»; atrasada o por reprogramar en su tono. */
export function StopStatus({ stop, className }: { stop: DeliveryStop; className?: string }) {
  const tone = STATUS_TONE[stop.status];
  const label = stop.toReschedule
    ? 'Por reprogramar'
    : stop.late && stop.status === 'por_entregar'
      ? 'Atrasada'
      : DELIVERY_STATUS_LABEL[stop.status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs whitespace-nowrap',
        stop.late && stop.status === 'por_entregar' ? 'text-warning-text' : tone.text,
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          stop.late && stop.status === 'por_entregar' ? 'bg-warning' : tone.dot,
        )}
      />
      {label}
    </span>
  );
}

/** Número de la parada en un círculo con el color de su estado (lista y mapa coinciden). */
export function StopNumber({ n, status }: { n: number; status: DeliveryStatus }) {
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums',
        status === 'entregada' && 'bg-success-subtle text-success-text',
        status === 'no_entregada' && 'bg-danger-subtle text-danger-text',
        status === 'en_camino' && 'bg-info-subtle text-info-text',
        status === 'por_entregar' && 'bg-bg-elevated text-text-secondary',
      )}
    >
      {n}
    </span>
  );
}

const STAGE_TONE: Record<RouteStage, string> = {
  sin_salir: 'bg-bg-elevated text-text-secondary',
  en_ruta: 'bg-info-subtle text-info-text',
  terminada: 'bg-warning-subtle text-warning-text',
  liquidada: 'bg-success-subtle text-success-text',
};

export function RouteStagePill({ stage }: { stage: RouteStage }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        STAGE_TONE[stage],
      )}
    >
      {ROUTE_STAGE_LABEL[stage]}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Camioneta
// ---------------------------------------------------------------------------

export function VehicleAvatar({
  vehicle,
  size = 'md',
}: {
  vehicle: Pick<DeliveryVehicle, 'name' | 'photoUrl'>;
  /** `sm` = 32 px, el lugar del IconCircle en las filas de tabla (como Ventas). */
  size?: 'sm' | 'md' | 'lg';
}) {
  const box =
    size === 'lg'
      ? 'size-20 rounded-2xl'
      : size === 'sm'
        ? 'size-8 rounded-md'
        : 'size-14 rounded-xl';
  if (vehicle.photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={vehicle.photoUrl}
        alt={`Foto de ${vehicle.name}`}
        className={cn(box, 'bg-bg-elevated shrink-0 object-cover')}
      />
    );
  }
  return (
    <span
      className={cn(box, 'bg-bg-elevated text-text-secondary grid shrink-0 place-items-center')}
    >
      <Truck
        className={size === 'lg' ? 'size-8' : size === 'sm' ? 'size-4' : 'size-6'}
        strokeWidth={1.5}
        aria-hidden
      />
    </span>
  );
}
