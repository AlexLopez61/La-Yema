import * as React from 'react';

/**
 * El área de la pantalla que de verdad se ve (`window.visualViewport`). En el
 * teléfono el teclado la achica sin tocar el viewport de layout: un overlay
 * `fixed` sigue midiendo la pantalla completa y queda medio tapado. Con esto se
 * acomoda arriba del teclado.
 */
export type VisualViewportBox = {
  /** Cuánto se corrió el área visible dentro del viewport de layout. */
  top: number;
  height: number;
  scale: number;
  /** El teclado (u otra barra del sistema) le quita más de 120 px a la pantalla. */
  keyboard: boolean;
};

function subscribe(onChange: () => void): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  vv.addEventListener('resize', onChange);
  vv.addEventListener('scroll', onChange);
  return () => {
    vv.removeEventListener('resize', onChange);
    vv.removeEventListener('scroll', onChange);
  };
}

// Una cadena y no un objeto: useSyncExternalStore compara con Object.is y un
// objeto nuevo en cada lectura lo haría pintar sin fin.
function getSnapshot(): string {
  const vv = window.visualViewport;
  if (!vv) return '';
  return [vv.offsetTop, vv.height, vv.scale, document.documentElement.clientHeight].join('|');
}

function getServerSnapshot(): string {
  return '';
}

/** null en el servidor o en un navegador sin `visualViewport`. */
export function useVisualViewport(): VisualViewportBox | null {
  const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return React.useMemo(() => {
    if (!snapshot) return null;
    const [top = 0, height = 0, scale = 1, layout = 0] = snapshot.split('|').map(Number);
    return { top, height, scale, keyboard: layout - height * scale > 120 };
  }, [snapshot]);
}
