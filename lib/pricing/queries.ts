import 'server-only';

import type {
  CostChangeSource,
  CustomerPrice,
  PendingCostChange,
  PresentationOption,
} from '@/lib/pricing/model';
import { PRODUCT_BUCKET, type ProductRow } from '@/lib/products/model';
import { signedImageUrls } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';

export type { CustomerPrice, PendingCostChange, PresentationOption } from '@/lib/pricing/model';

/** Precios propios de todos los clientes (RLS: `precios.ver`). */
export async function listCustomerPrices(): Promise<CustomerPrice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customer_prices')
    .select('customer_id, presentation_id, price');
  if (error) throw new Error(`customer_prices: ${error.message}`);
  return (data ?? []).map((r) => ({
    customerId: r.customer_id,
    presentationId: r.presentation_id,
    price: Number(r.price),
  }));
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
          purchasePrice: x.purchasePrice,
          imageUrl: x.imageUrl,
          productImageUrl: p.imageUrl,
        })),
    );
}

/**
 * Lo que un documento que se edita ya lleva y el catálogo ya no ofrece
 * (presentación eliminada o desactivada, o de un producto desactivado), como
 * opciones `retired`: la nota y la venta conservan esos renglones pero no los
 * dejan agregar de nuevo.
 */
export async function retiredPresentationOptions(
  presentationIds: string[],
  catalog: PresentationOption[],
): Promise<PresentationOption[]> {
  const known = new Set(catalog.map((p) => p.id));
  const missing = [...new Set(presentationIds)].filter((id) => !known.has(id));
  if (missing.length === 0) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('product_presentations')
    .select(
      'id, name, factor, purchase_price, general_price, image_path, products ( id, name, base_unit, image_path )',
    )
    .in('id', missing);
  if (error) throw new Error(`product_presentations: ${error.message}`);

  const urls = await signedImageUrls(
    PRODUCT_BUCKET,
    (data ?? []).flatMap((x) => [x.image_path, x.products.image_path]),
  );
  const url = (path: string | null) => (path ? (urls.get(path) ?? null) : null);
  return (data ?? []).map((x) => ({
    id: x.id,
    label: `${x.products.name} · ${x.name}`,
    productId: x.products.id,
    productName: x.products.name,
    presentationName: x.name,
    baseUnit: x.products.base_unit,
    factor: Number(x.factor),
    generalPrice: Number(x.general_price),
    purchasePrice: Number(x.purchase_price),
    imageUrl: url(x.image_path),
    productImageUrl: url(x.products.image_path),
    retired: true,
  }));
}

/**
 * Cambios de costo que todavía no se trasladan a los precios, uno por
 * presentación: del costo anterior al primer cambio pendiente al costo de hoy.
 * Si el costo volvió a donde estaba, no queda nada que trasladar.
 * `productId` limita a un producto.
 */
export async function listPendingCostChanges(productId?: string): Promise<PendingCostChange[]> {
  const supabase = await createClient();
  let query = supabase
    .from('presentation_cost_changes')
    .select(
      'presentation_id, old_cost, source, created_at, product_presentations!inner ( name, purchase_price, product_id, is_active, products!inner ( name, is_active ) )',
    )
    .eq('pending', true)
    .order('created_at', { ascending: true });
  if (productId) query = query.eq('product_presentations.product_id', productId);
  const { data, error } = await query;
  if (error) throw new Error(`presentation_cost_changes: ${error.message}`);

  const byPresentation = new Map<string, PendingCostChange>();
  for (const r of data ?? []) {
    const pres = r.product_presentations;
    if (!pres.is_active || !pres.products.is_active) continue;
    const current = byPresentation.get(r.presentation_id);
    if (current) {
      current.source = r.source as CostChangeSource;
      continue;
    }
    byPresentation.set(r.presentation_id, {
      presentationId: r.presentation_id,
      productId: pres.product_id,
      productName: pres.products.name,
      presentationName: pres.name,
      fromCost: Number(r.old_cost),
      toCost: Number(pres.purchase_price),
      since: r.created_at,
      source: r.source as CostChangeSource,
    });
  }
  return [...byPresentation.values()].filter((c) => c.fromCost !== c.toCost);
}

export type AdjustmentCustomerPrice = {
  customerId: string;
  customerName: string;
  customerFolio: string;
  customerTypeId: string;
  customerTypeName: string;
  customerActive: boolean;
  presentationId: string;
  price: number;
};

/**
 * Lo que necesita «Ajustar precios» de un producto: los precios propios de
 * sus presentaciones con el cliente y su tipo, y cuántos clientes activos
 * pagan lista en cada presentación (RLS: `precios.ver` y `clientes.ver`).
 */
export async function loadAdjustmentPrices(presentationIds: string[]): Promise<{
  prices: AdjustmentCustomerPrice[];
  activeCustomers: number;
}> {
  if (presentationIds.length === 0) return { prices: [], activeCustomers: 0 };
  const supabase = await createClient();
  const [prices, customers] = await Promise.all([
    supabase
      .from('customer_prices')
      .select(
        'customer_id, presentation_id, price, customers!inner ( name, folio, is_active, customer_type_id, customer_types ( name ) )',
      )
      .in('presentation_id', presentationIds),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('is_active', true),
  ]);
  const firstError = prices.error ?? customers.error;
  if (firstError) throw new Error(`adjustment: ${firstError.message}`);

  return {
    activeCustomers: customers.count ?? 0,
    prices: (prices.data ?? [])
      .map((r) => ({
        customerId: r.customer_id,
        customerName: r.customers.name,
        customerFolio: r.customers.folio,
        customerTypeId: r.customers.customer_type_id,
        customerTypeName: r.customers.customer_types?.name ?? '—',
        customerActive: r.customers.is_active,
        presentationId: r.presentation_id,
        price: Number(r.price),
      }))
      .sort((a, b) => a.customerName.localeCompare(b.customerName, 'es')),
  };
}

/** Tipos de cliente activos, para filtrar el ajuste. */
export async function listCustomerTypeOptions(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customer_types')
    .select('id, name')
    .eq('is_active', true)
    .order('name');
  if (error) throw new Error(`customer_types: ${error.message}`);
  return data ?? [];
}
