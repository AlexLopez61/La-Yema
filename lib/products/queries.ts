import 'server-only';

import { PRODUCT_BUCKET, type PresentationRow, type ProductRow } from '@/lib/products/model';
import { signedImageUrls } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';

export type { PresentationRow, ProductRow } from '@/lib/products/model';
export { defaultPresentation, presentationImage } from '@/lib/products/model';

/**
 * Productos con sus presentaciones (RLS: `productos.ver`). Las eliminadas
 * (0024) no forman parte del catálogo: solo las nombran los documentos que ya
 * las llevaban.
 */
export async function listProducts(): Promise<ProductRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select(
      'id, folio, name, base_unit, min_stock, unit_cost, notes, is_active, created_at, updated_at, image_path, product_presentations ( id, name, factor, purchase_price, general_price, markup_pct, is_default, is_active, image_path )',
    )
    .is('product_presentations.deleted_at', null)
    .order('name', { ascending: true });
  if (error) throw new Error(`products: ${error.message}`);

  // Las fotos viven en un bucket privado: una sola tanda de URLs firmadas.
  const urls = await signedImageUrls(PRODUCT_BUCKET, [
    ...(data ?? []).map((p) => p.image_path),
    ...(data ?? []).flatMap((p) => (p.product_presentations ?? []).map((x) => x.image_path)),
  ]);
  const url = (path: string | null) => (path ? (urls.get(path) ?? null) : null);

  return (data ?? []).map((p) => ({
    id: p.id,
    folio: p.folio,
    name: p.name,
    baseUnit: p.base_unit,
    minStock: Number(p.min_stock),
    unitCost: Number(p.unit_cost),
    notes: p.notes,
    isActive: p.is_active,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    imageUrl: url(p.image_path),
    presentations: (p.product_presentations ?? [])
      .map((x) => ({
        id: x.id,
        name: x.name,
        factor: Number(x.factor),
        purchasePrice: Number(x.purchase_price),
        generalPrice: Number(x.general_price),
        markupPct: x.markup_pct === null ? null : Number(x.markup_pct),
        isDefault: x.is_default,
        isActive: x.is_active,
        imageUrl: url(x.image_path),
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
