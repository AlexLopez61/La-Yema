'use client';

/**
 * Regresa la página a su lugar al bajar el teclado del teléfono (Alex,
 * 11/11/2026).
 *
 * En el dashboard y en las rutas enfocadas el documento nunca se desplaza: el
 * scroll vive en un contenedor de alto fijo (`h-svh`). Para mostrar un campo
 * encima del teclado, Safari de iOS corre la página entera hacia arriba y, al
 * bajar el teclado, a veces no la regresa (iOS 26 lo hace seguido). La vista
 * se queda corrida: la barra de arriba sale de la pantalla y abajo aparece un
 * hueco gris del alto del teclado, con la vista cortada en seco.
 *
 * Como en estos layouts cualquier desplazamiento de la ventana es ese sobrante,
 * se regresa a cero cuando ya no hay un campo de texto enfocado: al soltar el
 * foco, cuando el área visible cambia de tamaño (el teclado terminó de bajar) y
 * si algo vuelve a correr la página después. Con zoom del usuario no se toca
 * nada. Va solo en esos dos layouts: en una página que sí se desplaza (la
 * cotización pública, el acceso) mandaría al lector hasta arriba.
 */

import * as React from 'react';

const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** El elemento enfocado tiene el teclado arriba (o lo tendría en un teléfono). */
function isTextEntry(element: Element | null): boolean {
  if (element instanceof HTMLTextAreaElement) return !element.readOnly;
  if (element instanceof HTMLInputElement) {
    return !element.readOnly && !NON_TEXT_INPUTS.has(element.type);
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

export function KeyboardScrollReset() {
  React.useEffect(() => {
    let timer: number | undefined;

    function settle() {
      window.clearTimeout(timer);
      // Espera a que termine la animación del teclado (y lo que iOS mueva al
      // final de ella): cada evento nuevo reinicia la cuenta.
      timer = window.setTimeout(() => {
        if (isTextEntry(document.activeElement)) return;
        const viewport = window.visualViewport;
        if (viewport && viewport.scale > 1.01) return;
        const shifted =
          window.scrollX !== 0 ||
          window.scrollY !== 0 ||
          (viewport !== null && viewport !== undefined && Math.abs(viewport.offsetTop) > 0.5);
        if (shifted) window.scrollTo(0, 0);
      }, 150);
    }

    const viewport = window.visualViewport;
    document.addEventListener('focusout', settle);
    window.addEventListener('scroll', settle, { passive: true });
    viewport?.addEventListener('resize', settle);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusout', settle);
      window.removeEventListener('scroll', settle);
      viewport?.removeEventListener('resize', settle);
    };
  }, []);

  return null;
}
