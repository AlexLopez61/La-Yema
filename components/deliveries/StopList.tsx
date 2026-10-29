'use client';

/**
 * Checklist de paradas de una ruta en su orden: número con el color del
 * estado (el mismo del mapa), cliente, dirección y qué lleva, cuánto cobrar y
 * el estado. Dos paradas seguidas en el mismo domicilio lo dicen, para
 * entregarlas de una vuelta. La fila abre el detalle; en modo `reorder` cada
 * fila sube o baja.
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
  sameAddress,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import { cn } from '@/lib/utils';

export function StopList({
  stops,
  selectedId,
  onSelect,
  reorder = false,
  onMove,
  numberOf,
}: {
  stops: DeliveryStop[];
  selectedId?: string | null;
  onSelect: (saleId: string) => void;
  reorder?: boolean;
  onMove?: (index: number, delta: -1 | 1) => void;
  /** Número de la parada en su ruta (el del mapa); por defecto, su posición aquí. */
  numberOf?: (stop: DeliveryStop, index: number) => number;
}) {
  return (
    <ol className="divide-border-subtle divide-y">
      {stops.map((stop, index) => {
        const selected = stop.saleId === selectedId;
        const same = sameAddress(stops[index - 1], stop);
        const due = stop.balance > 0 && collectsOnDelivery(stop) && stop.status !== 'entregada';
        return (
          <li key={stop.saleId} className="relative">
            {selected && <SelectedStripe />}
            <div
              className={cn(
                'flex items-start gap-3 px-4 py-2.5 transition-colors duration-150',
                selected ? 'bg-bg-elevated' : 'hover:bg-row-hover',
                stop.toReschedule && 'opacity-80',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(stop.saleId)}
                aria-current={selected ? 'true' : undefined}
                className="focus-visible:shadow-focus flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-sm text-left outline-none"
              >
                <StopNumber
                  n={numberOf ? numberOf(stop, index) : index + 1}
                  status={stop.status}
                  selected={selected}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm">
                      <span className="text-text-primary font-semibold">{stop.customer.name}</span>
                      {same && (
                        <span className="text-text-tertiary text-xs"> · mismo domicilio</span>
                      )}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 text-sm tabular-nums',
                        due ? 'text-text-primary font-semibold' : 'text-text-tertiary',
                      )}
                    >
                      {collectLabel(stop)}
                    </span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-3">
                    <span className="text-text-tertiary flex min-w-0 items-center gap-1 text-xs">
                      {!stop.point && (
                        <MapPinOff
                          className="size-3 shrink-0"
                          strokeWidth={1.5}
                          aria-label="Sin ubicación en el mapa"
                        />
                      )}
                      <span className="truncate">
                        {[stop.address ?? 'Sin dirección', linesSummary(stop.lines)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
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
