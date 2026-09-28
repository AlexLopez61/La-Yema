'use client';

/**
 * Arrastrar con el dedo para cerrar la ficha de pantalla completa de celular
 * (M2, Alex 27/09/2026): se empuja hacia la derecha y sale por donde entró.
 *
 * Solo con el dedo (`pointerType` táctil) y solo por debajo de `lg`, que es
 * donde la ficha ocupa la pantalla; con ratón se cierra con «Volver».
 *
 * El elemento lleva `touch-action: pan-y`, así que el navegador se queda con
 * el desplazamiento vertical —la ficha sigue scrolleando normal— y a nosotros
 * nos llegan los movimientos horizontales. El eje se decide en los primeros
 * 8 px y ya no cambia: si el dedo iba hacia abajo, el gesto es del scroll y
 * este hook se aparta.
 *
 * Durante el arrastre la posición se escribe directo en el estilo del nodo
 * (no en estado de React): son ~60 cuadros por segundo y volver a renderizar
 * la ficha entera en cada uno se notaría.
 *
 * Se escribe en `translate`, la MISMA propiedad que usan los utilitarios
 * `translate-x-*` de Tailwind v4 con los que el panel se abre y se cierra. Con
 * `transform` se sumaban las dos y al soltar el panel daba un brinco en vez de
 * animarse (Alex 28/09/2026).
 */

import * as React from 'react';

/** Cuánto hay que recorrer antes de decidir si el gesto es horizontal. */
const AXIS_THRESHOLD = 8;
/** Proporción del ancho que basta para cerrar. */
const DISTANCE_RATIO = 0.3;
/** Un empujón corto pero rápido también cierra (px y px/ms). */
const FLICK_DISTANCE = 48;
const FLICK_VELOCITY = 0.5;
/** Duración de la salida (la misma del panel) antes de limpiar el estilo. */
const EXIT_MS = 320;

export function useSwipeToDismiss(
  ref: React.RefObject<HTMLElement | null>,
  { enabled, onDismiss }: { enabled: boolean; onDismiss?: () => void },
): void {
  // El handler vive en un ref para no re-suscribir los eventos en cada render.
  const dismissRef = React.useRef(onDismiss);
  React.useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || !enabled || !dismissRef.current) return;
    // Alias no anulable: las funciones de abajo son declaraciones y TypeScript
    // no conserva el estrechamiento de `ref.current` dentro de ellas.
    const el: HTMLElement = node;

    let tracking = false;
    let axis: 'x' | 'y' | null = null;
    let startX = 0;
    let startY = 0;
    let startAt = 0;
    let moved = 0;

    const clear = () => {
      el.style.transition = '';
      el.style.translate = '';
    };

    function onDown(event: PointerEvent) {
      if (event.pointerType === 'mouse') return;
      if (!window.matchMedia('(max-width: 1023px)').matches) return;
      tracking = true;
      axis = null;
      moved = 0;
      startX = event.clientX;
      startY = event.clientY;
      startAt = event.timeStamp;
    }

    function onMove(event: PointerEvent) {
      if (!tracking) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (axis === null) {
        if (Math.abs(dx) < AXIS_THRESHOLD && Math.abs(dy) < AXIS_THRESHOLD) return;
        // Con duda, gana el scroll: cerrar sin querer cuesta más que no cerrar.
        axis = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
        if (axis === 'y') {
          tracking = false;
          return;
        }
        el.style.transition = 'none';
      }
      moved = Math.max(0, dx);
      el.style.translate = `${moved}px`;
    }

    function onUp(event: PointerEvent) {
      if (!tracking) return;
      tracking = false;
      if (axis !== 'x') return;
      const width = el.offsetWidth || 1;
      const velocity = moved / Math.max(1, event.timeStamp - startAt);
      const leaves =
        moved > width * DISTANCE_RATIO || (moved > FLICK_DISTANCE && velocity > FLICK_VELOCITY);
      if (!leaves) {
        // Regresa a su sitio con la transición de la clase.
        clear();
        return;
      }
      // Termina de salir desde donde quedó el dedo, con la transición de la
      // clase; el estilo se limpia al final, cuando la clase «cerrado» ya dice
      // exactamente lo mismo (100 %) y el relevo no se nota.
      el.style.transition = '';
      el.style.translate = '100%';
      window.setTimeout(clear, EXIT_MS);
      dismissRef.current?.();
    }

    el.addEventListener('pointerdown', onDown, { passive: true });
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerup', onUp, { passive: true });
    el.addEventListener('pointercancel', onUp, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      clear();
    };
  }, [ref, enabled]);
}
