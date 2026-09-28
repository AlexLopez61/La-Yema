import 'server-only';

/**
 * Del texto que pega el usuario al punto en el mapa.
 *
 * El formulario invita a pegar `https://maps.app.goo.gl/…` (lo que comparte el
 * teléfono) y ese link NO trae coordenadas: hay que seguir su redirección. Se
 * hace en el servidor —el navegador no puede por CORS— y solo hacia hosts de
 * mapas conocidos.
 *
 * El buscador de direcciones usa Nominatim (OpenStreetMap), que es gratuito y
 * pide identificarse y no pasar de una consulta por segundo: de eso se encargan
 * `UA` y `throttle`, más un caché corto en memoria.
 */

import { parseMapCoordinates, type Coordinates, type PlaceResult } from '@/lib/locations/model';

const LINK_HOSTS = [
  'maps.app.goo.gl',
  'goo.gl',
  'maps.google.com',
  'www.google.com',
  'google.com',
  'www.google.com.mx',
  'google.com.mx',
  'www.openstreetmap.org',
  'openstreetmap.org',
  'osm.org',
];

const UA = 'LaYema/1.0 (app interna de ventas; contacto: layema@gmail.com)';
const TIMEOUT_MS = 7000;
/** Google mete el pin en el HTML de la página del lugar; no hace falta más. */
const MAX_BODY = 300_000;

export type ResolvedLink =
  { ok: true; point: Coordinates; from: 'texto' | 'link' } | { ok: false; reason: string };

function mapHost(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return LINK_HOSTS.includes(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

/** Busca el pin en el cuerpo de la respuesta (`!3d…!4d…` o `?q=lat,lng`). */
function pointInBody(body: string): Coordinates | null {
  const pin = body.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pin) return parseMapCoordinates(`${pin[1]}, ${pin[2]}`);
  const pair = body.match(/[?&](?:q|query)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);
  return pair ? parseMapCoordinates(`${pair[1]}, ${pair[2]}`) : null;
}

/**
 * Coordenadas del texto pegado. Si es un link de mapas sin punto, sigue su
 * redirección una vez y lo vuelve a intentar.
 */
export async function resolveMapLink(value: string): Promise<ResolvedLink> {
  const text = value.trim();
  if (!text) return { ok: false, reason: 'Pega el link de Maps o las coordenadas.' };

  const direct = parseMapCoordinates(text);
  if (direct) return { ok: true, point: direct, from: 'texto' };

  const url = mapHost(text);
  if (!url) {
    return {
      ok: false,
      reason:
        'Eso no parece un link de Google Maps ni un par de coordenadas. Comparte la ubicación desde Maps o márcala en el mapa.',
    };
  }

  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': UA, 'accept-language': 'es-MX,es' },
      cache: 'no-store',
    });
    const final = mapHost(response.url);
    if (!final) return { ok: false, reason: 'El link llevó a un sitio que no es Google Maps.' };
    const point = parseMapCoordinates(response.url);
    if (point) return { ok: true, point, from: 'link' };
    const body = (await response.text()).slice(0, MAX_BODY);
    const inBody = pointInBody(body);
    if (inBody) return { ok: true, point: inBody, from: 'link' };
    return {
      ok: false,
      reason:
        'Ese link no trae un punto exacto (puede ser una búsqueda o un mapa sin pin). Abre la ubicación en Maps, toca el pin y comparte ese link, o márcala en el mapa.',
    };
  } catch {
    return {
      ok: false,
      reason:
        'No pudimos abrir el link. Revisa tu conexión o marca la ubicación en el mapa; también puedes pegar las coordenadas.',
    };
  }
}

// ---------------------------------------------------------------------------
// Buscador de direcciones (Nominatim / OpenStreetMap)
// ---------------------------------------------------------------------------

const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX = 100;
const cache = new Map<string, { at: number; results: PlaceResult[] }>();
let lastCall = 0;

/** Política de uso de Nominatim: una consulta por segundo como máximo. */
async function throttle() {
  const wait = 1100 - (Date.now() - lastCall);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastCall = Date.now();
}

type NominatimPlace = {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
};

/** Hasta 5 lugares en México para una dirección escrita. */
export async function searchPlaces(query: string): Promise<PlaceResult[]> {
  const needle = query.trim().replace(/\s+/g, ' ');
  if (needle.length < 4) return [];
  const key = needle.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.results;

  await throttle();
  const url = new URL(SEARCH_URL);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', needle);
  url.searchParams.set('countrycodes', 'mx');
  url.searchParams.set('limit', '5');
  url.searchParams.set('accept-language', 'es');

  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': UA, accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`nominatim ${response.status}`);
  const raw = (await response.json()) as NominatimPlace[];

  const results: PlaceResult[] = [];
  for (const place of Array.isArray(raw) ? raw : []) {
    const point = parseMapCoordinates(`${place.lat ?? ''}, ${place.lon ?? ''}`);
    if (!point) continue;
    const parts = (place.display_name ?? '').split(',').map((part) => part.trim());
    results.push({
      name: place.name || parts[0] || 'Lugar sin nombre',
      detail: parts.slice(place.name ? 0 : 1).join(', '),
      point,
    });
  }
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(key, { at: Date.now(), results });
  return results;
}
