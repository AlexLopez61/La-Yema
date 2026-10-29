'use client';

import { Check, Egg, X } from 'lucide-react';
import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DETAIL_CARD_CLASS, KpiTile } from '@/components/shared/DetailCard';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { StatusPill } from '@/components/shared/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';
import { CopyJSXButton } from '../_components/CopyJSXButton';
import { Section } from '../_components/Section';
import { Subsection } from '../_components/Subsection';

// ---------------------------------------------------------------------------
// Lectura de tokens en tiempo de ejecución
// ---------------------------------------------------------------------------

/**
 * Los valores mostrados NO se escriben a mano: se leen del `:root` con
 * `getComputedStyle` en el cliente y se vuelven a leer cuando next-themes
 * cambia la clase `.dark` del `<html>`. Así la sección nunca se desactualiza
 * respecto a `app/globals.css`.
 */
function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-theme'],
  });
  return () => observer.disconnect();
}

function readCssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Valor resuelto de una variable CSS en el tema activo; vacío en el servidor. */
function useCssVar(name: string): string {
  return useSyncExternalStore(
    subscribeToTheme,
    () => readCssVar(name),
    () => '',
  );
}

// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------

type SwatchPreview = 'fill' | 'border' | 'text';

type TokenSwatchDef = {
  /** Variable CSS del sistema (`--ds-*`) que se lee en tiempo de ejecución. */
  token: string;
  /** Utilidad de Tailwind que se escribe en los componentes. */
  utility: string;
  preview: SwatchPreview;
};

type TokenGroup = {
  title: string;
  hint: string;
  swatches: TokenSwatchDef[];
};

const COLOR_GROUPS: TokenGroup[] = [
  {
    title: 'Superficies',
    hint: 'Base neutra en blanco y grises sin tinte (Alex 28/10/2026): nada de crema, beige ni café. Background es el piso de la app; card el de tarjetas, KPIs, tablas y barra lateral; recessed las filas alternas y los campos sobre una card; muted la fila seleccionada, el panel, los chips y las pistas; border separa. Tarjetas sin borde ni sombra: se separan por el tono.',
    swatches: [
      { token: '--background', utility: 'bg-background', preview: 'fill' },
      { token: '--card', utility: 'bg-card', preview: 'fill' },
      { token: '--recessed', utility: 'bg-recessed', preview: 'fill' },
      { token: '--muted', utility: 'bg-muted', preview: 'fill' },
      { token: '--border', utility: 'border-border', preview: 'border' },
      { token: '--border-strong', utility: 'border-border-strong', preview: 'border' },
    ],
  },
  {
    title: 'Texto',
    hint: 'Nunca blanco puro, nunca Yema como texto sobre fondo claro. Foreground (tinta neutra) para títulos y valores; soft para navegación, labels y estados; muted para texto secundario, encabezados de tabla y folios; subtle solo iconos decorativos y placeholders; link = foreground para enlaces y el icono del menú activo (un enlace sin icono va subrayado).',
    swatches: [
      { token: '--foreground', utility: 'text-foreground', preview: 'text' },
      { token: '--soft-foreground', utility: 'text-soft-foreground', preview: 'text' },
      { token: '--muted-foreground', utility: 'text-muted-foreground', preview: 'text' },
      { token: '--subtle-foreground', utility: 'text-subtle-foreground', preview: 'text' },
      { token: '--link', utility: 'text-link', preview: 'text' },
    ],
  },
  {
    title: 'Acción',
    hint: 'La Yema es el único acento fuerte: como relleno, solo el botón primario (uno por vista), siempre con texto Tinta (primary-foreground); también la serie de datos actual (chart-1). Los enlaces, el icono del menú activo y el foco van en tinta neutra (link y ring = foreground). Nunca texto blanco o Cascarón sobre Yema.',
    swatches: [
      { token: '--primary', utility: 'bg-primary', preview: 'fill' },
      { token: '--primary-foreground', utility: 'bg-primary-foreground', preview: 'fill' },
      { token: '--primary-hover', utility: 'bg-primary-hover', preview: 'fill' },
      { token: '--ring', utility: 'bg-ring', preview: 'fill' },
    ],
  },
  {
    title: 'Estados',
    hint: 'Pastoreo = positivo y Achiote = alerta (atención y peligro comparten el Achiote), solo como texto, punto pequeño o el huevo del código de producto; nunca de fondo de tarjeta ni pastilla rellena. info-dot es la Yema («en ruta»). destructive-soft es solo para avisos. Estados en tablas: punto + texto.',
    swatches: [
      { token: '--success', utility: 'text-success', preview: 'text' },
      { token: '--success-dot', utility: 'bg-success-dot', preview: 'fill' },
      { token: '--destructive', utility: 'text-destructive', preview: 'text' },
      { token: '--destructive-dot', utility: 'bg-destructive-dot', preview: 'fill' },
      { token: '--destructive-soft', utility: 'bg-destructive-soft', preview: 'fill' },
      { token: '--info-dot', utility: 'bg-info-dot', preview: 'fill' },
      { token: '--neutral-dot', utility: 'bg-neutral-dot', preview: 'fill' },
    ],
  },
  {
    title: 'Código de producto',
    hint: 'Un huevo pequeño junto al nombre del producto, tan discreto como un punto de estado: blanco = crema con contorno Tinta, rojo = Achiote. En oscuro el contorno del rojo se aclara porque el Achiote da 2.7:1 sobre la card. Nunca una pastilla de color.',
    swatches: [
      { token: '--producto-blanco', utility: 'bg-producto-blanco', preview: 'fill' },
      { token: '--producto-blanco-borde', utility: 'bg-producto-blanco-borde', preview: 'fill' },
      { token: '--producto-rojo', utility: 'bg-producto-rojo', preview: 'fill' },
      { token: '--producto-rojo-borde', utility: 'bg-producto-rojo-borde', preview: 'fill' },
    ],
  },
  {
    title: 'Gráficas',
    hint: '1 serie actual (Yema), 2 comparativo (gris claro), 3 barras neutras (gris medio), 4 excepción (Achiote), 5 resaltado («hoy», en tinta). Reportes: ingresos y ventas en chart-1, egresos en chart-3 (par revalidado el 28/10/2026).',
    swatches: [
      { token: '--chart-1', utility: 'bg-chart-1', preview: 'fill' },
      { token: '--chart-2', utility: 'bg-chart-2', preview: 'fill' },
      { token: '--chart-3', utility: 'bg-chart-3', preview: 'fill' },
      { token: '--chart-4', utility: 'bg-chart-4', preview: 'fill' },
      { token: '--chart-5', utility: 'bg-chart-5', preview: 'fill' },
    ],
  },
  {
    title: 'Alias del kit · fondos y bordes',
    hint: 'Sin valores propios: apuntan a la paleta de arriba para que las vistas existentes tomen el tema. Código nuevo usa los nombres de arriba.',
    swatches: [
      { token: '--ds-bg-base', utility: 'bg-bg-base', preview: 'fill' },
      { token: '--ds-bg-surface', utility: 'bg-bg-surface', preview: 'fill' },
      { token: '--ds-bg-elevated', utility: 'bg-bg-elevated', preview: 'fill' },
      { token: '--ds-bg-overlay', utility: 'bg-bg-overlay', preview: 'fill' },
      { token: '--ds-border-subtle', utility: 'border-border-subtle', preview: 'border' },
      { token: '--ds-border-default', utility: 'border-border-default', preview: 'border' },
    ],
  },
  {
    title: 'Alias del kit · texto y semánticos',
    hint: 'text-text-* resuelve a foreground, soft, muted y subtle. Los *-subtle son neutros (muted) hasta que Badge pase a punto + texto; *-text conserva el color; warning y danger son el mismo Achiote.',
    swatches: [
      { token: '--ds-text-primary', utility: 'text-text-primary', preview: 'text' },
      { token: '--ds-text-secondary', utility: 'text-text-secondary', preview: 'text' },
      { token: '--ds-text-tertiary', utility: 'text-text-tertiary', preview: 'text' },
      { token: '--ds-text-disabled', utility: 'text-text-disabled', preview: 'text' },
      { token: '--ds-success-text', utility: 'text-success-text', preview: 'text' },
      { token: '--ds-danger-text', utility: 'text-danger-text', preview: 'text' },
      { token: '--ds-brand-text', utility: 'text-brand-text', preview: 'text' },
      { token: '--ds-success-subtle', utility: 'bg-success-subtle', preview: 'fill' },
    ],
  },
];

const SYSTEM_FAMILY = ['bg-bg-*', 'text-text-*', 'border-border-*', 'bg-*-subtle', 'text-*-text'];

const SHADCN_FAMILY = [
  'bg-background',
  'bg-card',
  'text-foreground',
  'text-soft-foreground',
  'text-muted-foreground',
  'text-link',
  'border',
  'bg-muted',
  'hover:bg-accent',
  'text-success',
  'bg-success-dot',
  'text-destructive',
  'bg-destructive-dot',
];

/** Paleta oficial del manual (pág. 10), leída y pintada de `--dh-*`: desde el
    28/10/2026 los tokens de fondo y texto son grises sin tinte y ya no la
    llevan tal cual. Es el único lugar fuera de globals.css que la nombra. */
const BRAND_PALETTE = [
  {
    name: 'Tinta',
    token: '--dh-tinta',
    role: 'Logotipo y textos de marca. En la app, texto sobre Yema y contorno del huevo blanco.',
  },
  {
    name: 'Yema',
    token: '--dh-yema',
    role: 'El único acento fuerte: botón primario, serie de datos actual y punto «en ruta».',
  },
  {
    name: 'Achiote',
    token: '--dh-achiote',
    role: 'Alertas, como texto o punto. Huevo rojo del código de producto.',
  },
  {
    name: 'Pastoreo',
    token: '--dh-pastoreo',
    role: 'Positivo, como texto o punto.',
  },
  {
    name: 'Café tostado',
    token: '--dh-cafe',
    role: 'Textos secundarios de las piezas de marca; la interfaz no lo usa.',
  },
  {
    name: 'Cascarón',
    token: '--dh-cascaron',
    role: 'Fondo de las piezas de marca y huevo blanco; ya no es fondo de la app.',
  },
];

/** Proporción del manual para piezas de marca; en la interfaz manda ≈ 95/5. */
const BRAND_PROPORTION = [
  { name: 'Cascarón', pct: 50, token: '--dh-cascaron' },
  { name: 'Tinta', pct: 22, token: '--dh-tinta' },
  { name: 'Yema', pct: 12, token: '--dh-yema' },
  { name: 'Achiote', pct: 8, token: '--dh-achiote' },
  { name: 'Pastoreo', pct: 5, token: '--dh-pastoreo' },
  { name: 'Café', pct: 3, token: '--dh-cafe' },
];

const FONT_FAMILIES = [
  {
    utility: 'font-sans',
    family: 'Instrument Sans',
    use: 'Texto de interfaz: 400 texto; 600 títulos de card, énfasis, botones, ítem activo y encabezados de tabla; 700 solo si hace falta un nivel más. Nunca 500.',
    sampleClass: 'font-sans text-2xl font-semibold',
    sample: 'Pedidos de hoy',
  },
  {
    utility: 'font-display font-extrabold',
    family: 'Bricolage Grotesque 800',
    use: 'H1 de PageHeader (30 px, tracking-tight) y cifras de KPI (text-xl md:text-3xl, tabular-nums). Siempre con font-extrabold: solo se carga el 800.',
    sampleClass: 'font-display text-[30px] font-extrabold tracking-tight',
    sample: 'Configuración',
  },
  {
    utility: 'font-voz italic',
    family: 'Instrument Serif itálica',
    use: 'La voz de la doña: frases cortas en estados vacíos y 404. Nunca párrafos, tablas, formularios, botones ni cifras.',
    sampleClass: 'font-voz text-2xl italic',
    sample: 'Hoy todavía no hay pedidos.',
  },
];

type TypeStep = {
  utility: string;
  size: number;
  leading: number;
  weights: string;
  use: string;
  sampleClass: string;
  sample: string;
};

const TYPE_SCALE: TypeStep[] = [
  {
    utility: 'text-xs',
    size: 11,
    leading: 1.4,
    weights: '400',
    use: 'Metadata, encabezados de tabla, sublines, badges, folios',
    sampleClass: 'text-xs',
    sample: 'Creado el 12/09/2026 por María Pérez',
  },
  {
    utility: 'text-sm',
    size: 13,
    leading: 1.5,
    weights: '400 · 600',
    use: 'Cuerpo en listas, labels, títulos de card',
    sampleClass: 'text-sm font-semibold',
    sample: 'Pintura de fachada · Casa Montejo',
  },
  {
    utility: 'text-base',
    size: 14,
    leading: 1.5,
    weights: '400',
    use: 'Cuerpo por defecto, labels de formularios grandes',
    sampleClass: 'text-base',
    sample: 'La cotización incluye materiales y mano de obra.',
  },
  {
    utility: 'text-lg',
    size: 16,
    leading: 1.5,
    weights: '600',
    use: 'Títulos de modal',
    sampleClass: 'text-lg font-semibold',
    sample: 'Registrar cobro',
  },
  {
    utility: 'text-xl',
    size: 18,
    leading: 1.4,
    weights: '600 · 800',
    use: 'Heading 3 (600); cifra de KPI en celular (Bricolage 800)',
    sampleClass: 'text-xl font-semibold',
    sample: 'Cotizaciones aprobadas',
  },
  {
    utility: 'text-2xl',
    size: 22,
    leading: 1.3,
    weights: '600',
    use: 'Heading 2',
    sampleClass: 'text-2xl font-semibold tracking-tight',
    sample: 'Resumen del mes',
  },
  {
    utility: 'text-3xl',
    size: 28,
    leading: 1.2,
    weights: '800',
    use: 'Cifra de KPI desde md y tile de monto (Bricolage 800, tabular-nums)',
    sampleClass: 'font-display text-3xl font-extrabold tracking-tight tabular-nums',
    sample: formatCurrency(48720),
  },
  {
    utility: 'text-4xl',
    size: 36,
    leading: 1.1,
    weights: '600',
    use: 'Valor hero',
    sampleClass: 'text-4xl font-semibold tracking-tight tabular-nums',
    sample: formatCurrency(1250000),
  },
];

const WEIGHTS = [
  { utility: 'font-normal', weight: 400, use: 'Cuerpo y sublines' },
  {
    utility: 'font-semibold',
    weight: 600,
    use: 'Labels, valores, montos, nombres dentro de filas, botones, ítem activo, encabezados de tabla y títulos',
  },
  {
    utility: 'font-bold',
    weight: 700,
    use: 'Solo si hace falta un nivel más sobre el 600',
  },
  {
    utility: 'font-display font-extrabold',
    weight: 800,
    use: 'Solo Bricolage: H1 de PageHeader y cifras de KPI',
  },
];

/** Pares de texto que la especificación mide (apéndice A), calculados en vivo. */
const CONTRAST_PAIRS = [
  { label: 'Texto principal sobre fondo', fg: '--foreground', bg: '--background' },
  { label: 'Texto principal sobre tarjeta', fg: '--foreground', bg: '--card' },
  { label: 'Texto secundario sobre tarjeta', fg: '--muted-foreground', bg: '--card' },
  { label: 'Texto secundario sobre muted', fg: '--muted-foreground', bg: '--muted' },
  { label: 'Enlace sobre tarjeta', fg: '--link', bg: '--card' },
  { label: 'Enlace sobre muted', fg: '--link', bg: '--muted' },
  { label: 'Positivo sobre tarjeta', fg: '--success', bg: '--card' },
  { label: 'Alerta sobre tarjeta', fg: '--destructive', bg: '--card' },
  { label: 'Alerta sobre muted', fg: '--destructive', bg: '--muted' },
  {
    label: 'Aviso sobre destructive-soft',
    fg: '--destructive-soft-foreground',
    bg: '--destructive-soft',
  },
  { label: 'Tinta sobre Yema (botón primario)', fg: '--primary-foreground', bg: '--primary' },
];

const STATE_DOTS = [
  { label: 'Entregado', dot: 'bg-success-dot' },
  { label: 'En ruta', dot: 'bg-info-dot' },
  { label: 'Atrasado', dot: 'bg-destructive-dot' },
  { label: 'Por confirmar', dot: 'bg-neutral-dot' },
];

const THEMES = [
  { theme: 'light', label: 'Claro' },
  { theme: 'dark', label: 'Oscuro' },
] as const;

const RADII = [
  { utility: 'rounded-sm', token: '--radius-sm', use: 'Badges, chips, kbd' },
  {
    utility: 'rounded-md',
    token: '--radius-md',
    use: 'Inputs, botones, menús, avatares cuadrados',
  },
  {
    utility: 'rounded-lg',
    token: '--radius-lg',
    use: 'Tablas, paneles, filas de lista, navegación',
  },
  {
    utility: 'rounded-xl',
    token: '--radius-xl',
    use: 'Modales, drawers, marco de la vista, tarjeta de cuenta',
  },
  { utility: 'rounded-2xl', token: 'Tailwind', use: 'Tarjetas y KPIs de toda la app' },
];

const SPACING = [
  { px: 4, step: '1' },
  { px: 8, step: '2' },
  { px: 12, step: '3' },
  { px: 16, step: '4' },
  { px: 24, step: '6' },
  { px: 32, step: '8' },
];

const SHADOW_TOKENS = [
  { utility: 'shadow-xs', token: null, level: '1 · controles' },
  { utility: 'shadow-sm', token: '--ds-shadow-sm', level: 'Pastilla del switch' },
  { utility: 'shadow-md', token: '--ds-shadow-md', level: 'Marco de la vista (SidebarInset)' },
  { utility: 'shadow-lg', token: '--ds-shadow-lg', level: '4 · overlays' },
  { utility: 'shadow-focus', token: '--ds-shadow-focus', level: 'Foco de cualquier control' },
];

const LEVEL0_PANEL_CLASS = 'bg-bg-surface rounded-lg';
const LEVEL0_FLOOR_CLASS = 'bg-bg-surface border border-border-subtle rounded-lg';
const LEVEL4_CLASS = 'bg-popover rounded-md border border-border shadow-lg';

const FOCUS_CLASS = 'focus-visible:border-ring/50 focus-visible:shadow-focus';
const ROW_BASE_CLASS =
  'relative grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border-subtle px-4 py-3 text-left text-sm transition-colors duration-150 outline-none last:border-0 focus-visible:shadow-focus motion-reduce:transition-none';
const ROW_IDLE_CLASS = 'hover:bg-row-hover';
const ROW_SELECTED_CLASS = 'bg-bg-elevated';

const ROWS = [
  { id: 'r1', concept: 'Renta · Departamento 3B', meta: 'Cobro · 05/09/2026', amount: 12500 },
  {
    id: 'r2',
    concept: 'Pintura de fachada · Casa Montejo',
    meta: 'Anticipo · 03/09/2026',
    amount: 48000,
  },
  {
    id: 'r3',
    concept: 'Materiales · Ferretería El Roble',
    meta: 'Gasto · 01/09/2026',
    amount: -3260,
  },
];

// ---------------------------------------------------------------------------
// Sección
// ---------------------------------------------------------------------------

export function FoundationsSection() {
  return (
    <Section
      id="foundations"
      title="Fundamentos"
      description="Tokens del sistema: colores, tipografía, radios, elevación, espaciado e interacción. Los valores se leen del CSS en tiempo de ejecución y cambian con el tema; lo que se escribe en los componentes es siempre la utilidad, nunca el valor."
    >
      <Subsection
        id="colores"
        title="Colores"
        caption="Marca Doña Huevos: interfaz en blanco y grises sin tinte con la Yema como único acento fuerte (≈ 95 % neutros, ≈ 5 % acento). Cada grupo se ve en claro y en oscuro a la vez: la muestra está pintada con su utilidad y el valor de abajo es el que resuelve en ese tema. Sin clases dark: el tema cambia solo por variables."
      >
        <div className="space-y-10">
          <BrandPalette />
          <TwoFamiliesNote />
          {COLOR_GROUPS.map((group) => (
            <div key={group.title} className="space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-text-primary">{group.title}</h4>
                <p className="mt-0.5 max-w-3xl text-xs text-text-tertiary">{group.hint}</p>
              </div>
              <ThemePanels>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-x-4 gap-y-5">
                  {group.swatches.map((swatch) => (
                    <TokenSwatch key={swatch.token} {...swatch} />
                  ))}
                </div>
              </ThemePanels>
            </div>
          ))}
        </div>
      </Subsection>

      <Subsection
        id="botones-estados"
        title="Botones y estados"
        caption="Las piezas que más cargan la marca, en claro y en oscuro: la única primaria (Yema con texto Tinta), las demás acciones, cifras de KPI, estados como punto + texto, el aviso, el código de producto y la voz de la doña. El contraste de cada par de texto se calcula aquí mismo con los valores del tema (WCAG AA: 4.5:1)."
      >
        <ThemePanels>
          <BrandStatesDemo />
        </ThemePanels>
      </Subsection>

      <Subsection
        id="tipografia"
        title="Tipografía"
        caption="Instrument Sans (interfaz), Bricolage Grotesque 800 (H1 de PageHeader y cifras de KPI) e Instrument Serif itálica (la voz de la doña). Escala del kit un paso más chica que la de Tailwind; los tamaños exactos del mockup se escriben con text-[…px]. Pesos 400 y 600, 700 solo si hace falta otro nivel y 800 solo en Bricolage; nunca 500. Sentence case siempre."
      >
        <div className="space-y-10">
          <div className="grid gap-4 md:grid-cols-3">
            {FONT_FAMILIES.map((f) => (
              <DemoTile key={f.utility}>
                <p className={cn('truncate text-text-primary', f.sampleClass)}>{f.sample}</p>
                <code className="mt-2 block font-mono text-xs text-text-secondary">
                  {f.utility} · {f.family}
                </code>
                <p className="mt-1 text-xs text-text-tertiary">{f.use}</p>
              </DemoTile>
            ))}
          </div>

          <div className="space-y-1">
            {TYPE_SCALE.map((step) => (
              <div
                key={step.utility}
                className="grid grid-cols-[220px_minmax(0,1fr)] items-baseline gap-6 border-b border-border-subtle py-3 last:border-0"
              >
                <div className="min-w-0">
                  <code className="font-mono text-xs text-text-primary">{step.utility}</code>
                  <p className="mt-0.5 text-xs tabular-nums text-text-tertiary">
                    {step.size} px · interlínea {step.leading} · peso {step.weights}
                  </p>
                  <p className="mt-0.5 text-xs text-text-tertiary">{step.use}</p>
                </div>
                <span className={cn('truncate text-text-primary', step.sampleClass)}>
                  {step.sample}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-text-primary">Pesos</h4>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {WEIGHTS.map((w) => (
                <DemoTile key={w.weight}>
                  <p className={cn('text-lg text-text-primary', w.utility)}>Cotización aprobada</p>
                  <code className="mt-2 block font-mono text-xs text-text-secondary">
                    {w.utility} · {w.weight}
                  </code>
                  <p className="mt-1 text-xs text-text-tertiary">{w.use}</p>
                </DemoTile>
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <DemoTile>
              <DemoTileHeader tone="danger" label="Proporcional" />
              <div className="mt-3 space-y-1 text-base text-text-primary">
                <div className="flex justify-end">{formatCurrency(4500)}</div>
                <div className="flex justify-end">{formatCurrency(12750)}</div>
                <div className="flex justify-end">{formatCurrency(156890)}</div>
              </div>
              <p className="mt-2 text-xs text-text-tertiary">Los dígitos no alinean por columna.</p>
            </DemoTile>
            <DemoTile>
              <DemoTileHeader tone="success" label="tabular-nums" />
              <div className="mt-3 space-y-1 text-base tabular-nums text-text-primary">
                <div className="flex justify-end">{formatCurrency(4500)}</div>
                <div className="flex justify-end">{formatCurrency(12750)}</div>
                <div className="flex justify-end">{formatCurrency(156890)}</div>
              </div>
              <p className="mt-2 text-xs text-text-tertiary">
                En todo número que se alinee con otro: montos, fechas, folios, conteos.
              </p>
            </DemoTile>
            <DemoTile>
              <DemoTileHeader tone="success" label="Folios en Instrument Sans" />
              <div className="mt-3 space-y-1 text-xs text-muted-foreground tabular-nums">
                <div>VTA-000142 · 16/10/2026</div>
                <div>COT-000031 · 15/10/2026</div>
                <div>CLABE 012 345 678 901 234 567</div>
              </div>
              <p className="mt-2 text-xs text-text-tertiary">
                Folios, SKU, CLABE, RFC y coordenadas: text-xs tabular-nums text-muted-foreground,
                sin mono. font-mono queda para el código de esta vitrina y las contraseñas
                generadas.
              </p>
            </DemoTile>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <DemoTile>
              <DemoTileHeader tone="success" label="Sentence case" />
              <p className="mt-3 text-base text-text-primary">Cotización aprobada</p>
              <p className="mt-1 text-xs text-text-tertiary">
                Solo la primera letra y los nombres propios en mayúscula. La etiqueta pequeña sobre
                un valor es text-xs text-text-tertiary, sin eyebrows en mayúsculas.
              </p>
            </DemoTile>
            <DemoTile>
              <DemoTileHeader tone="danger" label="Title Case y MAYÚSCULAS" />
              <p className="mt-3 text-base text-text-primary">Cotización Aprobada</p>
              <p className="mt-1 text-xs text-text-tertiary">
                Prohibido en labels, encabezados de tabla, botones, badges y tabs.
              </p>
            </DemoTile>
          </div>
        </div>
      </Subsection>

      <Subsection
        id="radios"
        title="Radios"
        caption="Base --radius de 10 px: sm 6, md 8, lg 10, xl 14 y 2xl 16 px para tarjetas y KPIs. Se escribe siempre la utilidad según el tipo de superficie, nunca rounded-[6px]. El valor de cada tile está medido en tiempo de ejecución."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {RADII.map((r) => (
            <RadiusTile key={r.utility} {...r} />
          ))}
        </div>
      </Subsection>

      <Subsection
        id="elevacion"
        title="Escala de elevación"
        caption="Cinco niveles. Cada superficie pertenece a uno y no cambia de nivel salvo en hover, donde sube uno. Elevación por tono: tarjetas y KPIs sin borde ni sombra en los dos temas; la sombra queda para lo que flota."
      >
        <div className="space-y-6">
          <LevelRow
            level="0"
            name="Plano · sobre el gris del panel"
            lives="Hero, sub-cards y tile dentro de un panel. Sin borde: el tono ya separa."
            recipe={LEVEL0_PANEL_CLASS}
            floor="bg-bg-elevated"
            floorLabel="panel · bg-bg-elevated"
          >
            <div className={cn(LEVEL0_PANEL_CLASS, 'p-4')}>
              <DemoCardBody />
            </div>
          </LevelRow>

          <LevelRow
            level="0"
            name="Plano · sobre el piso de un modal o drawer"
            lives="StepCard y FormCard dentro de modales y drawers; toolbars, tabs, chips y filas en reposo."
            recipe={LEVEL0_FLOOR_CLASS}
            floor="bg-background"
            floorLabel="piso · bg-background"
          >
            <div className={cn(LEVEL0_FLOOR_CLASS, 'p-4')}>
              <DemoCardBody />
            </div>
          </LevelRow>

          <LevelRow
            level="1"
            name="Control"
            lives="Inputs, selects, botones outline y primario. El hover de un control es de fondo, no de sombra."
            recipe="shadow-xs"
            floor="bg-background"
            floorLabel="piso · bg-background"
          >
            <div className="flex flex-wrap items-center gap-3">
              <Input placeholder="Nombre del cliente" className="max-w-56 bg-bg-surface" />
              <Button variant="outline">Cancelar</Button>
              <Button>Guardar</Button>
            </div>
          </LevelRow>

          <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
            <div>
              <p className="text-2xl font-semibold tabular-nums text-text-disabled">2</p>
              <p className="text-sm font-semibold text-text-tertiary">Retirado</p>
            </div>
            <div className="rounded-lg border border-dashed border-border-default p-4 text-xs text-text-tertiary">
              Existió como shadow-sm + border-border-card (02/09/2026). Nada vive aquí; border-card
              queda como alias de border.
            </div>
          </div>

          <LevelRow
            level="3"
            name="Superficie"
            lives="Todo contenedor de vista: card de tabla, KPI tiles, cards del dashboard, panel derecho, tile de monto. Es DETAIL_CARD_CLASS: card sobre background, sin borde ni sombra."
            recipe={DETAIL_CARD_CLASS}
            floor="bg-background"
            floorLabel="página · bg-bg-base"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className={cn(DETAIL_CARD_CLASS, 'p-4')}>
                <DemoCardBody />
              </div>
              <div className={cn(DETAIL_CARD_CLASS, 'cursor-pointer p-4')}>
                <p className="text-sm font-semibold text-text-primary">Card clicable</p>
                <p className="mt-1 text-xs text-text-tertiary">
                  Sin sombra, también en hover. El hover de una card es de fondo, no de elevación.
                </p>
              </div>
            </div>
          </LevelRow>

          <LevelRow
            level="4"
            name="Overlay"
            lives="Modales, drawers, menús, barra flotante de acciones. Solo lo que flota sobre la página; el contenido de la página no pasa de 3."
            recipe="shadow-lg + border border-border"
            floor="bg-background"
            floorLabel="página · bg-bg-base"
          >
            <div className={cn(LEVEL4_CLASS, 'w-48 p-1')}>
              {['Editar', 'Duplicar', 'Exportar PDF'].map((item) => (
                <div
                  key={item}
                  className="rounded-sm px-2 py-1.5 text-sm text-text-primary hover:bg-accent"
                >
                  {item}
                </div>
              ))}
            </div>
          </LevelRow>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-text-primary">Sombras del sistema</h4>
            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <div className="grid min-w-[640px] grid-cols-[150px_200px_minmax(0,1fr)] gap-x-4 border-b border-border-subtle px-4 py-2 text-xs text-text-tertiary">
                <span>Utilidad</span>
                <span>Nivel</span>
                <span>Valor resuelto</span>
              </div>
              {SHADOW_TOKENS.map((s) => (
                <ShadowRow key={s.utility} {...s} />
              ))}
            </div>
            <p className="text-xs text-text-tertiary">
              Sin sombras internas, con tinte ni decorativas. Tarjetas y KPIs no llevan sombra; el
              hover de fila es tinte de fondo. Cuando una superficie anima su ancho dentro de un
              overflow-hidden, la sombra va en el envoltorio. El foco es siempre shadow-focus y no
              se mezcla con sombra de elevación en el mismo estado.
            </p>
          </div>
        </div>
      </Subsection>

      <Subsection
        id="espaciado"
        title="Espaciado"
        caption="Escala de 4 px para padding, gap y márgenes. Gutter mínimo de 16 px; cards de página con p-4 o p-5; PageContainer con p-6 md:p-8."
      >
        <div className="space-y-2.5">
          {SPACING.map((s) => (
            <div key={s.px} className="flex items-center gap-4">
              <code className="w-24 font-mono text-xs tabular-nums text-text-secondary">
                {s.px} px · p-{s.step}
              </code>
              <div className="h-2 rounded-sm bg-text-secondary" style={{ width: `${s.px}px` }} />
            </div>
          ))}
        </div>
      </Subsection>

      <Subsection
        id="interaccion"
        title="Interacción"
        caption="Foco con glow de la Yema, nunca línea. Hover de fila con tinte, nunca halo; el halo es solo de la fila seleccionada. 150 ms para color y fondo, 300 ms para paneles y tabs."
      >
        <div className="space-y-8">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-text-primary">Foco</h4>
              <Input
                placeholder="Haz clic o tabula hasta aquí"
                className="max-w-sm bg-bg-surface"
              />
              <Recipe code={FOCUS_CLASS} />
              <p className="text-xs text-text-tertiary">
                Ya viene en todas las primitivas; un control custom lo copia. Prohibido ring-2,
                ring-[3px], ring-brand y el borde Yema al 100 %. Un input sin caja lleva border
                border-transparent border-b-border-subtle en reposo y al enfocar muestra la caja
                completa con glow.
              </p>
            </div>
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-text-primary">Movimiento</h4>
              <ul className="space-y-1.5 text-xs text-text-secondary">
                <li>
                  Hover de color o fondo: <code className="font-mono">duration-150</code>.
                </li>
                <li>
                  Paneles, anchos, columnas: 300 ms ease-out sobre{' '}
                  <code className="font-mono">transition-[width,opacity,visibility]</code>.
                </li>
                <li>
                  Entrada de contenido:{' '}
                  <code className="font-mono">
                    animate-in fade-in-0 slide-in-from-bottom-1 duration-300 ease-out
                  </code>
                  .
                </li>
                <li>
                  Acordeones con Radix Collapsible y{' '}
                  <code className="font-mono">animate-collapsible-down/up</code>; nunca details
                  nativo.
                </li>
                <li>
                  Siempre <code className="font-mono">motion-reduce:transition-none</code> o{' '}
                  <code className="font-mono">motion-reduce:animate-none</code>. Sin scale, bounce
                  ni elastic; nada mayor a 300 ms.
                </li>
              </ul>
            </div>
          </div>

          <RowsDemo />
        </div>
      </Subsection>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Piezas locales
// ---------------------------------------------------------------------------

function TwoFamiliesNote() {
  return (
    <div className="rounded-lg border border-border-subtle bg-bg-surface p-5">
      <h4 className="text-sm font-semibold text-text-primary">Regla de las dos familias</h4>
      <p className="mt-1 max-w-3xl text-xs text-text-secondary">
        Tres capas en globals.css: la paleta en :root, .light y .dark (la única con valores: grises
        sin tinte más la paleta oficial --dh-* y sus derivados), los alias del kit (--ds-*) que
        apuntan a ella, y @theme inline que expone ambas como colores de Tailwind. Las dos familias
        resuelven a los mismos valores.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-text-primary">Alias del kit</p>
          <p className="mt-0.5 text-xs text-text-tertiary">
            Vistas existentes; pasan a la familia shadcn al tocar su módulo.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SYSTEM_FAMILY.map((u) => (
              <CodeChip key={u}>{u}</CodeChip>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-text-primary">Familia shadcn</p>
          <p className="mt-0.5 text-xs text-text-tertiary">
            Código nuevo, primitivas de components/ui e interior de modales.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SHADCN_FAMILY.map((u) => (
              <CodeChip key={u}>{u}</CodeChip>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs text-text-secondary">
        Prohibido: literales de color de Tailwind, hex y clases dark: en el componente; un caso sin
        token se resuelve con un token nuevo. Alias: base = recessed, surface = card, elevated y
        overlay = muted, text-secondary = soft-foreground, text-tertiary = muted-foreground,
        text-disabled = subtle-foreground, brand-text e info-text = link, *-subtle = muted.
      </p>
    </div>
  );
}

function CodeChip({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-sm bg-bg-elevated px-1.5 py-0.5 font-mono text-xs text-text-secondary">
      {children}
    </code>
  );
}

/**
 * Lee variables CSS en el nodo que recibe el ref, no en `<html>`: dentro de un
 * panel `.light` o `.dark` (ThemePanels) da el valor de ese tema, que no
 * cambia con el del resto de la página.
 */
function useNodeCssVars(tokens: readonly string[]) {
  const [values, setValues] = useState<Record<string, string>>({});
  const key = tokens.join('|');
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      const style = getComputedStyle(node);
      setValues(
        Object.fromEntries(key.split('|').map((t) => [t, style.getPropertyValue(t).trim()])),
      );
    },
    [key],
  );
  return [ref, values] as const;
}

/** Luminancia relativa (WCAG 2) de un `#rrggbb`; null si el valor no es hex. */
function luminance(hex: string): number | null {
  const digits = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!digits) return null;
  const n = parseInt(digits, 16);
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * linear((n >> 16) & 255) + 0.7152 * linear((n >> 8) & 255) + 0.0722 * linear(n & 255)
  );
}

function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** El mismo contenido dos veces, con el tema fijo: claro y oscuro lado a lado. */
function ThemePanels({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {THEMES.map(({ theme, label }) => (
        <div
          key={theme}
          className={cn(
            theme,
            'min-w-0 rounded-xl border border-border bg-background p-4 text-foreground',
          )}
        >
          <p className="mb-3 text-xs text-muted-foreground">{label}</p>
          {children}
        </div>
      ))}
    </div>
  );
}

function BrandPalette() {
  const [ref, values] = useNodeCssVars(BRAND_PALETTE.map((c) => c.token));
  return (
    <div ref={ref} className="light rounded-xl border border-border bg-card p-5 text-foreground">
      <h4 className="text-sm font-semibold">Paleta oficial</h4>
      <p className="mt-0.5 max-w-3xl text-xs text-muted-foreground">
        Manual de identidad Doña Huevos v2.0, pág. 10. En globals.css vive como --dh-* y la leen los
        tokens de marca y de estado. Desde el 28/10/2026 la interfaz es blanco y grises sin tinte:
        Cascarón, Tinta y Café ya no son fondo ni texto. Los componentes usan las utilidades de
        abajo.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {BRAND_PALETTE.map((c) => (
          <div key={c.name} className="min-w-0">
            {/* Ninguna utilidad expone --dh-*: la muestra se pinta con la variable. */}
            <div
              className="h-16 rounded-lg border border-border"
              style={{ backgroundColor: `var(${c.token})` }}
            />
            <p className="mt-2 text-sm font-semibold">{c.name}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {values[c.token]?.toUpperCase() || '…'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{c.role}</p>
          </div>
        ))}
      </div>
      <div className="mt-5">
        <div className="flex h-3 overflow-hidden rounded-full border border-border">
          {BRAND_PROPORTION.map((p) => (
            <div key={p.name} style={{ width: `${p.pct}%`, backgroundColor: `var(${p.token})` }} />
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Proporción del manual para piezas de marca (Cascarón 50 %, Tinta 22 %, Yema 12 %, Achiote
          8 %, Pastoreo 5 %, Café 3 %). En la interfaz manda ≈ 95 % neutros y ≈ 5 % acento.
        </p>
      </div>
    </div>
  );
}

function BrandStatesDemo() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button>Guardar pedido</Button>
        <Button variant="outline">Cancelar</Button>
        <Button variant="ghost">Ver detalle</Button>
        <Button variant="destructive">Cancelar pedido</Button>
        <Button variant="link">Ver historial</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <KpiTile label="Vendido del mes" value={formatCurrency(48720)} detail="32 pedidos" />
        <KpiTile
          label="Vencido"
          value={formatCurrency(3450)}
          detail="2 notas atrasadas"
          valueClassName="text-danger-text"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-soft-foreground">
        {STATE_DOTS.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-2">
            <span aria-hidden className={cn('size-2 rounded-full', s.dot)} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusPill tone="success">Entregado</StatusPill>
        <StatusPill tone="info">En ruta</StatusPill>
        <StatusPill tone="danger">Atrasado</StatusPill>
        <StatusPill tone="neutral">Por confirmar</StatusPill>
      </div>
      {/* Teñida: solo las tablas de Cotizaciones y Pedidos (Alex 28/10/2026). */}
      <div className="flex flex-wrap gap-2">
        <StatusPill tone="success" tinted>
          Confirmada
        </StatusPill>
        <StatusPill tone="info" tinted>
          Enviada
        </StatusPill>
        <StatusPill tone="warning" tinted>
          Vencida
        </StatusPill>
        <StatusPill tone="neutral" tinted>
          Sin enviar
        </StatusPill>
      </div>
      <p className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
        No se pudo guardar el pedido. Revisa tu conexión e inténtalo de nuevo.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className="inline-flex items-center gap-2">
          <Egg
            aria-hidden
            className="size-3.5 shrink-0 fill-producto-blanco text-producto-blanco-borde"
            strokeWidth={1.75}
          />
          Huevo blanco
        </span>
        <span className="inline-flex items-center gap-2">
          <Egg
            aria-hidden
            className="size-3.5 shrink-0 fill-producto-rojo text-producto-rojo-borde"
            strokeWidth={1.75}
          />
          Huevo rojo
        </span>
      </div>
      <div className="flex flex-col items-center gap-1 rounded-2xl bg-card py-8 text-center">
        <p className="font-voz text-2xl text-foreground italic">Hoy todavía no hay pedidos.</p>
        <p className="text-sm text-muted-foreground">Cuando registres uno, aparece aquí.</p>
      </div>
      <ContrastList />
    </div>
  );
}

function ContrastList() {
  const tokens = [...new Set(CONTRAST_PAIRS.flatMap((p) => [p.fg, p.bg]))];
  const [ref, values] = useNodeCssVars(tokens);
  return (
    <div ref={ref} className="rounded-2xl bg-card px-4 py-2">
      {CONTRAST_PAIRS.map((pair) => {
        const ratio = contrastRatio(values[pair.fg] ?? '', values[pair.bg] ?? '');
        const passes = ratio !== null && ratio >= 4.5;
        return (
          <div
            key={pair.label}
            className="flex items-center justify-between gap-3 border-b border-border py-1.5 text-xs last:border-0"
          >
            <span className="min-w-0 truncate text-soft-foreground">{pair.label}</span>
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1 tabular-nums',
                passes ? 'text-foreground' : 'text-destructive',
              )}
            >
              {ratio === null ? '…' : `${ratio.toFixed(1)}:1`}
              {ratio !== null &&
                (passes ? (
                  <Check aria-label="Cumple AA" className="size-3.5 text-success" strokeWidth={2} />
                ) : (
                  <X aria-label="No cumple AA" className="size-3.5" strokeWidth={2} />
                ))}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function TokenSwatch({ token, utility, preview }: TokenSwatchDef) {
  const [ref, values] = useNodeCssVars([token]);
  const value = values[token] ?? '';
  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-2">
      {preview === 'fill' && (
        <div className={cn('h-14 w-full rounded-md border border-border-subtle', utility)} />
      )}
      {preview === 'border' && (
        <div className={cn('h-14 w-full rounded-md border bg-bg-surface', utility)} />
      )}
      {preview === 'text' && (
        <div
          className={cn(
            'flex h-14 w-full items-center justify-center rounded-md border border-border-subtle bg-bg-surface text-2xl font-semibold',
            utility,
          )}
        >
          Aa
        </div>
      )}
      <div className="min-w-0 space-y-0.5">
        <code className="block truncate font-mono text-xs text-text-primary">{utility}</code>
        <code className="block truncate font-mono text-xs text-text-tertiary">{token}</code>
        <code
          className="block truncate font-mono text-xs tabular-nums text-text-secondary"
          title={value}
        >
          {value || '…'}
        </code>
      </div>
    </div>
  );
}

function RadiusTile({ utility, token, use }: { utility: string; token: string; use: string }) {
  const [measured, setMeasured] = useState<string | null>(null);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (node) setMeasured(getComputedStyle(node).borderRadius);
  }, []);
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={measure}
        className={cn('h-20 border border-border-default bg-bg-surface', utility)}
      />
      <div>
        <code className="font-mono text-xs text-text-primary">{utility}</code>
        <p className="mt-0.5 font-mono text-xs tabular-nums text-text-tertiary">
          {token} · {measured ?? '…'}
        </p>
        <p className="mt-0.5 text-xs text-text-tertiary">{use}</p>
      </div>
    </div>
  );
}

function LevelRow({
  level,
  name,
  lives,
  recipe,
  floor,
  floorLabel,
  children,
}: {
  level: string;
  name: string;
  lives: string;
  recipe: string;
  floor: string;
  floorLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <p className="text-2xl font-semibold tabular-nums text-text-primary">{level}</p>
        <p className="text-sm font-semibold text-text-primary">{name}</p>
        <p className="mt-1 text-xs text-text-tertiary">{lives}</p>
      </div>
      <div className="space-y-3">
        <div className={cn('rounded-lg border border-border-subtle p-5', floor)}>
          <p className="mb-3 text-xs text-text-tertiary">{floorLabel}</p>
          {children}
        </div>
        <Recipe code={recipe} />
      </div>
    </div>
  );
}

function DemoCardBody() {
  return (
    <>
      <p className="text-sm font-semibold text-text-primary">Título de la card</p>
      <p className="mt-1 text-xs text-text-tertiary">Subline terciaria con el dato de apoyo.</p>
    </>
  );
}

function Recipe({ code, label = 'Copiar clases' }: { code: string; label?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-md bg-bg-elevated px-3 py-2">
      <code className="min-w-0 break-all font-mono text-xs text-text-secondary">{code}</code>
      <CopyJSXButton code={code} label={label} />
    </div>
  );
}

function ShadowRow({
  utility,
  token,
  level,
}: {
  utility: string;
  token: string | null;
  level: string;
}) {
  const value = useCssVar(token ?? '');
  return (
    <div className="grid min-w-[640px] grid-cols-[150px_200px_minmax(0,1fr)] items-center gap-x-4 border-b border-border-subtle px-4 py-2.5 last:border-0">
      <div className="flex items-center gap-3">
        <div className={cn('size-6 shrink-0 rounded-md bg-bg-surface', utility)} />
        <code className="font-mono text-xs text-text-primary">{utility}</code>
      </div>
      <span className="text-xs text-text-secondary">{level}</span>
      <code className="truncate font-mono text-xs text-text-tertiary" title={value}>
        {token ? value || '…' : 'Tailwind'}
      </code>
    </div>
  );
}

function RowsDemo() {
  const [selectedId, setSelectedId] = useState<string>('r2');
  const rowHover = useCssVar('--ds-row-hover');
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-text-primary">Filas y listas</h4>
      <div className={cn(DETAIL_CARD_CLASS, 'max-w-2xl overflow-hidden')}>
        <div className="grid h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border-subtle px-4 text-xs text-text-tertiary">
          <span>Concepto</span>
          <span>Monto</span>
        </div>
        {ROWS.map((row) => {
          const selected = row.id === selectedId;
          return (
            <button
              key={row.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setSelectedId(row.id)}
              className={cn(ROW_BASE_CLASS, selected ? ROW_SELECTED_CLASS : ROW_IDLE_CLASS)}
            >
              {selected && <SelectedStripe />}
              <span className="min-w-0">
                <span className="block truncate font-semibold text-text-primary">
                  {row.concept}
                </span>
                <span className="block truncate text-xs text-text-tertiary">{row.meta}</span>
              </span>
              <span
                className={cn(
                  'tabular-nums',
                  row.amount < 0 ? 'text-danger-text' : 'text-text-primary',
                )}
              >
                {row.amount < 0 ? '−' : ''}
                {formatCurrency(Math.abs(row.amount))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <Recipe code={ROW_IDLE_CLASS} />
        <Recipe code={`${ROW_SELECTED_CLASS} + <SelectedStripe />`} />
      </div>
      <p className="text-xs text-text-tertiary">
        Reposo: border-b border-border-subtle, zebra opcional odd:bg-bg-base. Hover: tinte{' '}
        <code className="font-mono">--ds-row-hover</code> = {rowHover || '…'}. Seleccionada:
        comparte bg-bg-elevated con el panel y lleva la franja bg-success-dot de 3 px dentro de la
        primera celda relative. Clicable = cursor-pointer explícito. Sin bordes verticales; montos a
        la derecha con la regla del libro: solo las salidas en Achiote.
      </p>
    </div>
  );
}

function DemoTile({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-border-subtle bg-bg-surface p-4">{children}</div>;
}

function DemoTileHeader({ tone, label }: { tone: 'success' | 'danger'; label: string }) {
  const Icon = tone === 'success' ? Check : X;
  const colorClass = tone === 'success' ? 'text-success-text' : 'text-danger-text';
  return (
    <div className={cn('flex items-center gap-1.5 text-xs', colorClass)}>
      <Icon className="size-3.5" strokeWidth={1.5} />
      <span>{label}</span>
    </div>
  );
}
