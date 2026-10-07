'use server';

import { revalidatePath } from 'next/cache';

import { fail, INVALID_DATA_MESSAGE, ok, type ActionResult } from '@/lib/actionResult';
import { logActivity } from '@/lib/activity/log';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requirePermission } from '@/lib/auth/requirePermission';
import {
  importCustomersSchema,
  type ImportOutcome,
  type ImportRow,
} from '@/lib/customers/importModel';
import { phoneDigits, searchable } from '@/lib/customers/phone';
import { createClient } from '@/lib/supabase/server';

const PATH = '/clientes';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Llave de comparación, igual que en la vista previa. */
function dedupeKey(name: string, phone: string | null): string {
  const digits = phoneDigits(phone);
  if (digits.length >= 7) return `tel:${digits}`;
  return `nom:${searchable(name)}`;
}

/**
 * Da de alta los nombres de catálogo que falten y devuelve el mapa completo.
 * Crear catálogos pide `configuracion.catalogos` (RLS de `zones` y
 * `customer_types`), así que sin ese permiso la importación se detiene antes
 * de escribir nada.
 */
async function ensureCatalog(
  supabase: Supabase,
  table: 'zones' | 'customer_types',
  wanted: string[],
  canCreate: boolean,
): Promise<{ map: Map<string, string>; created: string[]; error?: string }> {
  const { data, error } = await supabase.from(table).select('id, name');
  if (error) return { map: new Map(), created: [], error: rpcErrorMessage(error) };

  const map = new Map((data ?? []).map((r) => [searchable(r.name), r.id]));
  const missing = [...new Map(wanted.map((n) => [searchable(n), n])).entries()].filter(
    ([key]) => !map.has(key),
  );
  if (missing.length === 0) return { map, created: [] };
  if (!canCreate) {
    const label = table === 'zones' ? 'zonas' : 'tipos de cliente';
    return {
      map,
      created: [],
      error: `El archivo trae ${label} que no están en el catálogo (${missing
        .map(([, name]) => name)
        .join(', ')}). Pide el permiso de catálogos o da de alta esos ${label} primero.`,
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from(table)
    .insert(missing.map(([, name]) => ({ name })))
    .select('id, name');
  if (insertError) return { map, created: [], error: rpcErrorMessage(insertError) };
  for (const row of inserted ?? []) map.set(searchable(row.name), row.id);
  return { map, created: (inserted ?? []).map((r) => r.name) };
}

/**
 * Alta masiva de clientes desde una hoja de cálculo (`clientes.crear`; los
 * catálogos nuevos piden además `configuracion.catalogos`).
 *
 * Se llama por grupos: cada grupo entra en un solo `insert`, que es una sola
 * transacción, así los folios salen consecutivos y un error no deja la mitad.
 * Un cliente que ya existe (por teléfono, o por el nombre del negocio) se omite —
 * nunca se pisa lo que ya está capturado— y se reporta en el resumen.
 */
export async function importCustomersAction(
  rows: ImportRow[],
): Promise<ActionResult<ImportOutcome>> {
  const auth = await requirePermission('clientes.crear');
  if (!auth.ok) return auth;

  const parsed = importCustomersSchema.safeParse(rows);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE);
  const input = parsed.data;

  const supabase = await createClient();

  // 1. Los que ya existen se quedan fuera (la vista previa ya los marcó; aquí
  //    se vuelve a revisar contra la base, que pudo cambiar mientras tanto).
  const { data: current, error: currentError } = await supabase
    .from('customers')
    .select('folio, name, phone');
  if (currentError) return fail(rpcErrorMessage(currentError));

  const seen = new Map<string, { folio: string; name: string }>();
  for (const c of current ?? []) {
    seen.set(dedupeKey(c.name, c.phone), { folio: c.folio, name: c.name });
  }

  const skipped: ImportOutcome['skipped'] = [];
  const pending: typeof input = [];
  for (const row of input) {
    const key = dedupeKey(row.name, row.phone);
    const found = seen.get(key);
    if (found) {
      skipped.push({ name: row.name, folio: found.folio });
      continue;
    }
    seen.set(key, { folio: '', name: row.name });
    pending.push(row);
  }
  if (pending.length === 0) {
    return ok({ created: 0, skipped, createdTypes: [], createdZones: [] });
  }

  // 2. Catálogos: los tipos y zonas que falten se dan de alta antes.
  const canCreateCatalogs = auth.data.profile.permissions.includes('configuracion.catalogos');
  const types = await ensureCatalog(
    supabase,
    'customer_types',
    pending.map((r) => r.customerType),
    canCreateCatalogs,
  );
  if (types.error) return fail(types.error);
  const zones = await ensureCatalog(
    supabase,
    'zones',
    pending.flatMap((r) => (r.zone ? [r.zone] : [])),
    canCreateCatalogs,
  );
  if (zones.error) return fail(zones.error);

  // 3. Alta en un solo statement: el trigger `assign_folio` numera en orden.
  const payload = pending.map((r) => {
    const typeId = types.map.get(searchable(r.customerType));
    return {
      folio: '',
      name: r.name,
      contact_name: r.contactName,
      phone: r.phone,
      email: r.email,
      address: r.address,
      rfc: r.rfc,
      customer_type_id: typeId as string,
      zone_id: r.zone ? (zones.map.get(searchable(r.zone)) ?? null) : null,
      branch: r.branch,
      credit_limit: r.creditLimit,
      credit_days: r.creditDays,
      maps_url: r.mapsUrl,
      notes: r.notes,
    };
  });
  if (payload.some((p) => !p.customer_type_id)) {
    return fail('No se pudo resolver el tipo de cliente de algún renglón. Vuelve a intentarlo.');
  }

  const { data: created, error } = await supabase.from('customers').insert(payload).select('id');
  if (error) return fail(rpcErrorMessage(error));

  await logActivity(supabase, 'clientes.importados', 'customer', null, {
    count: created?.length ?? 0,
    skipped: skipped.length,
    types: types.created,
    zones: zones.created,
  });
  revalidatePath(PATH);
  revalidatePath('/ubicaciones');

  return ok({
    created: created?.length ?? 0,
    skipped,
    createdTypes: types.created,
    createdZones: zones.created,
  });
}
