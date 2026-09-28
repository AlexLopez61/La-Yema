'use client';

/**
 * Lienzo de mapa compartido (Leaflet + OpenStreetMap).
 *
 * Aquí vive lo que Ubicaciones y Entregas tenían duplicado: el teselado con su
 * atribución, el aviso de teselas que no cargan, el `ResizeObserver` que
 * revalida el tamaño y el encuadre. Los marcadores los dibuja cada módulo en su
 * propia capa, con `onReady`.
 *
 * El teselado de OSM es claro en los dos temas: en oscuro se invierte con el
 * token `--map-filter` (igual que la firma con `--ink-filter`), aplicado solo al
 * panel de teselas para que los pines conserven su color.
 */

import L from 'leaflet';
import * as React from 'react';

import 'leaflet/dist/leaflet.css';

import type { Coordinates } from '@/lib/locations/model';
import { cn } from '@/lib/utils';

/** Centro de México: lo que se ve mientras no hay ningún punto. */
const FALLBACK_VIEW: L.LatLngTuple = [23.6345, -102.5528];
const FALLBACK_ZOOM = 5;

export type MapCanvasProps = {
  /** Corre una vez con el mapa listo; lo que devuelva se usa al desmontar. */
  onReady?: (map: L.Map) => void | (() => void);
  onMapClick?: (point: Coordinates) => void;
  /**
   * Se llama una vez, cuando el contenedor toma su tamaño de verdad. El primer
   * encuadre ocurre con el mapa todavía sin medir y deja los puntos pegados al
   * borde: aquí el módulo lo vuelve a encuadrar.
   */
  onFirstSize?: (map: L.Map) => void;
  ariaLabel: string;
  className?: string;
  /** Capas de la interfaz sobre el mapa (avisos, tarjetas, botones). */
  children?: React.ReactNode;
  scrollWheelZoom?: boolean;
};

export function MapCanvas({
  onReady,
  onMapClick,
  onFirstSize,
  ariaLabel,
  className,
  children,
  scrollWheelZoom = false,
}: MapCanvasProps) {
  const container = React.useRef<HTMLDivElement>(null);
  const clickRef = React.useRef(onMapClick);
  const readyRef = React.useRef(onReady);
  const firstSizeRef = React.useRef(onFirstSize);
  const [tileError, setTileError] = React.useState(false);
  React.useEffect(() => {
    clickRef.current = onMapClick;
    readyRef.current = onReady;
    firstSizeRef.current = onFirstSize;
  }, [onMapClick, onReady, onFirstSize]);

  React.useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      scrollWheelZoom,
      zoomControl: true,
      attributionControl: true,
    }).setView(FALLBACK_VIEW, FALLBACK_ZOOM);

    // Sin prefetch ni descargas offline; se respeta el caché del navegador y la
    // atribución visible de OpenStreetMap.
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));

    const pane = map.getPane('tilePane');
    if (pane) pane.style.filter = 'var(--map-filter)';

    map.on('click', (event: L.LeafletMouseEvent) => {
      const point = event.latlng.wrap();
      clickRef.current?.({ lat: point.lat, lng: point.lng });
    });

    const cleanup = readyRef.current?.(map);
    let measured = false;
    const resize = new ResizeObserver(() => {
      map.invalidateSize();
      if (measured) return;
      measured = true;
      firstSizeRef.current?.(map);
    });
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      cleanup?.();
      map.remove();
    };
  }, [scrollWheelZoom]);

  return (
    <div className={cn('relative isolate', className)}>
      <div ref={container} aria-label={ariaLabel} className="bg-muted size-full" />
      {tileError && (
        <p
          role="status"
          className="bg-card/95 text-foreground absolute top-3 right-3 left-14 z-[500] rounded-xl p-3 text-xs shadow-lg"
        >
          No se pudo cargar parte del mapa. Revisa tu conexión; la lista y las coordenadas siguen
          funcionando.
        </p>
      )}
      {children}
    </div>
  );
}

/** Encuadra todos los puntos; con uno solo se acerca sin exagerar. */
export function fitToPoints(
  map: L.Map,
  points: Coordinates[],
  { maxZoom = 16, padding = 48 }: { maxZoom?: number; padding?: number } = {},
) {
  if (!points.length) {
    map.setView(FALLBACK_VIEW, FALLBACK_ZOOM, { animate: false });
    return;
  }
  if (points.length === 1) {
    map.setView([points[0]!.lat, points[0]!.lng], maxZoom, { animate: false });
    return;
  }
  map.fitBounds(L.latLngBounds(points.map((point) => [point.lat, point.lng] as L.LatLngTuple)), {
    padding: [padding, padding],
    maxZoom,
    animate: false,
  });
}

/** Centra el mapa en un punto sin alejarse de lo que ya estaba viendo. */
export function focusPoint(map: L.Map, point: Coordinates, minZoom = 16) {
  map.setView([point.lat, point.lng], Math.max(map.getZoom(), minZoom));
}

/**
 * Agrupa los puntos que caerían encimados en pantalla (menos de `gap` píxeles)
 * al zoom actual. Evita la dependencia de leaflet.markercluster: son decenas o
 * cientos de clientes, no miles.
 */
export function clusterByScreen<T extends { point: Coordinates }>(
  map: L.Map,
  items: T[],
  gap = 34,
): { point: Coordinates; items: T[] }[] {
  const groups: { sum: { lat: number; lng: number }; pixel: L.Point; items: T[] }[] = [];
  for (const item of items) {
    const pixel = map.latLngToLayerPoint([item.point.lat, item.point.lng]);
    const near = groups.find((group) => group.pixel.distanceTo(pixel) < gap);
    if (near) {
      near.items.push(item);
      near.sum.lat += item.point.lat;
      near.sum.lng += item.point.lng;
      continue;
    }
    groups.push({ sum: { ...item.point }, pixel, items: [item] });
  }
  return groups.map((group) => ({
    point: { lat: group.sum.lat / group.items.length, lng: group.sum.lng / group.items.length },
    items: group.items,
  }));
}
