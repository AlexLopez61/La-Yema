'use client';

/**
 * Molde de la vista híbrida "lista + ficha en panel" de Finanzas (Movimientos,
 * Pendientes, Cuentas; UI_UX_VERCEL §Finanzas), compartido con el detalle de
 * proyecto (Cotizaciones, Etapas, Cobros y pagos; 09/09/2026):
 *
 *  - `HybridSplit`: dos cards independientes (`rounded-2xl`, sin sombra)
 *    separadas por `gap-4`; la lista se comprime y el panel de
 *    380/420px entra por la derecha con la transición de 300 ms.
 *    El último detalle se retiene durante la salida con su ancho, para que
 *    la ficha solo se corra de lado y se desvanezca sin recomponerse.
 *  - `DetailPanelFrame`: cuerpo scrolleable (AutoHideScrollArea) con toolbar
 *    de liquid glass sticky (cerrar a la izquierda, acciones a la derecha),
 *    hermano del encabezado de la vista. Abajo no hay nada: el contenido
 *    llega hasta el borde (Alex 27/09/2026).
 *  - `PanelHero`, `PanelHeroHead`, `PanelTile`, `PanelFoot`, `PanelSubCard`:
 *    hero plano (bg-surface sin borde en claro), tile de monto, pie de
 *    auditoría y sub-cards planas. Sin sombra.
 *  - `SplitActionButton`: primario Yema «Acción | ⌄» con el resto detrás del
 *    chevron (panelChrome.ts).
 */

import * as React from 'react';
import { ChevronDown, MoreHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AutoHideScrollArea } from '@/components/shared/AutoHideScrollArea';
import { LiquidGlassRefraction } from '@/components/shell/LiquidGlassRefraction';
import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { SPLIT_MENU_TRIGGER_CLASS } from '@/components/shared/panelChrome';
import { PanelCloseControl } from '@/components/shared/PanelCloseControl';
import { useSwipeToDismiss } from '@/components/shared/useSwipeToDismiss';
import { useClaimMobileBar } from '@/components/shell/MobileTabBar';
import { useIsDesktop } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

export { SPLIT_ACTION_CLASS } from '@/components/shared/panelChrome';

// ---------------------------------------------------------------------------
// Split lista + panel
// ---------------------------------------------------------------------------

/**
 * Ancho del CONTENIDO del panel en la variante `wide`, congelado: al cerrar,
 * el panel se encoge a 0 en 300 ms, así que un contenido `w-full` se
 * recompondría mientras se va (el texto se reacomoda y la ficha crece hacia
 * abajo hasta el tope del scroll). Se calcula contra el `@container` del
 * split —que no cambia al cerrar— como «lo que no ocupa la lista»: mismo ancho
 * que resuelve el flex con el panel abierto, así que la ficha solo se desliza
 * de lado y se desvanece, recortada por el `overflow-hidden` del panel.
 * Sin `wide` el contenido ya lleva los 380/420 px fijos y no se recompone.
 */
const WIDE_CONTENT_WIDTH = 'calc(100cqw - clamp(300px, 36cqw, 420px) - 1rem)';

export function HybridSplit({
  open,
  panelKey,
  list,
  panel,
  onClose,
  containerName = 'detail',
  className,
  listClassName,
  wide = false,
}: {
  open: boolean;
  /** Identidad del detalle: remonta la entrada al cambiar de selección. */
  panelKey: string | null;
  list: React.ReactNode;
  panel: React.ReactNode;
  /**
   * Cierra la ficha. En celular habilita arrastrarla hacia la derecha para
   * salir; sin él solo cierra el «Volver» de su toolbar.
   */
  onClose?: () => void;
  /** Nombre del @container del panel (queries `@2xl/<name>`). */
  containerName?: string;
  className?: string;
  /** Clases extra de la tarjeta de la lista (p. ej. la sombra de Ventas y Cotizaciones). */
  listClassName?: string;
  /**
   * Panel ANCHO (molde del split de Órdenes de trabajo): la lista se comprime
   * a `clamp(300px, 36cqw, 420px)` y el panel toma el resto. Para fichas
   * grandes (WorkOrderDetail) que no caben en 380/420 px.
   */
  wide?: boolean;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();
  // En celular la ficha ocupa la pantalla: mientras esté abierta, la barra
  // inferior se retira (su «Volver» y su primaria mandan) y la lista de atrás
  // queda fuera del alcance del teclado y del lector de pantalla.
  useClaimMobileBar(open);
  useSwipeToDismiss(panelRef, { enabled: open, onDismiss: onClose });

  // Retiene el último detalle durante la animación de salida.
  const [retained, setRetained] = React.useState<React.ReactNode>(null);
  if (panel && panel !== retained) setRetained(panel);
  const displayed = panel ?? retained;
  const [retainedKey, setRetainedKey] = React.useState(panelKey);
  if (panelKey && panelKey !== retainedKey) setRetainedKey(panelKey);

  return (
    <div className={cn('@container relative flex min-h-0 flex-col', className)}>
      <div
        className={cn(
          'relative flex min-h-0 flex-col transition-[column-gap] duration-300 ease-out motion-reduce:transition-none lg:flex-row lg:items-start',
          open ? 'lg:gap-x-4' : 'lg:gap-x-0',
        )}
      >
        <div
          className={cn(
            DETAIL_CARD_CLASS,
            'flex min-w-0 flex-col overflow-hidden transition-[width,opacity,visibility] duration-300 ease-out motion-reduce:transition-none lg:flex lg:shrink-0',
            listClassName,
            open
              ? wide
                ? 'lg:w-[clamp(300px,36cqw,420px)]'
                : 'lg:w-[calc(100cqw-396px)] xl:w-[calc(100cqw-436px)]'
              : 'lg:w-full',
          )}
          // La ficha de celular la tapa por completo: nada de atrás se toca.
          inert={open && !isDesktop}
        >
          {list}
        </div>

        <div
          aria-hidden={!open}
          inert={!open}
          ref={panelRef}
          className={cn(
            // OJO: `translate` va en la lista. En Tailwind v4 los utilitarios
            // `translate-x-*` escriben la propiedad `translate`, no `transform`,
            // así que una transición que solo nombraba `transform` no animaba
            // nada: el panel saltaba de 0 a 100 % en un cuadro (Alex 28/09/2026).
            'transition-[width,opacity,transform,translate,visibility] duration-300 ease-out motion-reduce:translate-none motion-reduce:transition-none',
            // Celular: la ficha ES la pantalla y entra y sale por la derecha,
            // con sombra de overlay para que se lea por encima de la lista
            // mientras se desliza. `touch-pan-y` deja el scroll vertical al
            // navegador y nos manda el horizontal, que es el gesto para salir
            // (`useSwipeToDismiss`).
            'max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:shadow-lg max-lg:touch-pan-y',
            // Escritorio: panel sticky junto a la lista, como siempre.
            'lg:sticky lg:top-4 lg:min-h-0 lg:min-w-0 lg:self-start lg:overflow-hidden lg:rounded-2xl',
            wide ? 'lg:min-w-0 lg:flex-1' : 'lg:shrink-0',
            open
              ? cn(
                  'max-lg:visible max-lg:translate-x-0',
                  'lg:visible lg:flex lg:shrink-0 lg:translate-x-0 lg:opacity-100',
                  !wide && 'lg:w-[380px] xl:w-[420px]',
                )
              : cn(
                  'max-lg:invisible max-lg:translate-x-full',
                  'lg:invisible lg:static lg:w-0 lg:translate-x-3 lg:opacity-0',
                ),
          )}
        >
          {displayed && (
            <div
              className={cn(
                'bg-bg-overlay relative flex w-full min-w-0 shrink-0 flex-col',
                'max-lg:h-full',
                'lg:rounded-2xl lg:overflow-hidden',
                wide ? 'lg:w-[var(--panel-content-w)]' : 'lg:w-[380px] xl:w-[420px]',
              )}
              style={
                {
                  containerType: 'inline-size',
                  containerName,
                  ...(wide ? { '--panel-content-w': WIDE_CONTENT_WIDTH } : null),
                } as React.CSSProperties
              }
            >
              <div
                key={retainedKey ?? 'panel'}
                // En celular el deslizamiento lo hace el panel entero: aquí
                // sobraría y se vería doble.
                className="animate-in fade-in slide-in-from-right-2 min-h-0 duration-300 motion-reduce:animate-none max-lg:flex max-lg:h-full max-lg:animate-none max-lg:flex-col"
              >
                {displayed}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Marco de la ficha
// ---------------------------------------------------------------------------

export function DetailPanelFrame({
  headingId,
  onClose,
  actions,
  children,
}: {
  headingId?: string;
  onClose: () => void;
  /** Acciones a la derecha del toolbar (SplitActionButton, ghost…). */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const toolbarRef = React.useRef<HTMLDivElement>(null);
  const filterId = `panel-glass-${React.useId().replace(/[^a-zA-Z0-9-]/g, '')}`;

  return (
    <section
      aria-labelledby={headingId}
      className="relative flex min-h-0 flex-col max-lg:h-full max-lg:flex-1"
    >
      {/* En celular la ficha ES la pantalla (`HybridSplit` la saca a
          `fixed inset-0`), así que su scroll interno es el scroll de la
          pantalla: la altura la da la cadena flex, no un `max-h` de 70vh
          dentro de la página, que era lo que se sentía atorado (Alex
          27/09/2026). `overscroll-contain` evita que el gesto siga de largo
          en la lista de atrás. Desde `lg` vuelve a ser un panel acotado. */}
      <AutoHideScrollArea
        className="min-h-0 flex-1"
        viewportClassName="max-lg:overscroll-contain lg:max-h-[calc(100vh-7rem)]"
        contentClassName="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        {/* Cápsula de vidrio de la ficha (Alex 27/09/2026), hermana del
            encabezado de la vista: el contenido pasa POR DETRÁS al scrollear.
            `-mt-2` la deja a 8 px del borde del `p-4`, los mismos de `top-2`,
            así no brinca al pegarse. `mb-6` le da más aire que el que separa
            las cards entre sí, para que se lea como encabezado y no como una
            tarjeta más (Alex 28/09/2026); pisa el `space-y-4` del contenedor.
            El radio es el de las cards (`rounded-2xl`, Alex 28/09/2026), no
            la cápsula del shell. El filtro de refracción es propio (`useId`)
            porque se calcula a la medida del elemento; lee el radio del
            elemento, así que se ajusta solo. */}
        <div
          ref={toolbarRef}
          className="liquid-glass sticky top-2 z-20 -mt-2 mb-6 flex h-12 items-center gap-2 rounded-2xl px-2"
        >
          <LiquidGlassRefraction targetRef={toolbarRef} filterId={filterId} />
          <PanelCloseControl onClose={onClose} />
          <div className="ml-auto flex min-w-0 items-center gap-2">{actions}</div>
        </div>
        {children}
      </AutoHideScrollArea>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Hero, tile, pie, sub-cards
// ---------------------------------------------------------------------------

/** Card plana del hero (blanco sobre el gris del panel; borde solo en oscuro). */
export function PanelHero({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('bg-bg-surface rounded-2xl', className)}>{children}</div>;
}

/** Franja de identidad: icono/avatar + título + subline, y badges debajo. */
export function PanelHeroHead({
  lead,
  title,
  subtitle,
  badges,
  headingId,
  headingRef,
}: {
  lead: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  headingId?: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="border-border-subtle flex flex-col gap-2.5 border-b px-4 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        {lead}
        <div className="min-w-0">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="text-text-primary text-sm font-semibold break-words outline-none"
          >
            {title}
          </h2>
          {subtitle && <p className="text-text-tertiary text-xs break-words">{subtitle}</p>}
        </div>
      </div>
      {badges && <div className="flex flex-wrap items-center gap-1.5">{badges}</div>}
    </div>
  );
}

/** Tile del valor principal: mismo fondo de la card, sin borde ni sombra. */
export function PanelTile({
  label,
  value,
  sub,
  valueClassName,
  children,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  valueClassName?: string;
  /** Contenido extra bajo el valor (barra de avance, etc.). */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('bg-bg-surface flex flex-col gap-1 rounded-2xl p-4 shadow-none', className)}>
      <p className="text-text-secondary text-xs">{label}</p>
      <p
        className={cn(
          'text-text-primary font-display text-3xl font-extrabold tracking-tight tabular-nums',
          valueClassName,
        )}
      >
        {value}
      </p>
      {children}
      {sub && <p className="text-text-tertiary text-xs">{sub}</p>}
    </div>
  );
}

/** Pie de auditoría del hero («Registrado por · avatar · fecha»). */
export function PanelFoot({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-border-subtle text-text-tertiary flex flex-wrap items-center gap-1.5 border-t px-4 py-2.5 text-xs">
      {children}
    </div>
  );
}

/** Sub-card plana: h3 semibold + acción opcional + contenido. */
export function PanelSubCard({
  title,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('bg-bg-surface rounded-2xl p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-text-primary text-sm font-semibold">{title}</h3>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** Enlace pequeño de acción en cabeceras de sub-card («Editar partidas ✎»). */
export function PanelLinkAction({
  onClick,
  icon: Icon,
  children,
}: {
  onClick: () => void;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-text-secondary hover:text-text-primary inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm text-xs outline-none transition-colors focus-visible:shadow-focus"
    >
      {children}
      {Icon && <Icon className="size-3.5" strokeWidth={1.5} />}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Botón dividido
// ---------------------------------------------------------------------------

/**
 * «Acción | ⌄»: `primary` es el segmento principal (button o Link con
 * SPLIT_ACTION_CLASS); `menu` son DropdownMenuItem. Sin primario, el menú se
 * abre desde un botón ⋯ ghost; sin menú, el primario va solo.
 */
export function SplitActionButton({
  primary,
  menu,
  menuLabel = 'Más acciones',
}: {
  primary: React.ReactNode | null;
  menu?: React.ReactNode[];
  menuLabel?: string;
}) {
  const items = (menu ?? []).filter(Boolean);
  if (!primary) {
    if (items.length === 0) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={menuLabel}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <span className="inline-flex h-8 shrink-0 items-stretch overflow-hidden rounded-md bg-primary text-primary-foreground shadow-xs">
      {primary}
      {items.length > 0 && (
        <>
          <span className="w-px bg-primary-foreground/30" aria-hidden="true" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={menuLabel} className={SPLIT_MENU_TRIGGER_CLASS}>
                <ChevronDown className="size-3.5" strokeWidth={1.5} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {items}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Tabla del master (molde Movimientos): header delgado, filas con halo
// ---------------------------------------------------------------------------

export const TABLE_HEAD_CLASS =
  'border-border-subtle text-text-tertiary grid h-9 items-center gap-x-4 border-b px-4 text-xs';

/**
 * Fila de la tabla: zebra, hover de tinte y seleccionada solo con fondo
 * (sin halo) más `SelectedStripe`.
 */
export function tableRowClass(selected: boolean, zebra: boolean): string {
  return cn(
    'border-border-subtle relative grid min-h-16 cursor-pointer items-center gap-x-4 border-b px-4 text-left outline-none transition-colors duration-150 last:border-0 focus-visible:shadow-focus motion-reduce:transition-none',
    selected ? 'bg-bg-elevated' : cn('hover:bg-row-hover', zebra && 'bg-bg-base'),
  );
}

export function TableFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-border-subtle text-text-tertiary flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs">
      {children}
    </div>
  );
}
