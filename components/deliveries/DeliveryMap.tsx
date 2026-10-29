'use client';

/**
 * Mapa de paradas sobre el lienzo compartido (`components/map/MapCanvas`, el
 * mismo de Ubicaciones): pines con el número de la parada y el color de su
 * estado; con `route` une las paradas pendientes en su orden. Se carga con
 * `next/dynamic` (`ssr: false`) desde `DeliveryMapLazy`.
 *
 * Las paradas que caerían encimadas se agrupan en un pin con su número
 * (`clusterByScreen`, como en Ubicaciones): tocarlo acerca el mapa y, si ya
 * no se separan (el mismo domicilio), abre la lista de esas paradas.
 */

import * as React from 'react';
import L from 'leaflet';

import { clusterByScreen, fitToPoints, MapCanvas } from '@/components/map/MapCanvas';
import type { DeliveryStatus } from '@/lib/deliveries/model';
import type { Coordinates } from '@/lib/locations/model';
import { cn } from '@/lib/utils';

export type MapStop = {
  id: string;
  point: Coordinates;
  label: string;
  status: DeliveryStatus;
  title: string;
};

export type DeliveryMapProps = {
  stops: MapStop[];
  /**
   * Lo que se encuadra cuando `stops` llega vacío (el filtro no dejó nada):
   * normalmente todas las paradas del día, para que el mapa no se vaya a todo
   * México.
   */
  fallbackPoints?: Coordinates[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Une las paradas pendientes en el orden recibido. */
  route?: boolean;
  me?: Coordinates | null;
  /** Cambia para volver a encuadrar todas las paradas. */
  fitKey?: string;
  /** Alto que tapa el borde de abajo (la ficha encima del mapa): el pin elegido se acomoda arriba. */
  coverBottom?: number;
  className?: string;
  /** Capas encima del mapa (avisos, botones, la ficha). */
  children?: React.ReactNode;
};

// Colores de los tokens del tema (variables de `globals.css`). El número va en
// el color que lee sobre cada relleno: Tinta sobre la Yema, nunca blanco.
const STATUS_BG: Record<DeliveryStatus, string> = {
  por_entregar: 'var(--ds-text-secondary)',
  en_camino: 'var(--ds-info)',
  entregada: 'var(--ds-success)',
  no_entregada: 'var(--ds-danger)',
};
const STATUS_FG: Record<DeliveryStatus, string> = {
  por_entregar: 'var(--ds-bg-surface)',
  en_camino: 'var(--primary-foreground)',
  entregada: 'var(--ds-bg-surface)',
  no_entregada: 'var(--ds-bg-surface)',
};
const RING = '0 0 0 3px var(--ds-text-primary)';

function pinHtml(style: string[], label: string) {
  return `<span style="${style.join(';')}">${label}</span>`;
}

function stopIcon(stop: MapStop, selected: boolean) {
  const size = selected ? 32 : 26;
  return L.divIcon({
    className: '',
    html: pinHtml(
      [
        'display:grid',
        'place-items:center',
        `width:${size}px`,
        `height:${size}px`,
        'border-radius:9999px',
        `background:${STATUS_BG[stop.status]}`,
        `color:${STATUS_FG[stop.status]}`,
        'border:2px solid var(--ds-bg-surface)',
        `box-shadow:var(--ds-shadow-md)${selected ? `,${RING}` : ''}`,
        'font:600 12px/1 var(--font-instrument-sans, system-ui)',
      ],
      stop.label,
    ),
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function groupIcon(count: number) {
  const size = 34;
  return L.divIcon({
    className: '',
    html: pinHtml(
      [
        'display:grid',
        'place-items:center',
        `width:${size}px`,
        `height:${size}px`,
        'border-radius:9999px',
        'background:var(--ds-text-primary)',
        'color:var(--ds-bg-surface)',
        'border:2px solid var(--ds-bg-surface)',
        'box-shadow:var(--ds-shadow-md),0 0 0 5px rgb(0 0 0 / 0.12)',
        'font:600 13px/1 var(--font-instrument-sans, system-ui)',
      ],
      String(count),
    ),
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

/** Todos en el mismo punto (o casi): acercar ya no los separa. */
function samePoint(items: MapStop[]): boolean {
  const [first] = items;
  return items.every(
    (s) =>
      Math.abs(s.point.lat - first!.point.lat) < 1e-5 &&
      Math.abs(s.point.lng - first!.point.lng) < 1e-5,
  );
}

/** Grupo abierto con su lista; `x`/`y` en píxeles del mapa (se cierra al moverlo). */
type OpenGroup = { x: number; y: number; items: MapStop[] };

export default function DeliveryMap({
  stops,
  fallbackPoints,
  selectedId = null,
  onSelect,
  route = false,
  me = null,
  fitKey = '',
  coverBottom = 0,
  className,
  children,
}: DeliveryMapProps) {
  const map = React.useRef<L.Map | null>(null);
  const layer = React.useRef<L.LayerGroup | null>(null);
  const onSelectRef = React.useRef(onSelect);
  React.useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);
  const [zoomTick, setZoomTick] = React.useState(0);
  const [group, setGroup] = React.useState<OpenGroup | null>(null);

  const onReady = React.useCallback((instance: L.Map) => {
    map.current = instance;
    layer.current = L.layerGroup().addTo(instance);
    // Al cambiar el zoom se rehace la agrupación: lo que estaba junto se separa.
    const bump = () => setZoomTick((n) => n + 1);
    const close = () => setGroup(null);
    instance.on('zoomend', bump);
    instance.on('moveend', bump);
    instance.on('movestart', close);
    instance.on('click', close);
    return () => {
      instance.off('zoomend', bump);
      instance.off('moveend', bump);
      instance.off('movestart', close);
      instance.off('click', close);
      map.current = null;
      layer.current = null;
    };
  }, []);

  React.useEffect(() => {
    const instance = map.current;
    const target = layer.current;
    if (!instance || !target) return;
    target.clearLayers();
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
        }).addTo(target);
      }
    }
    // La parada elegida va sola y encima, con su número: no se esconde en su grupo.
    const chosen = stops.find((s) => s.id === selectedId) ?? null;
    const rest = chosen ? stops.filter((s) => s !== chosen) : stops;
    if (chosen) {
      const tooltip = document.createElement('span');
      tooltip.textContent = `${chosen.label} · ${chosen.title}`;
      L.marker([chosen.point.lat, chosen.point.lng], {
        icon: stopIcon(chosen, true),
        title: tooltip.textContent,
        alt: tooltip.textContent,
        keyboard: false,
        zIndexOffset: 1000,
      })
        .bindTooltip(tooltip)
        .addTo(target);
    }
    for (const cluster of clusterByScreen(instance, rest, 30)) {
      const many = cluster.items.length > 1;
      const title = many
        ? `${cluster.items.length} paradas: ${cluster.items.map((s) => `${s.label} ${s.title}`).join(', ')}`
        : `${cluster.items[0]!.label} · ${cluster.items[0]!.title}`;
      const tooltip = document.createElement('span');
      tooltip.textContent = many ? `${cluster.items.length} paradas aquí` : title;
      L.marker([cluster.point.lat, cluster.point.lng], {
        icon: many ? groupIcon(cluster.items.length) : stopIcon(cluster.items[0]!, false),
        title,
        alt: title,
        keyboard: false,
      })
        .bindTooltip(tooltip)
        .on('click', () => {
          if (!many) {
            onSelectRef.current?.(cluster.items[0]!.id);
            return;
          }
          if (!samePoint(cluster.items) && instance.getZoom() < 18) {
            instance.fitBounds(
              L.latLngBounds(cluster.items.map((s) => [s.point.lat, s.point.lng] as L.LatLngTuple)),
              { padding: [60, 60], maxZoom: 18 },
            );
            return;
          }
          const at = instance.latLngToContainerPoint([cluster.point.lat, cluster.point.lng]);
          setGroup({ x: at.x, y: at.y, items: cluster.items });
        })
        .addTo(target);
    }
    if (me) {
      L.marker([me.lat, me.lng], { icon: ME_ICON(), title: 'Tu ubicación', interactive: false })
        .bindTooltip('Tu ubicación')
        .addTo(target);
    }
  }, [stops, selectedId, route, me, zoomTick]);

  // Encuadra cuando cambia el conjunto (no al seleccionar). Sin puntos, encuadra
  // los de respaldo; sin ninguno, se queda donde estaba. Al moverse el mapa, la
  // lista de un grupo abierto se cierra sola (`movestart`).
  const pointsRef = React.useRef<Coordinates[]>([]);
  const coverRef = React.useRef(coverBottom);
  React.useEffect(() => {
    const own = [...stops.map((s) => s.point), ...(me ? [me] : [])];
    pointsRef.current = own.length ? own : (fallbackPoints ?? []);
    coverRef.current = coverBottom;
  }, [stops, me, fallbackPoints, coverBottom]);
  const refit = React.useCallback((instance: L.Map) => {
    const points = pointsRef.current;
    if (points.length > 1 && coverRef.current > 0) {
      // Lo que tapa el borde de abajo (la barra o la ficha) no cuenta como mapa.
      instance.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as L.LatLngTuple)), {
        paddingTopLeft: [36, 56],
        paddingBottomRight: [36, coverRef.current + 36],
        maxZoom: 16,
        animate: false,
      });
    } else if (points.length) {
      fitToPoints(instance, points, { padding: 36 });
    }
  }, []);
  React.useEffect(() => {
    if (map.current) refit(map.current);
  }, [fitKey, refit]);

  // La parada elegida queda a la vista, arriba de lo que tapa el borde de abajo.
  React.useEffect(() => {
    const point = stops.find((s) => s.id === selectedId)?.point;
    const instance = map.current;
    if (!point || !instance) return;
    instance.panInside([point.lat, point.lng], {
      paddingTopLeft: [48, 64],
      paddingBottomRight: [48, coverBottom + 48],
    });
  }, [selectedId, stops, coverBottom]);

  return (
    <MapCanvas
      ariaLabel="Mapa de las entregas. Selecciona un punto para ver la parada."
      className={className}
      onFirstSize={refit}
      onReady={onReady}
    >
      {group && (
        <div
          role="dialog"
          aria-label={`${group.items.length} paradas en este punto`}
          className="bg-card animate-in fade-in-0 absolute z-[600] w-60 -translate-x-1/2 rounded-xl p-1.5 shadow-lg duration-150"
          style={{ left: group.x, top: group.y + 22 }}
        >
          <p className="text-text-tertiary px-2 pt-1 pb-1.5 text-xs">
            {group.items.length} paradas en este punto
          </p>
          <ul className="max-h-56 overflow-y-auto">
            {group.items.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    setGroup(null);
                    onSelectRef.current?.(s.id);
                  }}
                  className={cn(
                    'hover:bg-row-hover focus-visible:shadow-focus flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors duration-150 outline-none',
                    s.id === selectedId && 'bg-bg-elevated',
                  )}
                >
                  <span
                    aria-hidden
                    className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums"
                    style={{ background: STATUS_BG[s.status], color: STATUS_FG[s.status] }}
                  >
                    {s.label}
                  </span>
                  <span className="text-text-primary min-w-0 truncate">{s.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {children}
    </MapCanvas>
  );
}
