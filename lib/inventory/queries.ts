import 'server-only';

import {
  MOVEMENTS_LIMIT,
  type MovementFilters,
  type MovementRow,
  type StockRow,
  type WarehouseRow,
} from '@/lib/inventory/model';
import { PRODUCT_BUCKET } from '@/lib/products/model';
import { signedImageUrls } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

export type { MovementRow, StockRow, WarehouseRow } from '@/lib/inventory/model';

/** Almacenes: bodegas primero, luego vehículos por nombre (RLS: usuario activo). */
export async function listWarehouses(): Promise<WarehouseRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('warehouses')
    .select('id, name, kind, is_active')
    .order('name', { ascending: true });
  if (error) throw new Error(`warehouses: ${error.message}`);

  return (data ?? [])
    .map((w) => ({ id: w.id, name: w.name, kind: w.kind, isActive: w.is_active }))
    .sort(
      (a, b) =>
        Number(b.kind === 'bodega') - Number(a.kind === 'bodega') ||
        a.name.localeCompare(b.name, 'es'),
    );
}

/**
 * Existencias por producto (RLS: `inventario.ver`): total y alerta desde
 * `stock_totals`, desglose por almacén desde `stock_balances`. Los productos
 * inactivos solo aparecen si todavía tienen existencia.
 */
export async function listStock(): Promise<StockRow[]> {
  const supabase = await createClient();
  const [products, totals, balances] = await Promise.all([
    supabase
      .from('products')
      .select('id, folio, name, base_unit, min_stock, is_active, image_path')
      .order('name', { ascending: true }),
    supabase.from('stock_totals').select('product_id, qty, is_low'),
    supabase.from('stock_balances').select('warehouse_id, product_id, qty'),
  ]);
  const firstError = products.error ?? totals.error ?? balances.error;
  if (firstError) throw new Error(`stock: ${firstError.message}`);

  const totalByProduct = new Map<string, { qty: number; isLow: boolean }>();
  for (const t of totals.data ?? []) {
    if (t.product_id) {
      totalByProduct.set(t.product_id, { qty: Number(t.qty ?? 0), isLow: Boolean(t.is_low) });
    }
  }
  // Fotos del catálogo (bucket privado): una sola tanda de URLs firmadas.
  const imageUrls = await signedImageUrls(
    PRODUCT_BUCKET,
    (products.data ?? []).map((p) => p.image_path),
  );
  const byProduct = new Map<string, Record<string, number>>();
  for (const b of balances.data ?? []) {
    if (!b.product_id || !b.warehouse_id) continue;
    const qty = Number(b.qty ?? 0);
    if (qty === 0) continue;
    const row = byProduct.get(b.product_id) ?? {};
    row[b.warehouse_id] = qty;
    byProduct.set(b.product_id, row);
  }

  return (products.data ?? [])
    .map((p) => {
      const total = totalByProduct.get(p.id);
      return {
        productId: p.id,
        folio: p.folio,
        name: p.name,
        baseUnit: p.base_unit,
        minStock: Number(p.min_stock),
        isActive: p.is_active,
        total: total?.qty ?? 0,
        isLow: total?.isLow ?? false,
        imageUrl: p.image_path ? (imageUrls.get(p.image_path) ?? null) : null,
        byWarehouse: byProduct.get(p.id) ?? {},
      };
    })
    .filter((row) => row.isActive || row.total !== 0);
}

// El negocio opera en America/Mexico_City (UTC−6, sin horario de verano).
const BUSINESS_UTC_OFFSET = '-06:00';

/**
 * Movimientos del periodo, más recientes primero (RLS: `inventario.ver`),
 * con tope `MOVEMENTS_LIMIT`. Completa el almacén contrario de los traslados
 * y el egreso de las mermas (este último solo si el rol ve egresos).
 */
export async function listMovements(filters: MovementFilters): Promise<MovementRow[]> {
  const supabase = await createClient();
  const until = toIsoDate(addDays(parseIsoDate(filters.to), 1));

  let query = supabase
    .from('inventory_movements')
    .select(
      'id, kind, qty_base, reason, notes, ref_type, ref_id, created_at, warehouses ( id, name ), products ( id, name, base_unit ), profiles ( id, full_name )',
    )
    .gte('created_at', `${filters.from}T00:00:00${BUSINESS_UTC_OFFSET}`)
    .lt('created_at', `${until}T00:00:00${BUSINESS_UTC_OFFSET}`)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .limit(MOVEMENTS_LIMIT);

  if (filters.kind) query = query.eq('kind', filters.kind);
  if (filters.warehouseId) query = query.eq('warehouse_id', filters.warehouseId);
  if (filters.productId) query = query.eq('product_id', filters.productId);

  const { data, error } = await query;
  if (error) throw new Error(`inventory_movements: ${error.message}`);
  const rows = data ?? [];

  const transferRefs = [
    ...new Set(rows.filter((r) => r.ref_type === 'transfer' && r.ref_id).map((r) => r.ref_id!)),
  ];
  const shrinkageIds = rows.filter((r) => r.kind === 'merma').map((r) => r.id);

  const [legs, expenses] = await Promise.all([
    transferRefs.length > 0
      ? supabase
          .from('inventory_movements')
          .select('id, ref_id, warehouses ( name )')
          .eq('ref_type', 'transfer')
          .in('ref_id', transferRefs)
      : Promise.resolve({ data: [], error: null }),
    shrinkageIds.length > 0
      ? supabase
          .from('expenses')
          .select('ref_id, amount')
          .eq('ref_type', 'inventory_movement')
          .in('ref_id', shrinkageIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const legsByRef = new Map<string, { id: string; name: string }[]>();
  for (const leg of legs.data ?? []) {
    if (!leg.ref_id || !leg.warehouses) continue;
    const list = legsByRef.get(leg.ref_id) ?? [];
    list.push({ id: leg.id, name: leg.warehouses.name });
    legsByRef.set(leg.ref_id, list);
  }
  const expenseByMovement = new Map<string, number>();
  for (const e of expenses.data ?? []) {
    if (e.ref_id) expenseByMovement.set(e.ref_id, Number(e.amount));
  }

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    qtyBase: Number(r.qty_base),
    reason: r.reason,
    notes: r.notes,
    createdAt: r.created_at,
    warehouse: { id: r.warehouses.id, name: r.warehouses.name },
    product: { id: r.products.id, name: r.products.name, baseUnit: r.products.base_unit },
    user: r.profiles ? { id: r.profiles.id, fullName: r.profiles.full_name } : null,
    counterpartWarehouse:
      r.ref_type === 'transfer' && r.ref_id
        ? (legsByRef.get(r.ref_id)?.find((leg) => leg.id !== r.id)?.name ?? null)
        : null,
    expenseAmount: expenseByMovement.get(r.id) ?? null,
  }));
}
