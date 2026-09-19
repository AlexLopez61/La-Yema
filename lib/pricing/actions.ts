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
import { requireAnyPermission, requirePermission } from '@/lib/auth/requirePermission';
import type { PriceSource } from '@/lib/finance/pricing';
import { customerPriceSchema, type CustomerPriceInput } from '@/lib/pricing/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const CUSTOMERS_PATH = '/clientes';

/** Alta o edición de un precio especial (RPC `save_customer_price`). */
export async function saveCustomerPriceAction(
  input: CustomerPriceInput,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('precios.editar');
  if (!auth.ok) return auth;

  const parsed = customerPriceSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_customer_price', {
    p_customer_id: v.customerId,
    p_presentation_id: v.presentationId,
    p_price: v.price,
    p_starts_at: v.startsAt ?? undefined,
    p_ends_at: v.endsAt ?? undefined,
    p_notes: v.notes,
    p_id: v.id ?? undefined,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    if (error.message === 'invalid_price') return fail(message, { price: message });
    if (error.message === 'invalid_range') return fail(message, { endsAt: message });
    return fail(message);
  }

  revalidatePath(CUSTOMERS_PATH);
  return ok({ id: data });
}

/** Desactiva o reactiva un precio especial (RPC `set_customer_price_active`). */
export async function setCustomerPriceActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('precios.editar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_customer_price_active', {
    p_id: id,
    p_active: active,
  });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(CUSTOMERS_PATH);
  return ok(undefined);
}

export type ResolvedPrice = { presentationId: string; price: number; source: PriceSource };

/**
 * Precio automático de cada línea para un cliente (RPC `resolve_prices`, que
 * aplica `resolve_price`: la única fuente del precio). Lo usa el formulario de
 * cotización para el total en vivo; al guardar, el servidor vuelve a resolver.
 */
export async function resolvePricesAction(
  customerId: string | null,
  lines: { presentationId: string; qty: number }[],
): Promise<ActionResult<ResolvedPrice[]>> {
  const auth = await requireAnyPermission([
    'cotizaciones.crear',
    'cotizaciones.editar',
    'ventas.crear',
    'ventas.modificar',
  ]);
  if (!auth.ok) return auth;
  if (lines.length === 0) return ok([]);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('resolve_prices', {
    // null = público en general; los tipos generados no modelan argumentos anulables.
    p_customer_id: customerId as string,
    p_lines: lines.map((l) => ({ presentation_id: l.presentationId, qty: l.qty })) as Json,
  });
  if (error) return fail(rpcErrorMessage(error));

  const rows = Array.isArray(data) ? data : [];
  return ok(
    rows.flatMap((r) =>
      r && typeof r === 'object' && !Array.isArray(r)
        ? [
            {
              presentationId: String(r.presentation_id),
              price: Number(r.price ?? 0),
              source: String(r.source) as PriceSource,
            },
          ]
        : [],
    ),
  );
}
