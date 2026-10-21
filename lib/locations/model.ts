/**
 * Ubicaciones: tipos y reglas que comparten servidor y cliente.
 *
 * El punto de una dirección es un DATO (`customer_addresses.lat/lng`, 0018),
 * derivado en SQL del link guardado. `parseMapCoordinates` sigue aquí porque la
 * app resuelve y valida el link ANTES de guardarlo (y porque Entregas saca el
 * punto del mismo texto); es el espejo de `public.parse_map_point`.
 */

export type Coordinates = { lat: number; lng: number };

/** Cómo se obtuvo el punto. `entrega` = GPS del repartidor: el más confiable. */
export type LocationSource = 'link' | 'mapa' | 'gps' | 'entrega' | 'busqueda';

export type LocationAddress = {
  id: string;
  label: string;
  address: string | null;
  references: string | null;
  location: string | null;
  zoneId: string | null;
  isDefault: boolean;
  point: Coordinates | null;
  source: LocationSource | null;
  locatedAt: string | null;
};

export type LocationCustomer = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  address: string | null;
  zoneId: string | null;
  isActive: boolean;
  addresses: LocationAddress[];
};

export type LocationZone = { id: string; name: string; isActive: boolean };

/** Venta del periodo, saldo y vencido por cliente (RPC `customer_map_metrics`). */
export type CustomerMetrics = {
  amount: number;
  salesCount: number;
  lastDate: string | null;
  balance: number;
  overdue: number;
};

/** El GPS con el que el repartidor marcó «Entregada» (RPC `customer_delivery_points`). */
export type DeliveryPoint = {
  customerId: string;
  addressId: string | null;
  saleId: string;
  folio: string;
  point: Coordinates;
  at: string;
};

/** Un lugar encontrado por el buscador de direcciones (Nominatim / OSM). */
export type PlaceResult = { name: string; detail: string; point: Coordinates };

function coordinates(lat: string | number | null, lng: string | number | null): Coordinates | null {
  if (lat === null || lng === null || lat === '' || lng === '') return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
  if (Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) return null;
  // (0, 0) es mar abierto frente a África: siempre es un dato perdido.
  if (point.lat === 0 && point.lng === 0) return null;
  return point;
}

const PAIR = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

/**
 * Solo pines explícitos: la posición de cámara de un mapa (`@lat,lng,17z`) no
 * es el domicilio de un cliente, y un link corto no trae coordenadas (lo
 * resuelve `resolveMapLink` en el servidor antes de guardar).
 */
export function parseMapCoordinates(value: string | null | undefined): Coordinates | null {
  if (!value) return null;
  const pair = value.match(PAIR);
  if (pair) return coordinates(pair[1]!, pair[2]!);
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const google = /(^|\.)google\.(com|com\.mx)$/.test(url.hostname);
    if (google) {
      // Una página de lugar puede tener otra cámara; manda su pin.
      const pin = decodeURIComponent(url.pathname + url.search).match(
        /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
      );
      if (pin) return coordinates(pin[1]!, pin[2]!);
      for (const key of ['q', 'query']) {
        const match = url.searchParams.get(key)?.match(PAIR);
        if (match) return coordinates(match[1]!, match[2]!);
      }
      const search = decodeURIComponent(url.pathname).match(
        /\/maps\/search\/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)(?:\/|$)/,
      );
      if (search) return coordinates(search[1]!, search[2]!);
    }
    if (/(^|\.)openstreetmap\.org$/.test(url.hostname))
      return coordinates(url.searchParams.get('mlat'), url.searchParams.get('mlon'));
  } catch {
    /* Un link corto o una dirección escrita no traen punto. */
  }
  return null;
}

/** El link canónico que guardamos: lo entiende Maps, la app y Entregas. */
export function pointToMapsUrl(point: Coordinates): string {
  return `https://www.google.com/maps?q=${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

/**
 * Lo que se le pide a Google Maps para dibujar un lugar: el punto exacto si lo
 * hay; si no, la dirección escrita con su código postal (aproximada). Un código
 * solo, sin calle, enseña su colonia.
 */
export type MapsPlace = { query: string; zoom: number; exact: boolean };

export function mapsPlace({
  point,
  address,
  postalCode,
}: {
  point: Coordinates | null;
  address?: string | null;
  postalCode?: string | null;
}): MapsPlace | null {
  if (point)
    return { query: `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`, zoom: 17, exact: true };
  const street = address?.trim() ?? '';
  const hasStreet = street.length >= 4;
  const code = postalCode?.trim() ?? '';
  const hasCode = /^\d{5}$/.test(code);
  if (!hasStreet && !hasCode) return null;
  const parts = [hasStreet ? street : '', hasCode ? code : '', 'México'].filter(Boolean);
  return { query: parts.join(', '), zoom: hasStreet ? 16 : 14, exact: false };
}

/** El mapa de Google Maps para un `<iframe>` (embebido sin llave de API). */
export function googleMapsEmbedUrl(place: MapsPlace): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(place.query)}&z=${place.zoom}&hl=es&output=embed`;
}

/** El mismo lugar en Google Maps (pestaña nueva o la app del teléfono). */
export function googleMapsSearchUrl(place: MapsPlace): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.query)}`;
}

/** Navegación paso a paso hacia el punto. */
export function directionsUrl(point: Coordinates): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${point.lat.toFixed(6)},${point.lng.toFixed(6)}&travelmode=driving`;
}

export function samePoint(a: Coordinates | null, b: Coordinates | null): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;
}

export function formatPoint(point: Coordinates): string {
  return `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`;
}

const SOURCE_LABEL: Record<LocationSource, string> = {
  link: 'Link de Maps',
  mapa: 'Marcada en el mapa',
  gps: 'Tomada en el domicilio',
  entrega: 'Verificada en una entrega',
  busqueda: 'Buscada por dirección',
};
export function sourceLabel(source: LocationSource | null): string {
  return source ? SOURCE_LABEL[source] : 'Sin ubicación';
}

/** La dirección principal, o la primera activa. */
export function defaultAddress(customer: LocationCustomer): LocationAddress | null {
  return customer.addresses.find((a) => a.isDefault) ?? customer.addresses[0] ?? null;
}

export function locatedAddresses(customer: LocationCustomer): LocationAddress[] {
  return customer.addresses.filter((a) => a.point !== null);
}

/** Un cliente está ubicado si al menos una de sus direcciones tiene punto. */
export function isLocated(customer: LocationCustomer): boolean {
  return customer.addresses.some((a) => a.point !== null);
}

/** Zonas donde el cliente tiene direcciones (la del cliente si no hay ninguna). */
export function customerZoneIds(customer: LocationCustomer): (string | null)[] {
  const ids = new Set<string | null>();
  for (const address of customer.addresses) ids.add(address.zoneId ?? customer.zoneId ?? null);
  if (!ids.size) ids.add(customer.zoneId ?? null);
  return [...ids];
}

/** Distancia en metros (haversine); sirve para «lejos de su zona» y para ordenar. */
export function metersBetween(a: Coordinates, b: Coordinates): number {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Busca por nombre, negocio, folio, teléfono (solo dígitos) o dirección. */
export function matchesQuery(customer: LocationCustomer, needle: string): boolean {
  if (!needle) return true;
  const digits = needle.replace(/\D/g, '');
  if (digits.length >= 3 && (customer.phone ?? '').replace(/\D/g, '').includes(digits)) return true;
  const haystack = normalizeText(
    [
      customer.name,
      customer.contactName ?? '',
      customer.folio,
      customer.address ?? '',
      ...customer.addresses.map((a) => `${a.label} ${a.address ?? ''}`),
    ].join(' '),
  );
  return haystack.includes(normalizeText(needle));
}
