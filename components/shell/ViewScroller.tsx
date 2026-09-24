'use client';

/**
 * Contenedor de scroll de la vista con el encabezado en liquid glass
 * (docs/01-sistema.md §8, pedido por Alex el 24/09/2026).
 *
 * El encabezado (`[data-glass-header]`) es una cápsula `sticky` y el contenido
 * pasa por detrás; `@ybouane/liquidglass` (WebGL, parcheada en `patches/`)
 * refracta una captura del contenido hecha con html-to-image. Esa captura es
 * cara (~0.5 s en una lista), así que:
 *
 *  - el scroll solo recompone (`markChanged`), nunca recaptura;
 *  - un cambio en el contenido marca la captura como vieja y solo se recaptura
 *    de inmediato (en tiempo ocioso) si toca la zona del encabezado; si no,
 *    se recaptura al terminar el siguiente scroll;
 *  - el cambio de tema recaptura al terminar su crossfade.
 *
 * Solo desde `md` y sin `prefers-reduced-transparency`. En celular, sin WebGL
 * o mientras carga, el encabezado se queda como cápsula sólida.
 */

import * as React from 'react';
import type { GlassConfig, LiquidGlass } from '@ybouane/liquidglass';

const GLASS_CONFIG: Partial<GlassConfig> = {
  cornerRadius: 24,
  zRadius: 20,
  blurAmount: 0.3,
  refraction: 0.6,
  chromAberration: 0.04,
  edgeHighlight: 0.12,
  specular: 0.15,
  shadowOpacity: 0.12,
  shadowSpread: 14,
  shadowOffsetY: 2,
};

const GLASS_QUERY = '(min-width: 768px) and (not (prefers-reduced-transparency: reduce))';
/** Espera tras el último cambio del contenido (o el crossfade de tema, 350 ms). */
const RECAPTURE_DELAY = 400;
/** Espera tras el último evento de scroll para recapturar una captura vieja. */
const SCROLL_END_DELAY = 250;

function subscribeGlassQuery(onChange: () => void) {
  const query = window.matchMedia(GLASS_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useGlassEnabled(): boolean {
  return React.useSyncExternalStore(
    subscribeGlassQuery,
    () => window.matchMedia(GLASS_QUERY).matches,
    () => false,
  );
}

function onIdle(callback: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(callback, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(callback, 50);
  return () => clearTimeout(id);
}

function rectsOverlap(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function ViewScroller({
  header,
  children,
}: {
  /** Debe renderizar un elemento con `data-glass-header` como raíz. */
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const enabled = useGlassEnabled();

  React.useEffect(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    const glass = root?.querySelector<HTMLElement>(':scope > [data-glass-header]');
    if (!enabled || !root || !content || !glass) return;

    let disposed = false;
    let instance: LiquidGlass | null = null;
    const cleanups: Array<() => void> = [];

    const start = async () => {
      try {
        const { LiquidGlass } = await import('@ybouane/liquidglass');
        if (disposed) return;
        glass.dataset.config = JSON.stringify(GLASS_CONFIG);
        const lg = await LiquidGlass.init({
          root,
          glassElements: [glass],
          // Lo que aún no se captura se pinta del color del piso, no de blanco.
          background: () => getComputedStyle(content).backgroundColor,
          // Detrás del vidrio va desenfocado: capturar a 1x ahorra memoria en listas largas.
          captureScale: 1,
        });
        if (disposed) {
          lg.destroy();
          return;
        }
        instance = lg;
        // La librería bloquea la selección de texto en la raíz (lo necesita para
        // arrastrar vidrios flotantes, que aquí no hay): se devuelve.
        root.style.userSelect = '';
        root.style.webkitUserSelect = '';
        glass.dataset.glass = 'on';

        let stale = false;
        let cancelIdle: (() => void) | null = null;
        let recaptureTimer: ReturnType<typeof setTimeout> | undefined;
        let scrollEndTimer: ReturnType<typeof setTimeout> | undefined;
        let frame = 0;

        const recapture = (delay: number) => {
          clearTimeout(recaptureTimer);
          recaptureTimer = setTimeout(() => {
            cancelIdle?.();
            cancelIdle = onIdle(() => {
              if (disposed || document.visibilityState === 'hidden') return;
              stale = false;
              void lg.capture.captureElement(content, true);
            });
          }, delay);
        };

        const onScroll = () => {
          if (!frame) {
            frame = requestAnimationFrame(() => {
              frame = 0;
              lg.markChanged();
            });
          }
          if (stale) {
            clearTimeout(scrollEndTimer);
            scrollEndTimer = setTimeout(() => recapture(0), SCROLL_END_DELAY);
          }
        };
        root.addEventListener('scroll', onScroll, { passive: true });

        const contentObserver = new MutationObserver((mutations) => {
          stale = true;
          const zone = glass.getBoundingClientRect();
          zone.y -= 24;
          zone.height += 48;
          const touchesGlass = mutations.some((m) => {
            const node = m.target instanceof Element ? m.target : m.target.parentElement;
            return node ? rectsOverlap(node.getBoundingClientRect(), zone) : false;
          });
          if (touchesGlass) recapture(RECAPTURE_DELAY);
        });
        contentObserver.observe(content, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['class', 'style', 'src', 'hidden', 'open', 'data-state'],
        });

        // Cambio de tema: next-themes cambia la clase del <html>.
        const themeObserver = new MutationObserver(() => recapture(RECAPTURE_DELAY));
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class'],
        });

        cleanups.push(() => {
          root.removeEventListener('scroll', onScroll);
          contentObserver.disconnect();
          themeObserver.disconnect();
          cancelAnimationFrame(frame);
          clearTimeout(recaptureTimer);
          clearTimeout(scrollEndTimer);
          cancelIdle?.();
        });
      } catch (err) {
        // Sin WebGL u otro fallo: la cápsula sólida se queda como está.
        console.warn('Encabezado sin liquid glass:', err);
      }
    };

    const cancelStart = onIdle(() => void start());

    return () => {
      disposed = true;
      cancelStart();
      for (const cleanup of cleanups) cleanup();
      instance?.destroy();
      delete glass.dataset.glass;
      delete glass.dataset.config;
    };
  }, [enabled]);

  return (
    <div
      ref={rootRef}
      data-view-scroller
      // [scrollbar-gutter:stable] reserva el carril del scrollbar para que el
      // ancho útil no cambie entre páginas con y sin scroll.
      className="scrollbar-soft relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
    >
      {header}
      {/* El piso va en el contenido (no en la raíz) porque la librería solo ve a
          los hijos de la raíz; pt-12 deja libre la altura de la cápsula. */}
      <div ref={contentRef} className="bg-background min-h-full pt-12">
        {children}
      </div>
    </div>
  );
}
