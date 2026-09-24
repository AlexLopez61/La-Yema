'use server';

import { revalidatePath } from 'next/cache';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { logActivity } from '@/lib/activity/log';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requirePermission } from '@/lib/auth/requirePermission';
import { CATALOG_META, type CatalogKind, type PriceTier } from '@/lib/catalogs/catalogs';
import { catalogItemSchema, type CatalogItemInput } from '@/lib/catalogs/schemas';
import type { WarehouseKind } from '@/lib/inventory/model';
import { createClient } from '@/lib/supabase/server';

const CATALOGS_PATH = '/configuracion/catalogos';

type Supabase = Awaited<ReturnType<typeof createClient>>;
type PgError = { message: string; code?: string } | null;

/** Insert por catálogo. Cada tabla tiene su propio tipo, por eso el switch. */
async function insertItem(
  supabase: Supabase,
  kind: CatalogKind,
  name: string,
  tier: PriceTier,
  warehouseKind: WarehouseKind,
): Promise<{ id: string | null; error: PgError }> {
  switch (kind) {
    case 'warehouses': {
      const { data, error } = await supabase
        .from('warehouses')
        .insert({ name, kind: warehouseKind })
        .select('id')
        .single();
      return { id: data?.id ?? null, error };
    }
    case 'zones': {
      const { data, error } = await supabase.from('zones').insert({ name }).select('id').single();
      return { id: data?.id ?? null, error };
    }
    case 'customer_types': {
      const { data, error } = await supabase
        .from('customer_types')
        .insert({ name, default_price_tier: tier })
        .select('id')
        .single();
      return { id: data?.id ?? null, error };
    }
    case 'expense_categories': {
      const { data, error } = await supabase
        .from('expense_categories')
        .insert({ name })
        .select('id')
        .single();
      return { id: data?.id ?? null, error };
    }
    case 'income_categories': {
      const { data, error } = await supabase
        .from('income_categories')
        .insert({ name })
        .select('id')
        .single();
      return { id: data?.id ?? null, error };
    }
  }
}

async function updateItem(
  supabase: Supabase,
  kind: CatalogKind,
  id: string,
  patch: {
    name?: string;
    is_active?: boolean;
    default_price_tier?: PriceTier;
    warehouse_kind?: WarehouseKind;
  },
): Promise<{ found: boolean; error: PgError }> {
  const base = { name: patch.name, is_active: patch.is_active };
  let res: { data: { id: string }[] | null; error: PgError };
  switch (kind) {
    case 'warehouses':
      res = await supabase
        .from('warehouses')
        .update({ ...base, kind: patch.warehouse_kind })
        .eq('id', id)
        .select('id');
      break;
    case 'zones':
      res = await supabase.from('zones').update(base).eq('id', id).select('id');
      break;
    case 'customer_types':
      res = await supabase
        .from('customer_types')
        .update({ ...base, default_price_tier: patch.default_price_tier })
        .eq('id', id)
        .select('id');
      break;
    case 'expense_categories':
      res = await supabase.from('expense_categories').update(base).eq('id', id).select('id');
      break;
    case 'income_categories':
      res = await supabase.from('income_categories').update(base).eq('id', id).select('id');
      break;
  }
  return { found: (res.data?.length ?? 0) > 0, error: res.error };
}

/** Alta o edición de un elemento de catálogo (RLS: `configuracion.catalogos`). */
export async function saveCatalogItemAction(
  input: CatalogItemInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('configuracion.catalogos');
  if (!auth.ok) return auth;

  const parsed = catalogItemSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { kind, id, name, defaultPriceTier, warehouseKind } = parsed.data;
  const meta = CATALOG_META[kind];
  const tier: PriceTier = defaultPriceTier ?? 'general';
  const whKind: WarehouseKind = warehouseKind ?? 'vehiculo';

  const supabase = await createClient();

  if (id) {
    const { found, error } = await updateItem(supabase, kind, id, {
      name,
      ...(meta.hasPriceTier ? { default_price_tier: tier } : {}),
      ...(meta.hasWarehouseKind ? { warehouse_kind: whKind } : {}),
    });
    if (error) {
      const message = rpcErrorMessage(error);
      return error.code === '23505' ? fail(message, { name: message }) : fail(message);
    }
    if (!found) return fail('El registro no existe o no tienes permiso para editarlo.');

    await logActivity(supabase, 'catalogo.editado', kind, id, { name });
    revalidatePath(CATALOGS_PATH);
    if (kind === 'zones') {
      revalidatePath('/ubicaciones');
      revalidatePath('/clientes');
    }
    return ok({ id });
  }

  const { id: newId, error } = await insertItem(supabase, kind, name, tier, whKind);
  if (error || !newId) {
    const message = rpcErrorMessage(error);
    return error?.code === '23505' ? fail(message, { name: message }) : fail(message);
  }

  await logActivity(supabase, 'catalogo.creado', kind, newId, { name });
  revalidatePath(CATALOGS_PATH);
  if (kind === 'zones') {
    revalidatePath('/ubicaciones');
    revalidatePath('/clientes');
  }
  return ok({ id: newId });
}

/** Desactiva o reactiva un elemento (las filas de sistema no se desactivan: trigger). */
export async function setCatalogItemActiveAction(
  kind: CatalogKind,
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('configuracion.catalogos');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { found, error } = await updateItem(supabase, kind, id, { is_active: active });
  if (error) return fail(rpcErrorMessage(error));
  if (!found) return fail('El registro no existe o no tienes permiso para editarlo.');

  await logActivity(supabase, active ? 'catalogo.reactivado' : 'catalogo.desactivado', kind, id);
  revalidatePath(CATALOGS_PATH);
  if (kind === 'zones') {
    revalidatePath('/ubicaciones');
    revalidatePath('/clientes');
  }
  return ok(undefined);
}
