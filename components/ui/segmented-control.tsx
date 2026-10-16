'use client';

/**
 * SegmentedControl — riel con pastilla activa que se desliza (animación sobre
 * `transform: translateX`, no solo cambio de color). Selección única excluyente.
 *
 * Variantes:
 * - `switch` (default): riel recesado `bg-muted` y pastilla sólida elevada
 *   (`bg-card` + sombra), estilo iOS/Vercel. Es el selector de vista de
 *   toda lista o tabla (Todo / Abiertas / …, Lista / Kanban). El texto activo es
 *   neutro (`text-foreground`) salvo tono explícito por opción.
 * - `tint`: riel `bg-muted` y pastilla neutra (`bg-card` + ring del borde); el
 *   tono va solo en el texto (Pastoreo y Achiote nunca como relleno).
 *   Solo para opciones excluyentes dentro de un formulario.
 * - `glass`: riel `bg-muted` en cápsula (sin vidrio) y la pastilla activa como
 *   gota de liquid glass (`.liquid-glass-thumb`) ENCIMA de las etiquetas: en
 *   Chromium refracta y, al deslizarse, dobla las letras que cruza. Deja pasar
 *   los clics. Solo el selector de colas de Pedidos (Alex 25/09/2026,
 *   docs/01-sistema §8).
 *
 * El indicador es un único elemento absoluto cuyo `translateX` = índice activo
 * × su propio ancho, así un mismo componente sirve para N segmentos de ancho
 * uniforme.
 *
 * `value={null}` = sin selección: ningún segmento activo y sin pastilla (p. ej.
 * un paso que obliga a elegir antes de revelar el resto del formulario). Al
 * elegir por primera vez la pastilla entra con un fade breve.
 *
 * **Cuando no cabe** (Alex 28/09/2026): los selectores de vista (`switch` y
 * `glass`) se convierten en lista desplegable en lugar de esconder la mitad de
 * las colas detrás de un scroll horizontal que nadie ve. La decisión se mide
 * contra el ancho disponible, no contra un breakpoint, así depende del largo
 * real de las etiquetas —que cambian con los conteos— y no de adivinar. El
 * `tint` no colapsa: son opciones de un formulario y deben verse todas.
 */

import * as React from 'react';
import { type LucideIcon } from 'lucide-react';

import { LiquidGlassRefraction } from '@/components/shell/LiquidGlassRefraction';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

export type SegmentedTone = 'brand' | 'success' | 'danger' | 'warning' | 'info';

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** Color de la pastilla y del texto activo. Default `brand` (emerald). */
  tone?: SegmentedTone;
  /** Pinta el label con el tono también cuando el segmento está inactivo
   *  (ej. conteo urgente que debe verse aunque no sea el tab activo). */
  tintInactive?: boolean;
};

// Pastilla flotante del `tint`: neutra en todos los tonos (tema La Yema: el
// color de estado va en el texto, nunca de relleno).
const TINT_INDICATOR_CLASS = 'bg-card shadow-sm ring-border';

const TEXT_TONE: Record<SegmentedTone, string> = {
  brand: 'text-foreground',
  success: 'text-success-text',
  danger: 'text-danger-text',
  warning: 'text-warning-text',
  info: 'text-info-text',
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  variant = 'switch',
  collapse,
  'aria-label': ariaLabel,
}: {
  options: SegmentedOption<T>[];
  /** `null` = sin selección (ningún segmento activo, sin pastilla). */
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  /** `switch` (default) para selectores de vista; `tint` solo dentro de formularios; `glass` en Pedidos. */
  variant?: 'tint' | 'switch' | 'glass';
  /**
   * Caer a lista desplegable cuando los segmentos no caben. Encendido por
   * defecto en los selectores de vista (`switch` y `glass`) y apagado en
   * `tint`, que son opciones de un formulario y deben verse todas a la vez.
   */
  collapse?: boolean;
  'aria-label'?: string;
}) {
  const count = options.length;
  const activeIndex = options.findIndex((o) => o.value === value);
  const hasActive = activeIndex >= 0;
  const glass = variant === 'glass';
  const thumbRef = React.useRef<HTMLSpanElement>(null);
  const filterId = `segmented-glass-${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  // La pastilla solo se desvanece cuando el usuario elige desde "sin selección";
  // si el control monta ya con valor (el caso común) aparece en seco, como
  // siempre. Se enciende en el click, en el mismo batch que el onChange del
  // padre, así la pastilla monta ya con la clase de entrada.
  const [fadeIn, setFadeIn] = React.useState(false);

  const collapsible = collapse ?? variant !== 'tint';
  const rootRef = React.useRef<HTMLDivElement>(null);
  const ghostRef = React.useRef<HTMLSpanElement>(null);
  const [tight, setTight] = React.useState(false);
  const labels = options.map((o) => o.label).join('|');

  // ¿Caben los segmentos en el ancho que hay? Se compara contra un fantasma
  // que SIEMPRE está montado (aunque se muestre la lista desplegable), así la
  // medida no depende de lo que se está pintando y no entra en bucle.
  React.useEffect(() => {
    if (!collapsible) return;
    const root = rootRef.current;
    const ghost = ghostRef.current;
    const host = root?.parentElement;
    if (!root || !ghost || !host) return;
    const measure = () => {
      const cs = getComputedStyle(host);
      const avail =
        host.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      // +6 = el `p-[3px]` del riel; +1 de tolerancia por el redondeo.
      setTight(ghost.scrollWidth + 7 > avail);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(ghost);
    return () => observer.disconnect();
  }, [collapsible, labels]);

  /* Caja de 0×0 con `overflow: hidden`: mide sin ocupar lugar y sin ensanchar
     el scroll horizontal del contenedor. */
  const ghost = collapsible ? (
    <span aria-hidden className="pointer-events-none absolute top-0 left-0 size-0 overflow-hidden">
      <span ref={ghostRef} className="flex whitespace-nowrap">
        {options.map((opt) => (
          <span key={opt.value} className="px-3 py-1.5 text-sm font-semibold">
            {opt.icon && <span className="mr-1.5 inline-block size-3.5" />}
            {opt.label}
          </span>
        ))}
      </span>
    </span>
  ) : null;

  if (collapsible && tight) {
    // El `className` del consumidor dimensiona el RIEL (`w-max` para que el
    // contenedor lo scrollee): no aplica aquí. La lista va del ancho de su
    // etiqueta, para leerse como un control más de la fila, no como un campo.
    return (
      <div ref={rootRef} className="relative">
        {ghost}
        <Select value={value ?? undefined} onValueChange={(v) => onChange(v as T)}>
          <SelectTrigger aria-label={ariaLabel} className="h-9 w-fit max-w-full">
            <SelectValue placeholder="Elige una vista" />
          </SelectTrigger>
          <SelectContent>
            {options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'relative grid w-full gap-0 p-[3px]',
        // En `glass` el riel es el de siempre (sin vidrio), en cápsula para la gota.
        glass ? 'bg-muted rounded-full' : 'bg-muted rounded-lg',
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {ghost}
      {/* Pastilla activa flotante: anima su translateX al cambiar de segmento.
          Sin selección no se pinta; al elegir por primera vez entra con un fade. */}
      {hasActive && (
        <span
          ref={thumbRef}
          aria-hidden
          className={cn(
            'pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] transition-[transform,background-color]',
            glass
              ? 'liquid-glass-thumb rounded-full duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]'
              : cn(
                  'rounded-md ring-1 ring-inset',
                  'duration-200 ease-out',
                  variant === 'switch' ? 'bg-card shadow-sm ring-border' : TINT_INDICATOR_CLASS,
                ),
            fadeIn && 'animate-in fade-in-0 motion-reduce:animate-none',
          )}
          style={{
            width: `calc((100% - 6px) / ${count})`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        />
      )}
      {glass && hasActive && (
        <LiquidGlassRefraction
          targetRef={thumbRef}
          filterId={filterId}
          bevel={9}
          refraction={0.55}
          dispersion={0.015}
          verticalScale={0.15}
        />
      )}
      {options.map((opt) => {
        const active = opt.value === value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              if (!hasActive) setFadeIn(true);
              onChange(opt.value);
            }}
            className={cn(
              'relative z-10 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm outline-none transition-colors focus-visible:shadow-focus',
              glass ? 'rounded-full' : 'rounded-md',
              active
                ? cn(
                    'font-semibold',
                    variant !== 'tint' && !opt.tone
                      ? 'text-foreground'
                      : TEXT_TONE[opt.tone ?? 'brand'],
                  )
                : cn(
                    'text-muted-foreground hover:text-foreground',
                    opt.tintInactive && opt.tone && TEXT_TONE[opt.tone],
                  ),
            )}
          >
            {Icon && <Icon className="size-3.5" strokeWidth={1.5} />}
            {/* Fantasma en font-semibold: reserva el ancho de la etiqueta en
                negritas para que el riel no cambie de tamaño (ni «brinque»)
                cuando el activo cambia de peso (Alex 10/09). */}
            <span className="relative inline-block whitespace-nowrap">
              <span aria-hidden className="invisible block font-semibold">
                {opt.label}
              </span>
              <span className="absolute inset-0 flex items-center justify-center">{opt.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
