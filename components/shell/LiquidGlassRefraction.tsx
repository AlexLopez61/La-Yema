'use client';

/**
 * Refracción de lente para `.liquid-glass` (docs/01-sistema §8).
 *
 * Solo Chromium acepta un filtro SVG dentro de `backdrop-filter`; Safari y
 * Firefox se quedan con el desenfoque de la clase, que ya se ve como vidrio.
 * El filtro usa un mapa de desplazamiento hecho a la medida del elemento:
 * cerca del borde cada píxel toma el fondo de un poco más adentro, como el
 * canto de una lente, y el centro no se mueve. El mapa se recalcula solo
 * cuando el elemento cambia de tamaño; el scroll no cuesta nada.
 */

import * as React from 'react';

const FILTER_ID = 'liquid-glass-refraction';
/** Ancho del canto que refracta, en px. */
const EDGE_BAND = 16;
/** Desplazamiento máximo en el borde = SCALE / 2 px. */
const SCALE = 36;

type RefractionMap = { width: number; height: number; href: string };

/** Chromium expone `navigator.userAgentData`; Safari y Firefox no. */
function supportsBackdropSvgFilter(): boolean {
  return 'userAgentData' in navigator;
}

/**
 * Mapa de desplazamiento de un rectángulo redondeado: R = x y G = y, con 128
 * como «sin movimiento». Dentro del canto el vector apunta hacia adentro
 * con caída cuadrática hacia el centro.
 */
function buildMap(width: number, height: number, radius: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const image = ctx.createImageData(width, height);
  const hx = width / 2;
  const hy = height / 2;
  const r = Math.min(radius, hx, hy);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const qx = Math.abs(px) - (hx - r);
      const qy = Math.abs(py) - (hy - r);
      // Distancia con signo al borde (negativa adentro).
      const sdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      const depth = -sdf;
      let dx = 0;
      let dy = 0;
      if (depth >= 0 && depth < EDGE_BAND) {
        let nx: number;
        let ny: number;
        if (qx > 0 && qy > 0) {
          const length = Math.hypot(qx, qy) || 1;
          nx = (qx / length) * Math.sign(px);
          ny = (qy / length) * Math.sign(py);
        } else if (qx > qy) {
          nx = Math.sign(px);
          ny = 0;
        } else {
          nx = 0;
          ny = Math.sign(py);
        }
        const t = 1 - depth / EDGE_BAND;
        dx = -nx * t * t;
        dy = -ny * t * t;
      }
      const i = (y * width + x) * 4;
      image.data[i] = Math.round((0.5 + dx / 2) * 255);
      image.data[i + 1] = Math.round((0.5 + dy / 2) * 255);
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function LiquidGlassRefraction({
  targetRef,
}: {
  targetRef: React.RefObject<HTMLElement | null>;
}) {
  const [map, setMap] = React.useState<RefractionMap | null>(null);

  React.useEffect(() => {
    const el = targetRef.current;
    if (!el || !supportsBackdropSvgFilter()) return;
    let lastSize = '';
    const update = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (!width || !height) return;
      const size = `${width}x${height}`;
      if (size === lastSize) return;
      lastSize = size;
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || height / 2;
      const href = buildMap(width, height, radius);
      setMap(href ? { width, height, href } : null);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [targetRef]);

  // La clase solo pide el filtro cuando ya existe, para no dejar el fondo sin desenfoque.
  React.useEffect(() => {
    const el = targetRef.current;
    if (!el || !map) return;
    el.dataset.refract = '';
    return () => {
      delete el.dataset.refract;
    };
  }, [map, targetRef]);

  if (!map) return null;
  return (
    <svg aria-hidden focusable="false" className="pointer-events-none absolute size-0">
      <filter
        id={FILTER_ID}
        x="0"
        y="0"
        width={map.width}
        height={map.height}
        filterUnits="userSpaceOnUse"
        colorInterpolationFilters="sRGB"
      >
        <feImage
          href={map.href}
          x="0"
          y="0"
          width={map.width}
          height={map.height}
          preserveAspectRatio="none"
          result="map"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="map"
          scale={SCALE}
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
  );
}
