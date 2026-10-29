'use client';

/**
 * Encabezado de la tabla (M1 · M2) — nació en Pedidos y desde el 27/09/2026 es
 * el encabezado de TODAS las listas por pedido de Alex.
 *
 * Vive DENTRO de la tarjeta, pegado arriba de la fila de columnas, y reúne en
 * un solo bloque lo que antes flotaba suelto encima de la tarjeta:
 *
 *  1. Título del módulo (`h2`, 600) y la única primaria (Yema) a la derecha.
 *  2. Fila de controles: buscador recesado con atajo «F», el periodo
 *     (`MonthPicker` / `DateRangePicker` en `controls`) y «Filtros» en un
 *     popover con el conteo de los aplicados.
 *  3. Chips de los filtros aplicados (uno por filtro, se quitan al tocarlos).
 *  4. Selector de vistas o colas (`SegmentedControl variant="glass"`).
 *  5. Línea de ayuda que explica la vista.
 *
 * Todo es opcional: una lista sin periodo ni filtros solo pasa `title`,
 * `action`, `search` y `views`. Los filtros del popover se pasan como hijos
 * (`FilterSelect`, `FilterCombobox`…) y el bloque los acomoda en vertical, así
 * ninguna vista repite las clases del layout.
 */

import * as React from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** Filtro aplicado: se muestra como chip y se quita al tocarlo. */
export type ToolbarChip = {
  key: string;
  label: string;
  /** Texto del valor; sin él el filtro se considera vacío y no se muestra. */
  text?: string | null;
  clear: () => void;
};

export type ToolbarSearch = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Etiqueta accesible («Buscar clientes»). */
  ariaLabel: string;
  /** `false` para no registrar el atajo «F» (dos buscadores en una pantalla). */
  shortcut?: boolean;
};

/**
 * Acomoda los filtros del popover en vertical (etiqueta arriba, control de
 * ancho completo) sin que cada vista repita las clases: `FilterSelect` y
 * `FilterCombobox` son `div > span + button`.
 */
const FILTERS_LAYOUT_CLASS =
  'grid gap-4 [&>*]:flex-col [&>*]:items-stretch [&>*]:gap-2 [&>*>button]:w-full [&>*>button]:max-w-none [&>*>span]:text-text-secondary';

export function TableToolbar({
  title,
  action,
  actionInBar = false,
  search,
  controls,
  filters,
  filtersTitle = 'Filtros',
  filtersHint,
  applied = [],
  views,
  viewsClassName,
  hint,
  busy,
}: {
  /** Nombre del módulo. Se omite cuando la pantalla ya lo dice en su `PageHeader`. */
  title?: string;
  /** Única primaria de la pantalla, arriba a la derecha. */
  action?: React.ReactNode;
  /**
   * La primaria ya vive en el «+» de la barra de celular (`MobileTabBar`): se
   * esconde por debajo de `md` para no duplicar el relleno Yema. Solo la encienden los
   * módulos cuya primaria es una de las acciones de crear (`QUICK_ACTIONS`);
   * un módulo con su propio menú de operaciones conserva la suya.
   */
  actionInBar?: boolean;
  search?: ToolbarSearch;
  /** Controles junto al buscador (periodo, almacén…), con `className="h-9"`. */
  controls?: React.ReactNode;
  /** Filtros dentro del popover «Filtros»; sin ellos el botón no se renderiza. */
  filters?: React.ReactNode;
  filtersTitle?: string;
  filtersHint?: string;
  /** Filtros con valor: conteo del botón y chips debajo de la fila. */
  applied?: ToolbarChip[];
  /** Selector de vistas o colas (`SegmentedControl variant="glass"`). */
  views?: React.ReactNode;
  /** Clases del renglón del selector (p. ej. `lg:hidden` cuando solo aplica en celular). */
  viewsClassName?: string;
  /** Línea de ayuda de la vista activa. */
  hint?: React.ReactNode;
  busy?: boolean;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(inputRef, Boolean(search) && search?.shortcut !== false);
  const chips = applied.filter((f) => f.text);

  return (
    <div className="border-border-subtle space-y-4 border-b p-4" aria-busy={busy}>
      {(title || action) && (
        <div className={cn('flex items-center gap-3', title ? 'justify-between' : 'justify-end')}>
          {title && <h2 className="text-text-primary text-base font-semibold">{title}</h2>}
          {action && <div className={cn(actionInBar && 'hidden md:block')}>{action}</div>}
        </div>
      )}

      {(search || controls || filters || views) && (
        <div className="flex flex-wrap items-center gap-2">
          {search && (
            <div
              role="search"
              className="relative order-1 min-w-0 basis-full sm:min-w-56 sm:flex-1 sm:basis-56"
            >
              <Search
                aria-hidden
                className="text-text-tertiary pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                strokeWidth={1.5}
              />
              <Input
                ref={inputRef}
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.currentTarget.blur();
                }}
                placeholder={search.placeholder}
                aria-label={search.ariaLabel}
                className="bg-recessed h-9 rounded-lg border-transparent pr-10 pl-9 shadow-none"
              />
              {/* Con texto, la tecla cede su lugar al botón de borrar. */}
              {search.value ? (
                <button
                  type="button"
                  aria-label="Borrar búsqueda"
                  onClick={() => search.onChange('')}
                  className="text-text-tertiary hover:text-text-primary focus-visible:shadow-focus absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-md outline-none transition-colors duration-150"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              ) : (
                search.shortcut !== false && (
                  <Kbd className="bg-bg-surface absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
                )
              )}
            </div>
          )}
          {/* En celular el selector de vista comparte renglón con «Filtros»
              (`grow basis-0`: se queda con lo que sobra en vez de empujarlo a
              otra línea, y si no le alcanza cae a lista desplegable él solo).
              Desde `sm` baja a su propio renglón con el ancho completo, que es
              lo que necesita el riel de pastillas; el aire negativo evita que
              el scroll horizontal corte la sombra de la gota de vidrio. */}
          {views && (
            <div
              className={cn(
                'order-3 min-w-0 grow basis-0 sm:order-4 sm:-mx-3 sm:-mt-1 sm:-mb-3 sm:max-w-[calc(100%+1.5rem)] sm:grow-0 sm:basis-full sm:overflow-x-auto sm:p-3 sm:[scrollbar-width:none]',
                viewsClassName,
              )}
            >
              {views}
            </div>
          )}
          {controls && (
            <div className="order-2 flex basis-full items-center gap-2 sm:order-2 sm:basis-auto">
              {controls}
            </div>
          )}
          {filters && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  /* `ml-auto`: «Filtros» se ancla a la derecha de su renglón
                     (Alex 28/09/2026). En escritorio no mueve nada, porque el
                     buscador ya crece y no deja hueco; en celular el buscador
                     ocupa el renglón entero y este caía suelto a la izquierda. */
                  className="order-4 ml-auto h-9 rounded-lg sm:order-3"
                  aria-label={`Filtros, ${chips.length} activos`}
                >
                  <SlidersHorizontal aria-hidden className="size-3.5" strokeWidth={1.5} />
                  Filtros
                  {chips.length > 0 && (
                    <span className="bg-bg-overlay rounded-full px-1.5 text-xs tabular-nums">
                      {chips.length}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-80 max-w-[calc(100vw-2rem)] space-y-4 rounded-xl p-4"
                aria-label={filtersTitle}
              >
                <div>
                  <h3 className="text-sm font-semibold">{filtersTitle}</h3>
                  {filtersHint && <p className="text-text-tertiary mt-1 text-xs">{filtersHint}</p>}
                </div>
                <div className={FILTERS_LAYOUT_CLASS}>{filters}</div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      )}

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={f.clear}
              aria-label={`Quitar filtro ${f.label}: ${f.text}`}
              className="bg-bg-overlay text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors duration-150 outline-none"
            >
              <span className="truncate">
                {f.label}: {f.text}
              </span>
              <X aria-hidden className="size-3 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {hint && <p className="text-text-tertiary text-xs">{hint}</p>}
    </div>
  );
}
