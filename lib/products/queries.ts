import 'server-only';

import type { PresentationRow, ProductRow } from '@/lib/products/model';
import { createClient } from '@/lib/supabase/server';

export type { PresentationRow, ProductRow } from '@/lib/products/model';
export { defaultPresentation } from '@/lib/products/model';

/** Productos con sus presentaciones (RLS: `productos.ver`). */
export async function listProducts(): Promise<ProductRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select(
      'id, folio, name, base_unit, min_stock, notes, is_active, created_at, updated_at, product_presentations ( id, name, factor, purchase_price, general_price, wholesale_price, wholesale_min_qty, is_default, is_active )',
    )
    .order('name', { ascending: true });
  if (error) throw new Error(`products: ${error.message}`);

  return (data ?? []).map((p) => ({
    id: p.id,
    folio: p.folio,
    name: p.name,
    baseUnit: p.base_unit,
    minStock: Number(p.min_stock),
    notes: p.notes,
    isActive: p.is_active,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    presentations: (p.product_presentations ?? [])
      .map((x) => ({
        id: x.id,
        name: x.name,
        factor: Number(x.factor),
        purchasePrice: Number(x.purchase_price),
        generalPrice: Number(x.general_price),
        wholesalePrice: Number(x.wholesale_price),
        wholesaleMinQty: x.wholesale_min_qty === null ? null : Number(x.wholesale_min_qty),
        isDefault: x.is_default,
        isActive: x.is_active,
      }))
      .sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          Number(b.isActive) - Number(a.isActive) ||
          a.name.localeCompare(b.name, 'es'),
      ),
  }));
}

export type ProductOption = { id: string; folio: string; name: string; isActive: boolean };

/** Lista corta para selectores (proveedores, compras). */
export async function listProductOptions(): Promise<ProductOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select('id, folio, name, is_active')
    .order('name', { ascending: true });
  if (error) throw new Error(`products: ${error.message}`);
  return (data ?? []).map((p) => ({
    id: p.id,
    folio: p.folio,
    name: p.name,
    isActive: p.is_active,
  }));
}
