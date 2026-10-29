'use client';

/**
 * Piezas chicas de Entregas compartidas por el Tablero y «Mi ruta»: día en la
 * URL, estado de una parada, etapa de la ruta, foto de la camioneta y el mapa
 * diferido.
 */

import * as React from 'react';
import dynamic from 'next/dynamic';
import type { Route } from 'next';
import { usePathname, useRouter } from 'next/navigation';
import { es } from 'date-fns/locale';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Truck } from 'lucide-react';

import type { DeliveryMapProps } from '@/components/deliveries/DeliveryMap';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { DatePicker } from '@/components/ui/date-picker';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import {
  dayLabel,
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

/** Cambia `?fecha=` (sin parámetro = hoy) navegando al servidor. */
function useDayNavigation(today: string, onNavigate?: (pending: boolean) => void) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = React.useTransition();
  React.useEffect(() => onNavigate?.(pending), [pending, onNavigate]);

  return React.useCallback(
    (next: string) => {
      const params = new URLSearchParams(window.location.search);
      if (next === today) params.delete('fecha');
      else params.set('fecha', next);
      params.delete('parada');
      const qs = params.toString();
      startTransition(() => router.push((qs ? `${pathname}?${qs}` : pathname) as Route));
    },
    [today, pathname, router],
  );
}

/** ‹ fecha › y «Hoy»: `?fecha=` en la URL (sin parámetro = hoy). Navega al servidor. */
export function DayNav({
  date,
  today,
  onNavigate,
  size = 'sm',
}: {
  date: string;
  today: string;
  onNavigate?: (pending: boolean) => void;
  /** `md` = 36 px, el alto de los controles del encabezado de la tabla. */
  size?: 'sm' | 'md';
}) {
  const goTo = useDayNavigation(today, onNavigate);
  const shift = (days: number) => goTo(toIsoDate(addDays(parseIsoDate(date), days)));
  const iconSize = size === 'md' ? 'icon' : 'icon-sm';

  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size={iconSize} aria-label="Día anterior" onClick={() => shift(-1)}>
        <ChevronLeft className="size-4" strokeWidth={1.5} />
      </Button>
      <DatePicker
        value={date}
        onChange={(next) => next && goTo(next)}
        aria-label="Día de entrega"
        className={cn('bg-bg-surface w-[8.5rem]', size === 'md' ? 'h-9' : 'h-8')}
      />
      <Button variant="outline" size={iconSize} aria-label="Día siguiente" onClick={() => shift(1)}>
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

/**
 * «Hoy ⌄» para el celular del repartidor: casi siempre trabaja hoy, así que
 * el día no ocupa un renglón; al tocarlo abre el calendario.
 */
export function DayChip({
  date,
  today,
  onNavigate,
}: {
  date: string;
  today: string;
  onNavigate?: (pending: boolean) => void;
}) {
  const goTo = useDayNavigation(today, onNavigate);
  const [open, setOpen] = React.useState(false);
  const selected = parseIsoDate(date);
  const label = dayLabel(date, today);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Día: ${label}. Cambiar día`}
          className="border-border-subtle bg-bg-surface text-text-primary hover:bg-row-hover focus-visible:shadow-focus inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap shadow-xs transition-colors duration-150 outline-none"
        >
          <CalendarDays className="text-text-tertiary size-3.5" strokeWidth={1.5} aria-hidden />
          {label}
          <ChevronDown className="text-text-tertiary size-3.5" strokeWidth={1.5} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto overflow-hidden p-0">
        <Calendar
          mode="single"
          locale={es}
          selected={selected}
          defaultMonth={selected}
          onSelect={(day) => {
            setOpen(false);
            if (day) goTo(toIsoDate(day));
          }}
          autoFocus
        />
        {date !== today && (
          <div className="border-t px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOpen(false);
                goTo(today);
              }}
            >
              Hoy
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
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
  const late = stop.late && stop.status === 'por_entregar';
  const label = stop.toReschedule
    ? 'Por reprogramar'
    : late
      ? 'Atrasada'
      : DELIVERY_STATUS_LABEL[stop.status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs whitespace-nowrap',
        late ? 'text-warning-text' : tone.text,
        className,
      )}
    >
      <span
        aria-hidden
        className={cn('size-1.5 shrink-0 rounded-full', late ? 'bg-warning' : tone.dot)}
      />
      {label}
    </span>
  );
}

/** Número de la parada en un círculo con el color de su estado (lista y mapa coinciden). */
export function StopNumber({
  n,
  status,
  selected = false,
}: {
  n: number;
  status: DeliveryStatus;
  selected?: boolean;
}) {
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums',
        selected
          ? 'bg-foreground text-background'
          : cn(
              status === 'entregada' && 'bg-success-subtle text-success-text',
              status === 'no_entregada' && 'bg-danger-subtle text-danger-text',
              status === 'en_camino' && 'bg-info-subtle text-info-text',
              status === 'por_entregar' && 'bg-bg-elevated text-text-secondary',
            ),
      )}
    >
      {n}
    </span>
  );
}

const STAGE_TONE: Record<RouteStage, { dot: string; text: string }> = {
  sin_salir: { dot: 'bg-text-tertiary', text: 'text-text-secondary' },
  en_ruta: { dot: 'bg-info', text: 'text-info-text' },
  terminada: { dot: 'bg-info', text: 'text-info-text' },
  liquidada: { dot: 'bg-success-dot', text: 'text-success-text' },
};

/** Etapa de la ruta como «punto + texto» (Sin salir · En ruta · Por liquidar · Liquidada). */
export function RouteStageStatus({ stage, className }: { stage: RouteStage; className?: string }) {
  const tone = STAGE_TONE[stage];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs whitespace-nowrap',
        tone.text,
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', tone.dot)} />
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
