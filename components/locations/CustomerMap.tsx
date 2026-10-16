'use client';

/**
 * Pines de los clientes sobre el lienzo compartido (`components/map/MapCanvas`).
 *
 * Una chincheta POR DIRECCIÓN ubicada: la bodega y la casa del mismo cliente son
 * dos paradas distintas. El color dice el estado, no la zona (la zona se filtra
 * y agrupa en la lista): tinta = ubicada, Achiote = tiene vencido, Yema = el punto
 * que estás guardando. Las que caerían encimadas se agrupan con su número.
 *
 * Se carga con `next/dynamic` (`ssr: false`) desde `LocationsView`.
 */

import L from 'leaflet';
import * as React from 'react';

import { clusterByScreen, fitToPoints, focusPoint, MapCanvas } from '@/components/map/MapCanvas';
import type { Coordinates } from '@/lib/locations/model';

export type MapPin = {
  /** Id de la dirección. */
  id: string;
  customerId: string;
  point: Coordinates;
  title: string;
  subtitle: string;
  overdue: boolean;
};

type Props = {
  pins: MapPin[];
  selectedCustomerId: string | null;
  /** Punto por guardar: se arrastra y manda. */
  draft: Coordinates | null;
  editing: boolean;
  /** GPS de una entrega que se ofrece como ubicación. */
  suggestion: Coordinates | null;
  /** Cambia para volver a encuadrar todo (filtros + «Ver todos»). */
  fitKey: string;
  /** Sube para centrar en la dirección elegida (o en el cliente). */
  focusTick: number;
  focusAddressId: string | null;
  onSelect: (customerId: string, addressId: string) => void;
  onPick: (point: Coordinates) => void;
  onAdoptSuggestion?: () => void;
  className?: string;
  children?: React.ReactNode;
};

const RING = '0 0 0 3px var(--foreground)';

function dot({
  color,
  size,
  selected = false,
  label = '',
  dashed = false,
}: {
  color: string;
  size: number;
  selected?: boolean;
  label?: string;
  dashed?: boolean;
}) {
  const style = [
    'display:grid',
    'place-items:center',
    `width:${size}px`,
    `height:${size}px`,
    'border-radius:9999px',
    `background:${dashed ? 'transparent' : color}`,
    dashed ? `border:2px dashed ${color}` : 'border:2px solid var(--card)',
    `box-shadow:0 1px 6px rgb(0 0 0 / 0.35)${selected ? `,${RING}` : ''}`,
    'color:var(--card)',
    'font:600 11px/1 var(--font-instrument-sans, system-ui)',
  ].join(';');
  return L.divIcon({
    className: '',
    html: `<span style="${style}">${label}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export default function CustomerMap({
  pins,
  selectedCustomerId,
  draft,
  editing,
  suggestion,
  fitKey,
  focusTick,
  focusAddressId,
  onSelect,
  onPick,
  onAdoptSuggestion,
  className,
  children,
}: Props) {
  const map = React.useRef<L.Map | null>(null);
  const markers = React.useRef<L.LayerGroup | null>(null);
  const draftLayer = React.useRef<L.LayerGroup | null>(null);
  const handlers = React.useRef({
    onSelect,
    onPick,
    onAdoptSuggestion,
    editing,
    pins,
    selectedCustomerId,
    focusAddressId,
  });
  const [zoomTick, setZoomTick] = React.useState(0);
  React.useEffect(() => {
    handlers.current = {
      onSelect,
      onPick,
      onAdoptSuggestion,
      editing,
      pins,
      selectedCustomerId,
      focusAddressId,
    };
  }, [onSelect, onPick, onAdoptSuggestion, editing, pins, selectedCustomerId, focusAddressId]);

  const onReady = React.useCallback((instance: L.Map) => {
    map.current = instance;
    markers.current = L.layerGroup().addTo(instance);
    draftLayer.current = L.layerGroup().addTo(instance);
    // Al cambiar el zoom se rehace la agrupación: lo que estaba junto se separa.
    const bump = () => setZoomTick((value) => value + 1);
    instance.on('zoomend', bump);
    instance.on('moveend', bump);
    return () => {
      instance.off('zoomend', bump);
      instance.off('moveend', bump);
      map.current = null;
      markers.current = null;
      draftLayer.current = null;
    };
  }, []);

  const refit = React.useCallback((instance: L.Map) => {
    fitToPoints(
      instance,
      handlers.current.pins.map((pin) => pin.point),
    );
  }, []);

  const pickPoint = React.useCallback((point: Coordinates) => {
    if (!handlers.current.editing) return;
    handlers.current.onPick(point);
  }, []);

  // Pines y grupos.
  React.useEffect(() => {
    const layer = markers.current;
    const instance = map.current;
    if (!layer || !instance) return;
    layer.clearLayers();
    const visible = pins.filter((pin) => !(editing && pin.customerId === selectedCustomerId));
    for (const group of clusterByScreen(instance, visible)) {
      const selected = group.items.some((pin) => pin.customerId === selectedCustomerId);
      const overdue = group.items.some((pin) => pin.overdue);
      const many = group.items.length > 1;
      const first = group.items[0]!;
      const title = many
        ? `${group.items.length} clientes: ${group.items.map((pin) => pin.title).join(', ')}`
        : `${first.title} · ${first.subtitle}`;
      L.marker([group.point.lat, group.point.lng], {
        icon: dot({
          color: overdue ? 'var(--destructive-dot)' : 'var(--foreground)',
          size: many ? 28 : selected ? 24 : 20,
          selected,
          label: many ? String(group.items.length) : '',
        }),
        title,
        alt: title,
        keyboard: false,
      })
        .bindTooltip(title, { direction: 'top' })
        .on('click', () => {
          if (many && instance.getZoom() < 18) {
            instance.fitBounds(
              L.latLngBounds(
                group.items.map((pin) => [pin.point.lat, pin.point.lng] as L.LatLngTuple),
              ),
              { padding: [60, 60], maxZoom: 18 },
            );
            return;
          }
          handlers.current.onSelect(first.customerId, first.id);
        })
        .addTo(layer);
    }
  }, [pins, selectedCustomerId, editing, zoomTick]);

  // Punto por guardar (arrastrable) y GPS propuesto.
  React.useEffect(() => {
    const layer = draftLayer.current;
    const instance = map.current;
    if (!layer || !instance) return;
    layer.clearLayers();

    if (suggestion && editing) {
      const marker = L.marker([suggestion.lat, suggestion.lng], {
        icon: dot({ color: 'var(--info-dot)', size: 22, dashed: true }),
        title: 'Ubicación de una entrega',
        alt: 'Ubicación de una entrega',
      }).addTo(layer);
      marker.bindTooltip('Aquí entregó el repartidor · toca para usarla', { direction: 'top' });
      marker.on('click', () => handlers.current.onAdoptSuggestion?.());
    }

    if (!editing || !draft) return;
    const marker = L.marker([draft.lat, draft.lng], {
      icon: dot({ color: 'var(--link)', size: 26, selected: true }),
      draggable: true,
      title: 'Ubicación por guardar',
      alt: 'Ubicación por guardar',
      zIndexOffset: 1000,
    }).addTo(layer);
    marker.on('dragend', () => {
      const point = marker.getLatLng().wrap();
      handlers.current.onPick({ lat: point.lat, lng: point.lng });
    });
    if (!instance.getBounds().contains([draft.lat, draft.lng]))
      focusPoint(instance, draft, Math.max(instance.getZoom(), 16));
  }, [draft, editing, suggestion]);

  // «Ver todos».
  React.useEffect(() => {
    if (map.current)
      fitToPoints(
        map.current,
        pins.map((pin) => pin.point),
      );
    // La lista de pines cambia con los filtros: encuadrar de nuevo es lo esperado.
  }, [fitKey, pins]);

  // Centrar en lo elegido desde la lista (la dirección, o la primera del cliente).
  React.useEffect(() => {
    if (!focusTick || !map.current) return;
    const {
      pins: current,
      selectedCustomerId: customer,
      focusAddressId: address,
    } = handlers.current;
    const pin =
      current.find((item) => item.id === address) ??
      current.find((item) => item.customerId === customer);
    if (pin) focusPoint(map.current, pin.point);
  }, [focusTick]);

  return (
    <MapCanvas
      ariaLabel="Mapa de clientes. Cada chincheta es una dirección; toca una para ver al cliente."
      className={className}
      onFirstSize={refit}
      onMapClick={pickPoint}
      onReady={onReady}
    >
      {children}
    </MapCanvas>
  );
}
