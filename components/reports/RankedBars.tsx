/**
 * Reportes · lista rankeada (M5 › Gráficas, pariente de `Meter`): una tabla
 * con barra hecha con `div`s, sin recharts. Por fila: nombre a la izquierda
 * (truncado), barra `h-1.5` cuyo ancho es el % respecto al máximo sobre pista
 * `bg-bg-elevated`, y el valor a la derecha (+ sublínea terciaria opcional).
 *
 * El relleno es de UN solo tono para todas las filas (`--series-income`): la
 * barra codifica magnitud, no identidad. Todas las filas van etiquetadas, por
 * eso no hay tooltip. En contenedores angostos (celular, cards a media
 * columna) la barra baja a una segunda línea (`@lg` del contenedor).
 */

import * as React from 'react';

import { cn } from '@/lib/utils';

export type RankedItem = {
  key: string;
  label: string;
  /** Magnitud que dimensiona la barra. */
  value: number;
  /** Valor ya formateado (`formatCurrency`, `formatNumber`…). */
  display: string;
  /** Sublínea terciaria bajo el valor («12 ventas · 34 %»). */
  sub?: React.ReactNode;
};

export function RankedBars({
  items,
  numbered = false,
  className,
  'aria-label': ariaLabel,
}: {
  items: RankedItem[];
  /** Antepone la posición (1, 2, 3…). Apagado en listas de orden fijo. */
  numbered?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const max = items.reduce((m, item) => Math.max(m, item.value), 0);

  return (
    <div className={cn('@container', className)}>
      <ol aria-label={ariaLabel} className="space-y-3.5">
        {items.map((item, i) => {
          const pct = max > 0 ? (Math.max(item.value, 0) / max) * 100 : 0;
          return (
            <li
              key={item.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 @lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_9rem]"
            >
              <span className="text-text-primary flex min-w-0 items-baseline gap-2 text-sm">
                {numbered && (
                  <span className="text-text-tertiary w-4 shrink-0 text-xs tabular-nums">
                    {i + 1}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </span>
              <span className="text-right @lg:order-3">
                <span className="text-text-primary block text-sm font-semibold tabular-nums">
                  {item.display}
                </span>
                {item.sub && (
                  <span className="text-text-tertiary block text-xs tabular-nums">{item.sub}</span>
                )}
              </span>
              <div
                aria-hidden
                className="bg-bg-elevated col-span-2 h-1.5 overflow-hidden rounded-full @lg:order-2 @lg:col-span-1"
              >
                <div
                  className={cn(
                    'h-full rounded-full bg-[var(--series-income)]',
                    pct > 0 && 'min-w-1',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
