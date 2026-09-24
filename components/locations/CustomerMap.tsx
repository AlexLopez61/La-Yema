'use client';

import * as React from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { zoneColor, type Coordinates, type LocationCustomer } from '@/lib/locations/model';

type Props = {
  customers: LocationCustomer[];
  selectedId: string | null;
  draft: Coordinates | null;
  editing: boolean;
  fitRequest: number;
  onSelect: (id: string) => void;
  onPick: (point: Coordinates) => void;
};

function pin(color: string, selected: boolean) {
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:22px;height:22px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 1px 6px #0006${selected ? ',0 0 0 3px #111' : ''}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export default function CustomerMap({
  customers,
  selectedId,
  draft,
  editing,
  fitRequest,
  onSelect,
  onPick,
}: Props) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<L.Map | null>(null);
  const markers = React.useRef<L.LayerGroup | null>(null);
  const draftLayer = React.useRef<L.LayerGroup | null>(null);
  const handlers = React.useRef({ onSelect, onPick, editing });
  const [tileError, setTileError] = React.useState(false);
  React.useEffect(() => {
    handlers.current = { onSelect, onPick, editing };
  }, [onSelect, onPick, editing]);

  React.useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, { scrollWheelZoom: false }).setView(
      [23.6345, -102.5528],
      5,
    );
    map.current = instance;
    // No prefetch/offline downloads; browser caching and visible OSM attribution are retained.
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(instance);
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));
    markers.current = L.layerGroup().addTo(instance);
    draftLayer.current = L.layerGroup().addTo(instance);
    instance.on('click', (event: L.LeafletMouseEvent) => {
      if (!handlers.current.editing) return;
      const point = event.latlng.wrap();
      handlers.current.onPick({ lat: point.lat, lng: point.lng });
    });
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = null;
      markers.current = null;
      draftLayer.current = null;
    };
  }, []);

  React.useEffect(() => {
    const layer = markers.current;
    if (!layer) return;
    layer.clearLayers();
    for (const customer of customers) {
      if (!customer.coordinates || (editing && customer.id === selectedId)) continue;
      const label = document.createElement('span');
      label.textContent = customer.name;
      L.marker([customer.coordinates.lat, customer.coordinates.lng], {
        icon: pin(zoneColor(customer.zoneId), customer.id === selectedId),
        title: customer.name,
        alt: customer.name,
      })
        .bindTooltip(label)
        .on('click', () => handlers.current.onSelect(customer.id))
        .addTo(layer);
    }
  }, [customers, selectedId, editing]);

  React.useEffect(() => {
    const points = customers.flatMap((customer) =>
      customer.coordinates
        ? [[customer.coordinates.lat, customer.coordinates.lng] as L.LatLngTuple]
        : [],
    );
    if (points.length)
      map.current?.fitBounds(L.latLngBounds(points), {
        padding: [40, 40],
        maxZoom: 16,
        animate: false,
      });
  }, [customers, fitRequest]);

  React.useEffect(() => {
    const point = customers.find((customer) => customer.id === selectedId)?.coordinates;
    if (point) map.current?.setView([point.lat, point.lng], Math.max(map.current.getZoom(), 16));
  }, [selectedId, customers]);

  React.useEffect(() => {
    const layer = draftLayer.current;
    const instance = map.current;
    if (!layer || !instance) return;
    layer.clearLayers();
    if (!editing || !draft) return;
    const marker = L.marker([draft.lat, draft.lng], {
      icon: pin('#111827', true),
      draggable: true,
      title: 'Ubicación por guardar',
      alt: 'Ubicación por guardar',
    }).addTo(layer);
    marker.on('dragend', () => {
      const point = marker.getLatLng().wrap();
      handlers.current.onPick({ lat: point.lat, lng: point.lng });
    });
    if (!instance.getBounds().contains([draft.lat, draft.lng]))
      instance.setView([draft.lat, draft.lng], 16);
  }, [draft, editing]);

  return (
    <div className="relative isolate">
      <div
        ref={container}
        aria-label="Mapa de clientes con compras. Selecciona un marcador para ver al cliente."
        className="h-[420px] w-full bg-bg-overlay sm:h-[520px]"
      />
      {editing && (
        <div className="pointer-events-none absolute bottom-7 left-1/2 z-[500] w-max max-w-[90%] -translate-x-1/2 rounded-lg bg-background/95 px-3 py-2 text-center text-xs text-foreground shadow-sm">
          Toca el mapa o arrastra el punto para ubicar al cliente.
        </div>
      )}
      {tileError && (
        <p
          role="status"
          className="absolute left-14 right-3 top-3 z-[500] rounded-lg bg-background/95 p-3 text-xs text-foreground"
        >
          No se pudo cargar parte del mapa. Revisa tu conexión; puedes seguir usando la lista y las
          coordenadas.
        </p>
      )}
    </div>
  );
}
