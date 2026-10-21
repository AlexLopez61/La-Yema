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
import {
  adjustPricesSchema,
  customerPricesSchema,
  type AdjustPricesInput,
  type CustomerPricesInput,
} from '@/lib/pricing/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const CUSTOMERS_PATH = '/clientes';

/**
 * Precios de un cliente (RPC `save_customer_prices`): los de su ficha o los
 * que se marcaron «Guardar para este cliente» en la nota. Solo manda los que
 * cambian; `price` null lo regresa al precio de lista.
 */
export async function saveCustomerPricesAction(
  input: CustomerPricesInput,
): Promise<ActionResult<{ changed: number }>> {
  const auth = await requirePermission('precios.editar');
  if (!auth.ok) return auth;

  const parsed = customerPricesSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;
  if (v.prices.length === 0) return ok({ changed: 0 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_customer_prices', {
    p_customer_id: v.customerId,
    p_prices: v.prices.map((p) => ({ presentation_id: p.presentationId, price: p.price })) as Json,
  });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(CUSTOMERS_PATH);
  return ok({ changed: Number(data ?? 0) });
}

/**
 * «Ajustar precios» (RPC `adjust_prices`): costo por unidad del producto (que
 * recalcula el de todas sus presentaciones), lista de las presentaciones y el
 * precio nuevo de cada cliente elegido, en una transacción. Cambiar costo o
 * lista pide además `productos.editar` (lo valida la RPC).
 */
export async function adjustPricesAction(
  input: AdjustPricesInput,
): Promise<ActionResult<{ costs: number; listPrices: number; customerPrices: number }>> {
  const auth = await requirePermission('precios.editar');
  if (!auth.ok) return auth;

  const parsed = adjustPricesSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('adjust_prices', {
    payload: {
      product_id: v.productId,
      mode: v.mode,
      unit_cost: v.unitCost,
      presentations: v.presentations.map((p) => ({
        presentation_id: p.presentationId,
        list_price: p.listPrice,
      })),
      prices: v.prices.map((p) => ({
        customer_id: p.customerId,
        presentation_id: p.presentationId,
        price: p.price,
      })),
    } as Json,
  });
  if (error) return fail(rpcErrorMessage(error));

  const result =
    data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : ({} as Record<string, Json | undefined>);
  revalidatePath(CUSTOMERS_PATH);
  revalidatePath('/inventario');
  revalidatePath('/precios/ajustar');
  return ok({
    costs: Number(result.costs ?? 0),
    listPrices: Number(result.list_prices ?? 0),
    customerPrices: Number(result.customer_prices ?? 0),
  });
}

export type ResolvedPrice = { presentationId: string; price: number; source: PriceSource };

/**
 * Precio automático de cada línea para un cliente (RPC `resolve_prices`, que
 * aplica `resolve_price`: la única fuente del precio). Lo usa la nota para el
 * total en vivo; al guardar, el servidor vuelve a resolver.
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
