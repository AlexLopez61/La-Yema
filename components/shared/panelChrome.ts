/**
 * Chrome compartido de las fichas en panel de la vista híbrida (Finanzas ›
 * Movimientos, Pendientes y Cuentas; Alex 07/09/2026):
 *
 *  - Botón dividido primario Yema «Acción | ⌄»: clase del segmento principal
 *    (button o Link); el chevron abre el menú con el resto de acciones.
 *
 * El toolbar dejó de llevar degradado y pasó a ser una cápsula de liquid glass
 * (Alex 27/09/2026, en `DetailPanel.tsx`), y el pie dejó de llevar nada: el
 * contenido de la ficha llega hasta el borde de abajo.
 *
 * Son strings y no componentes porque cada ficha compone el toolbar con sus
 * propios controles; lo que se comparte es la receta visual.
 */

/** Segmento principal del botón dividido Yema (`bg-primary text-primary-foreground`). */
export const SPLIT_ACTION_CLASS =
  'inline-flex cursor-pointer items-center gap-1.5 px-3.5 text-sm font-semibold outline-none transition-colors duration-150 hover:bg-primary-hover focus-visible:bg-primary-hover disabled:cursor-default disabled:opacity-60 motion-reduce:transition-none';

/** Chevron del botón dividido (trigger del menú). */
export const SPLIT_MENU_TRIGGER_CLASS =
  'inline-flex cursor-pointer items-center px-2 outline-none transition-colors duration-150 hover:bg-primary-hover focus-visible:bg-primary-hover motion-reduce:transition-none';
