export type Coordinates = { lat: number; lng: number };

export type LocationCustomer = {
  id: string;
  folio: string;
  name: string;
  businessName: string | null;
  phone: string | null;
  address: string | null;
  zoneId: string | null;
  mapsUrl: string | null;
  isActive: boolean;
  coordinates: Coordinates | null;
};

export type LocationZone = { id: string; name: string; isActive: boolean };

function coordinates(lat: string | null, lng: string | null): Coordinates | null {
  if (!lat?.trim() || !lng?.trim()) return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  return Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180
    ? point
    : null;
}

const PAIR = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

/** Only explicit pins are imported; a map's @camera position is not a customer's address. */
export function parseMapCoordinates(value: string | null | undefined): Coordinates | null {
  if (!value) return null;
  const pair = value.match(PAIR);
  if (pair) return coordinates(pair[1]!, pair[2]!);
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const google = /(^|\.)google\.(com|com\.mx)$/.test(url.hostname);
    if (google) {
      // A place URL may have a different viewport; its data pin takes precedence.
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
    /* Short links and plain addresses require selecting a pin, not guessing. */
  }
  return null;
}

export function pointToMapsUrl(point: Coordinates): string {
  return `https://www.google.com/maps?q=${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

const ZONE_COLORS = ['#2563eb', '#d97706', '#7c3aed', '#059669', '#db2777', '#0891b2', '#dc2626'];
export function zoneColor(id: string | null): string {
  if (!id) return '#64748b';
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ZONE_COLORS[hash % ZONE_COLORS.length]!;
}
