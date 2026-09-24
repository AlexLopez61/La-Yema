/**
 * Chrome compartido de las fichas en panel de la vista híbrida (Finanzas ›
 * Movimientos, Pendientes y Cuentas; Alex 07/09/2026):
 *
 *  - Degradado sólido del toolbar sticky y del pie, en `--color-bg-overlay`
 *    (el fondo del panel). Sin blur: sobre un gris plano se ve como ruido.
 *    Sin carril `md:right-2.5`: la barra de scroll de estas fichas es overlay
 *    (`AutoHideScrollArea`, z-30) y pasa por encima.
 *  - Botón dividido primario azul «Acción | ⌄»: clase del segmento principal
 *    (button o Link); el chevron abre el menú con el resto de acciones.
 *
 * Son strings y no componentes porque cada ficha compone el toolbar con sus
 * propios controles; lo que se comparte es la receta visual.
 */

/** Toolbar: el gris del panel sube sólido, sin blur ni máscara. */
export const PANEL_GLASS_TOP_CLASS =
  'pointer-events-none absolute inset-y-0 right-0 left-0 -z-10 bg-[linear-gradient(to_top,transparent,var(--color-bg-overlay)_42%)]';

/** Pie: el mismo gris, sólido, en los últimos 64 px. */
export const PANEL_GLASS_BOTTOM_CLASS =
  'pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-[linear-gradient(to_bottom,transparent,var(--color-bg-overlay)_42%)]';

/** Segmento principal del botón dividido azul (`bg-primary text-primary-foreground`). */
export const SPLIT_ACTION_CLASS =
  'inline-flex cursor-pointer items-center gap-1.5 px-3.5 text-sm font-medium outline-none transition-colors duration-150 hover:bg-primary-hover focus-visible:bg-primary-hover disabled:cursor-default disabled:opacity-60 motion-reduce:transition-none';

/** Chevron del botón dividido (trigger del menú). */
export const SPLIT_MENU_TRIGGER_CLASS =
  'inline-flex cursor-pointer items-center px-2 outline-none transition-colors duration-150 hover:bg-primary-hover focus-visible:bg-primary-hover motion-reduce:transition-none';
