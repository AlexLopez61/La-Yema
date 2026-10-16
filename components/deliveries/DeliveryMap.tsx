'use client';

/**
 * Mapa de paradas sobre el lienzo compartido (`components/map/MapCanvas`, el
 * mismo de Ubicaciones): pines con el número de la parada y el color de su
 * estado; con `route` une las paradas en su orden. Se carga con `next/dynamic`
 * (`ssr: false`) desde `DeliveryMapLazy`.
 */

import * as React from 'react';
import L from 'leaflet';

import { fitToPoints, MapCanvas } from '@/components/map/MapCanvas';
import type { DeliveryStatus } from '@/lib/deliveries/model';
import type { Coordinates } from '@/lib/locations/model';

export type MapStop = {
  id: string;
  point: Coordinates;
  label: string;
  status: DeliveryStatus;
  title: string;
};

export type DeliveryMapProps = {
  stops: MapStop[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Une las paradas pendientes en el orden recibido. */
  route?: boolean;
  me?: Coordinates | null;
  /** Cambia para volver a encuadrar todas las paradas. */
  fitKey?: string;
  className?: string;
};

// Colores de los tokens del tema (variables de `globals.css`).
const STATUS_BG: Record<DeliveryStatus, string> = {
  por_entregar: 'var(--ds-text-secondary)',
  en_camino: 'var(--ds-info)',
  entregada: 'var(--ds-success)',
  no_entregada: 'var(--ds-danger)',
};

function pin(label: string, status: DeliveryStatus, selected: boolean) {
  const size = selected ? 32 : 26;
  return L.divIcon({
    className: '',
    html: `<span style="display:grid;place-items:center;width:${size}px;height:${size}px;border-radius:9999px;background:${STATUS_BG[status]};color:var(--ds-bg-surface);border:2px solid var(--ds-bg-surface);box-shadow:var(--ds-shadow-md)${selected ? ',0 0 0 3px var(--ds-text-primary)' : ''};font:600 12px/1 var(--font-instrument-sans, system-ui);">${label}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

const ME_ICON = () =>
  L.divIcon({
    className: '',
    html: '<span style="display:block;width:16px;height:16px;border-radius:9999px;background:var(--ds-info);border:3px solid var(--ds-bg-surface);box-shadow:0 0 0 6px var(--ds-info-subtle)"></span>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

export default function DeliveryMap({
  stops,
  selectedId = null,
  onSelect,
  route = false,
  me = null,
  fitKey = '',
  className,
}: DeliveryMapProps) {
  const map = React.useRef<L.Map | null>(null);
  const layer = React.useRef<L.LayerGroup | null>(null);
  const onSelectRef = React.useRef(onSelect);
  React.useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const onReady = React.useCallback((instance: L.Map) => {
    map.current = instance;
    layer.current = L.layerGroup().addTo(instance);
    return () => {
      map.current = null;
      layer.current = null;
    };
  }, []);

  React.useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    if (route) {
      const path = stops
        .filter((s) => s.status === 'por_entregar' || s.status === 'en_camino')
        .map((s) => [s.point.lat, s.point.lng] as L.LatLngTuple);
      if (me && path.length) path.unshift([me.lat, me.lng]);
      if (path.length > 1) {
        L.polyline(path, {
          weight: 3,
          opacity: 0.8,
          dashArray: '6 6',
          className: 'stroke-info',
          interactive: false,
        }).addTo(group);
      }
    }
    for (const stop of stops) {
      const tooltip = document.createElement('span');
      tooltip.textContent = `${stop.label} · ${stop.title}`;
      L.marker([stop.point.lat, stop.point.lng], {
        icon: pin(stop.label, stop.status, stop.id === selectedId),
        title: stop.title,
        alt: stop.title,
        zIndexOffset: stop.id === selectedId ? 1000 : 0,
      })
        .bindTooltip(tooltip)
        .on('click', () => onSelectRef.current?.(stop.id))
        .addTo(group);
    }
    if (me) {
      L.marker([me.lat, me.lng], { icon: ME_ICON(), title: 'Tu ubicación', interactive: false })
        .bindTooltip('Tu ubicación')
        .addTo(group);
    }
  }, [stops, selectedId, route, me]);

  // Encuadra todas las paradas cuando cambia el conjunto (no al seleccionar).
  const pointsRef = React.useRef<Coordinates[]>([]);
  React.useEffect(() => {
    pointsRef.current = [...stops.map((s) => s.point), ...(me ? [me] : [])];
  }, [stops, me]);
  const refit = React.useCallback((instance: L.Map) => {
    fitToPoints(instance, pointsRef.current, { padding: 36 });
  }, []);
  React.useEffect(() => {
    if (map.current) fitToPoints(map.current, pointsRef.current, { padding: 36 });
  }, [fitKey]);

  React.useEffect(() => {
    const point = stops.find((s) => s.id === selectedId)?.point;
    const instance = map.current;
    if (point && instance && !instance.getBounds().contains([point.lat, point.lng])) {
      instance.panTo([point.lat, point.lng]);
    }
  }, [selectedId, stops]);

  return (
    <MapCanvas
      ariaLabel="Mapa de las entregas. Selecciona un punto para ver la parada."
      className={className}
      onFirstSize={refit}
      onReady={onReady}
    />
  );
}
