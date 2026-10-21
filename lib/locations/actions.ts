'use server';

import { revalidatePath } from 'next/cache';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requireAnyPermission } from '@/lib/auth/requirePermission';
import {
  pointToMapsUrl,
  type Coordinates,
  type LocationSource,
  type PlaceResult,
} from '@/lib/locations/model';
import { resolveMapLink, searchPlaces } from '@/lib/locations/resolve';
import {
  addressPointSchema,
  mapLinkSchema,
  placeQuerySchema,
  type AddressPointInput,
} from '@/lib/locations/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const WRITE = ['clientes.editar', 'ventas.crear'] as const;

function revalidateLocations() {
  for (const path of ['/ubicaciones', '/clientes', '/entregas', '/ventas/nueva'])
    revalidatePath(path);
}

export type SavedPoint = {
  id: string;
  isDefault: boolean;
  location: string | null;
  point: Coordinates | null;
  source: LocationSource | null;
  zoneId: string | null;
};

/**
 * Guarda la ubicación de una dirección por el único camino que escribe
 * direcciones (`save_customer_address`): la app manda el link canónico y el
 * trigger de la 0018 deriva lat/lng. `location_source` deja registrado CÓMO se
 * ubicó, para poder decir «verificada en una entrega».
 */
export async function saveAddressPointAction(
  input: AddressPointInput,
): Promise<ActionResult<SavedPoint>> {
  const auth = await requireAnyPermission(WRITE);
  if (!auth.ok) return auth;

  const parsed = addressPointSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_customer_address', {
    payload: {
      id: v.addressId ?? null,
      customer_id: v.customerId,
      label: v.label,
      address: v.address ?? null,
      references: v.references ?? null,
      location: v.point ? pointToMapsUrl(v.point) : null,
      location_source: v.source,
      zone_id: v.zoneId ?? null,
      is_default: v.isDefault ?? false,
    } as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    // Sin punto y sin calle no hay dirección que guardar: el aviso va al campo.
    return error.message === 'address_required'
      ? fail(message, { address: message })
      : fail(message);
  }

  const raw = (data ?? {}) as {
    id?: string;
    is_default?: boolean;
    location?: string | null;
    lat?: number | string | null;
    lng?: number | string | null;
    located_source?: string | null;
    zone_id?: string | null;
  };
  const lat = raw.lat === null || raw.lat === undefined ? null : Number(raw.lat);
  const lng = raw.lng === null || raw.lng === undefined ? null : Number(raw.lng);
  revalidateLocations();
  return ok({
    id: String(raw.id ?? ''),
    isDefault: Boolean(raw.is_default),
    location: raw.location ?? null,
    point: lat !== null && lng !== null ? { lat, lng } : null,
    source: (raw.located_source as LocationSource | null) ?? null,
    zoneId: raw.zone_id ?? null,
  });
}

/**
 * Convierte en punto lo que pegó el usuario. Un link corto de Maps solo se
 * puede resolver desde el servidor (el navegador no puede por CORS).
 */
export async function resolveMapLinkAction(
  value: string,
): Promise<ActionResult<{ point: Coordinates }>> {
  // Solo lee: también lo usa el alta de cliente (`clientes.crear`).
  const auth = await requireAnyPermission([...WRITE, 'clientes.crear']);
  if (!auth.ok) return auth;

  const parsed = mapLinkSchema.safeParse(value);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? INVALID_DATA_MESSAGE);

  const result = await resolveMapLink(parsed.data);
  return result.ok ? ok({ point: result.point }) : fail(result.reason);
}

/** Busca una dirección escrita con Nominatim (OpenStreetMap). */
export async function searchPlacesAction(
  query: string,
): Promise<ActionResult<{ results: PlaceResult[] }>> {
  const auth = await requireAnyPermission(WRITE);
  if (!auth.ok) return auth;

  const parsed = placeQuerySchema.safeParse(query);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? INVALID_DATA_MESSAGE);

  try {
    return ok({ results: await searchPlaces(parsed.data) });
  } catch {
    return fail(
      'El buscador de direcciones no respondió. Inténtalo de nuevo o marca el punto en el mapa.',
    );
  }
}
