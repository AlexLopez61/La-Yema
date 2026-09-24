'use client';

/**
 * Refracción de lente para `.liquid-glass` (docs/01-sistema §8).
 *
 * Reproduce en un filtro SVG el modelo del shader de @ybouane/liquidglass
 * (la versión WebGL que se probó primero): bisel de media circunferencia,
 * refracción biconvexa (IOR 1.5), un leve acercamiento hacia el centro y
 * aberración cromática (cada canal se desplaza un poco distinto). Aquí no se
 * copia el DOM: el filtro se aplica en `backdrop-filter` sobre lo que el
 * navegador ya pintó, así que el scroll no cuesta nada.
 *
 * Solo Chromium acepta un filtro SVG dentro de `backdrop-filter`; Safari y
 * Firefox se quedan con el vidrio desenfocado de la clase. El mapa de
 * desplazamiento se calcula a la medida del elemento y solo se recalcula
 * cuando cambia de tamaño.
 */

import * as React from 'react';

const FILTER_ID = 'liquid-glass-refraction';
/** Profundidad del bisel (zRadius del shader), en px. */
const BEVEL = 20;
/** Intensidad de refracción (refraction del shader). */
const REFRACTION = 0.6;
/** Aberración cromática: diferencia relativa de desplazamiento entre R y B. */
const DISPERSION = 0.05;
/** Desplazamiento máximo representable en el mapa, en px (el mapa usa ±MAX). */
const MAX_OFFSET = 40;

type RefractionMap = { width: number; height: number; href: string };

/** Chromium expone `navigator.userAgentData`; Safari y Firefox no. */
function supportsBackdropSvgFilter(): boolean {
  return 'userAgentData' in navigator;
}

/** Altura del bisel a una distancia `d` del borde (media circunferencia). */
function bevelHeight(d: number): number {
  if (d <= 0) return 0;
  if (d >= BEVEL) return BEVEL;
  return Math.sqrt(d * (2 * BEVEL - d));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Mapa de desplazamiento: R = x y G = y en DOM px, con 128 = sin movimiento
 * y ±MAX_OFFSET en los extremos. Mismo cálculo que el fragment shader.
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
  const refractPower = 1 - 1 / 1.5;
  const e = 2;

  // Distancia hacia adentro del borde del rectángulo redondeado (negativa afuera).
  const inside = (px: number, py: number) => {
    const qx = Math.abs(px) - (hx - r);
    const qy = Math.abs(py) - (hy - r);
    return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const d = inside(px, py);
      let ox = 0;
      let oy = 0;
      if (d > 0) {
        const gx = (bevelHeight(inside(px + e, py)) - bevelHeight(inside(px - e, py))) / (2 * e);
        const gy = (bevelHeight(inside(px, py + e)) - bevelHeight(inside(px, py - e))) / (2 * e);
        const thickness = bevelHeight(d) / BEVEL;
        // Entrada + salida + recorrido dentro del vidrio (lente biconvexa).
        const k = refractPower * (2 + thickness * 0.5) * REFRACTION * 30;
        const depth = smoothstep(0, BEVEL, d);
        ox = gx * k - (px / hx) * REFRACTION * 4 * depth;
        oy = gy * k - (py / hy) * REFRACTION * 4 * depth;
      }
      const i = (y * width + x) * 4;
      image.data[i] = Math.round((0.5 + Math.max(-1, Math.min(1, ox / MAX_OFFSET)) / 2) * 255);
      image.data[i + 1] = Math.round((0.5 + Math.max(-1, Math.min(1, oy / MAX_OFFSET)) / 2) * 255);
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** Aísla un canal (R, G o B) conservando el alfa. */
const CHANNEL = {
  r: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
  g: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
  b: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
};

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
  const scale = MAX_OFFSET * 2;
  // En el shader el rojo toma la muestra un poco hacia afuera y el azul hacia adentro.
  const channels = [
    { key: 'r', scale: scale * (1 - DISPERSION) },
    { key: 'g', scale },
    { key: 'b', scale: scale * (1 + DISPERSION) },
  ] as const;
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
        {channels.map((c) => (
          <React.Fragment key={c.key}>
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={c.scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result={`shift-${c.key}`}
            />
            <feColorMatrix
              in={`shift-${c.key}`}
              type="matrix"
              values={CHANNEL[c.key]}
              result={`only-${c.key}`}
            />
          </React.Fragment>
        ))}
        <feComposite
          in="only-r"
          in2="only-g"
          operator="arithmetic"
          k2="1"
          k3="1"
          result="only-rg"
        />
        <feComposite in="only-rg" in2="only-b" operator="arithmetic" k2="1" k3="1" />
      </filter>
    </svg>
  );
}
