import 'server-only';

import {
  isCustomerPriceStatus,
  type CustomerPriceRow,
  type PresentationOption,
} from '@/lib/pricing/model';
import type { ProductRow } from '@/lib/products/model';
import { createClient } from '@/lib/supabase/server';

export type { CustomerPriceRow, PresentationOption } from '@/lib/pricing/model';

const ORDER: Record<CustomerPriceRow['status'], number> = {
  vigente: 0,
  programado: 1,
  vencido: 2,
  inactivo: 3,
};

/**
 * Precios especiales de todos los clientes con su estado (vista
 * `customer_prices_status`; RLS: `precios.ver`). Vigentes primero.
 */
export async function listCustomerPrices(): Promise<CustomerPriceRow[]> {
  const supabase = await createClient();
  const [prices, presentations] = await Promise.all([
    supabase
      .from('customer_prices_status')
      .select('id, customer_id, presentation_id, price, starts_at, ends_at, notes, status')
      .order('created_at', { ascending: false }),
    supabase.from('product_presentations').select('id, name, general_price, products ( name )'),
  ]);
  const firstError = prices.error ?? presentations.error;
  if (firstError) throw new Error(`customer_prices: ${firstError.message}`);

  const byId = new Map((presentations.data ?? []).map((p) => [p.id, p]));
  return (prices.data ?? [])
    .flatMap((r) => {
      const pres = r.presentation_id ? byId.get(r.presentation_id) : undefined;
      if (!r.id || !r.customer_id || !r.presentation_id || !pres) return [];
      return [
        {
          id: r.id,
          customerId: r.customer_id,
          presentationId: r.presentation_id,
          presentationName: pres.name,
          productName: pres.products.name,
          generalPrice: Number(pres.general_price),
          price: Number(r.price ?? 0),
          startsAt: r.starts_at,
          endsAt: r.ends_at,
          notes: r.notes,
          status: isCustomerPriceStatus(r.status) ? r.status : ('vigente' as const),
        },
      ];
    })
    .sort(
      (a, b) =>
        ORDER[a.status] - ORDER[b.status] ||
        `${a.productName} ${a.presentationName}`.localeCompare(
          `${b.productName} ${b.presentationName}`,
          'es',
        ),
    );
}

/** Presentaciones activas de productos activos, como opciones de selector. */
export function presentationOptions(products: ProductRow[]): PresentationOption[] {
  return products
    .filter((p) => p.isActive)
    .flatMap((p) =>
      p.presentations
        .filter((x) => x.isActive)
        .map((x) => ({
          id: x.id,
          label: `${p.name} · ${x.name}`,
          productId: p.id,
          productName: p.name,
          presentationName: x.name,
          baseUnit: p.baseUnit,
          factor: x.factor,
          generalPrice: x.generalPrice,
          wholesalePrice: x.wholesalePrice,
          wholesaleMinQty: x.wholesaleMinQty,
        })),
    );
}
