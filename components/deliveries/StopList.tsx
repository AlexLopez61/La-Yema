'use client';

/**
 * Checklist de paradas de una ruta en su orden: número con el color del
 * estado (el mismo del mapa), cliente, dirección, qué lleva, cuánto cobrar y
 * el estado. La fila abre el detalle. En modo `reorder` cada fila sube o baja.
 */

import * as React from 'react';
import { ArrowDown, ArrowUp, MapPinOff } from 'lucide-react';

import { StopNumber, StopStatus } from '@/components/deliveries/parts';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { Button } from '@/components/ui/button';
import {
  collectLabel,
  collectsOnDelivery,
  linesSummary,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import { cn } from '@/lib/utils';

export function StopList({
  stops,
  selectedId,
  onSelect,
  reorder = false,
  onMove,
  caption,
  numberOf,
}: {
  stops: DeliveryStop[];
  selectedId?: string | null;
  onSelect: (saleId: string) => void;
  reorder?: boolean;
  onMove?: (index: number, delta: -1 | 1) => void;
  /** Texto a la derecha del número (ej. la camioneta en la vista de todas). */
  caption?: (stop: DeliveryStop) => string | null;
  /** Número de la parada en su ruta (el del mapa); por defecto, su posición aquí. */
  numberOf?: (stop: DeliveryStop, index: number) => number;
}) {
  return (
    <ol className="divide-border-subtle divide-y">
      {stops.map((stop, index) => {
        const selected = stop.saleId === selectedId;
        const extra = caption?.(stop);
        return (
          <li key={stop.saleId} className="relative">
            {selected && <SelectedStripe />}
            <div
              className={cn(
                'flex items-start gap-3 px-4 py-3 transition-colors duration-150 sm:px-5',
                selected ? 'bg-bg-elevated' : 'hover:bg-row-hover',
                stop.toReschedule && 'opacity-80',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(stop.saleId)}
                className="focus-visible:shadow-focus flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-sm text-left outline-none"
              >
                <StopNumber n={numberOf ? numberOf(stop, index) : index + 1} status={stop.status} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-text-primary truncate text-sm font-semibold">
                      {stop.customer.name}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 text-sm tabular-nums',
                        stop.balance > 0 && collectsOnDelivery(stop) && stop.status !== 'entregada'
                          ? 'text-warning-text font-semibold'
                          : 'text-text-secondary',
                      )}
                    >
                      {collectLabel(stop)}
                    </span>
                  </span>
                  <span className="text-text-secondary mt-0.5 flex items-center gap-1 truncate text-xs">
                    {!stop.point && (
                      <MapPinOff
                        className="text-text-tertiary size-3 shrink-0"
                        strokeWidth={1.5}
                        aria-label="Sin ubicación en el mapa"
                      />
                    )}
                    <span className="truncate">
                      {stop.address ?? 'Sin dirección'}
                      {stop.zone && ` · ${stop.zone.name}`}
                    </span>
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-3">
                    <span className="text-text-tertiary truncate text-xs">
                      {extra && <span className="text-text-secondary">{extra} · </span>}
                      <span className="tabular-nums">{stop.folio}</span> ·{' '}
                      {linesSummary(stop.lines)}
                    </span>
                    <StopStatus stop={stop} className="shrink-0" />
                  </span>
                </span>
              </button>
              {reorder && onMove && (
                <span className="flex shrink-0 flex-col gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Subir a ${stop.customer.name}`}
                    disabled={index === 0}
                    onClick={() => onMove(index, -1)}
                  >
                    <ArrowUp className="size-4" strokeWidth={1.5} />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Bajar a ${stop.customer.name}`}
                    disabled={index === stops.length - 1}
                    onClick={() => onMove(index, 1)}
                  >
                    <ArrowDown className="size-4" strokeWidth={1.5} />
                  </Button>
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
