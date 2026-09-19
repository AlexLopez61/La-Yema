import 'server-only';

import {
  PURCHASES_LIMIT,
  type PurchaseRow,
  type SupplierLastPrice,
  type SupplierPurchaseData,
} from '@/lib/purchases/model';
import { createClient } from '@/lib/supabase/server';

export type { PurchaseRow, SupplierLastPrice, SupplierPurchaseData } from '@/lib/purchases/model';

const PURCHASE_SELECT =
  'id, folio, date, payment_method, total, notes, created_at, suppliers ( id, name ), warehouses ( id, name ), profiles ( id, full_name ), purchase_lines ( id, qty, factor, unit_price, subtotal, sort_order, products ( id, name, base_unit ), product_presentations ( id, name ) )' as const;

/** Compras del periodo con sus líneas, más recientes primero (RLS: `compras.ver`). */
export async function listPurchases(filters: {
  from: string;
  to: string;
  supplierId?: string;
}): Promise<PurchaseRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from('purchases')
    .select(PURCHASE_SELECT)
    .gte('date', filters.from)
    .lte('date', filters.to)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(PURCHASES_LIMIT);
  if (filters.supplierId) query = query.eq('supplier_id', filters.supplierId);

  const { data, error } = await query;
  if (error) throw new Error(`purchases: ${error.message}`);
  return (data ?? []).map(toPurchaseRow);
}

/** Una compra por id (para abrir `?ver=` aunque caiga fuera del periodo filtrado). */
export async function getPurchase(id: string): Promise<PurchaseRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('purchases')
    .select(PURCHASE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`purchases: ${error.message}`);
  return data ? toPurchaseRow(data) : null;
}

type PurchaseRecord = NonNullable<Awaited<ReturnType<typeof fetchPurchaseShape>>['data']>[number];

// Solo existe para derivar el tipo de fila del select compartido.
function fetchPurchaseShape(supabase: Awaited<ReturnType<typeof createClient>>) {
  return supabase.from('purchases').select(PURCHASE_SELECT);
}

function toPurchaseRow(p: PurchaseRecord): PurchaseRow {
  return {
    id: p.id,
    folio: p.folio,
    date: p.date,
    supplier: { id: p.suppliers.id, name: p.suppliers.name },
    warehouse: { id: p.warehouses.id, name: p.warehouses.name },
    paymentMethod: p.payment_method,
    total: Number(p.total),
    notes: p.notes,
    createdAt: p.created_at,
    user: p.profiles ? { id: p.profiles.id, fullName: p.profiles.full_name } : null,
    lines: [...(p.purchase_lines ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({
        id: l.id,
        product: { id: l.products.id, name: l.products.name, baseUnit: l.products.base_unit },
        presentation: { id: l.product_presentations.id, name: l.product_presentations.name },
        qty: Number(l.qty),
        factor: Number(l.factor),
        unitPrice: Number(l.unit_price),
        subtotal: Number(l.subtotal ?? 0),
      })),
  };
}

/** Último precio por proveedor y presentación (vista `supplier_last_prices`). */
export async function listLastPrices(): Promise<SupplierLastPrice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('supplier_last_prices')
    .select('supplier_id, presentation_id, price, date');
  if (error) throw new Error(`supplier_last_prices: ${error.message}`);

  return (data ?? []).flatMap((r) =>
    r.supplier_id && r.presentation_id && r.date
      ? [
          {
            supplierId: r.supplier_id,
            presentationId: r.presentation_id,
            price: Number(r.price ?? 0),
            date: r.date,
          },
        ]
      : [],
  );
}

const SUPPLIER_PURCHASES_LIMIT = 300;
const SUPPLIER_PRICES_LIMIT = 1000;

/**
 * Compras e historial de precios para las fichas de proveedor (tabs Compras y
 * Precios). Sin `compras.ver` la RLS devuelve vacío.
 */
export async function listSupplierPurchaseData(): Promise<SupplierPurchaseData> {
  const supabase = await createClient();
  const [purchases, prices] = await Promise.all([
    supabase
      .from('purchases')
      .select('id, supplier_id, folio, date, total, purchase_lines ( id )')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(SUPPLIER_PURCHASES_LIMIT),
    supabase
      .from('supplier_price_history')
      .select(
        'id, supplier_id, presentation_id, price, date, purchases ( folio ), product_presentations ( name, products ( name ) )',
      )
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(SUPPLIER_PRICES_LIMIT),
  ]);
  const firstError = purchases.error ?? prices.error;
  if (firstError) throw new Error(`supplier purchases: ${firstError.message}`);

  return {
    purchases: (purchases.data ?? []).map((p) => ({
      id: p.id,
      supplierId: p.supplier_id,
      folio: p.folio,
      date: p.date,
      total: Number(p.total),
      lineCount: p.purchase_lines?.length ?? 0,
    })),
    prices: (prices.data ?? []).map((h) => ({
      id: h.id,
      supplierId: h.supplier_id,
      presentationId: h.presentation_id,
      presentationName: h.product_presentations.name,
      productName: h.product_presentations.products.name,
      price: Number(h.price),
      date: h.date,
      folio: h.purchases?.folio ?? null,
    })),
  };
}
