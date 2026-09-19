import 'server-only';

import { type CatalogItem, type Catalogs } from '@/lib/catalogs/catalogs';
import { createClient } from '@/lib/supabase/server';

/** Los catálogos de Configuración, activos primero y por nombre. */
export async function listCatalogs(): Promise<Catalogs> {
  const supabase = await createClient();
  const [warehouses, zones, customerTypes, expenseCategories, incomeCategories] = await Promise.all(
    [
      supabase.from('warehouses').select('id, name, kind, is_active').order('name'),
      supabase.from('zones').select('id, name, is_active').order('name'),
      supabase
        .from('customer_types')
        .select('id, name, is_active, default_price_tier')
        .order('name'),
      supabase
        .from('expense_categories')
        .select('id, name, is_active, is_system, code')
        .order('name'),
      supabase
        .from('income_categories')
        .select('id, name, is_active, is_system, code')
        .order('name'),
    ],
  );

  const firstError =
    warehouses.error ??
    zones.error ??
    customerTypes.error ??
    expenseCategories.error ??
    incomeCategories.error;
  if (firstError) throw new Error(`catalogs: ${firstError.message}`);

  const sortActiveFirst = (items: CatalogItem[]) =>
    [...items].sort(
      (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, 'es'),
    );

  return {
    warehouses: sortActiveFirst(
      (warehouses.data ?? []).map((w) => ({
        id: w.id,
        name: w.name,
        isActive: w.is_active,
        isSystem: false,
        code: null,
        defaultPriceTier: null,
        warehouseKind: w.kind,
      })),
    ),
    zones: sortActiveFirst(
      (zones.data ?? []).map((z) => ({
        id: z.id,
        name: z.name,
        isActive: z.is_active,
        isSystem: false,
        code: null,
        defaultPriceTier: null,
        warehouseKind: null,
      })),
    ),
    customer_types: sortActiveFirst(
      (customerTypes.data ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        isActive: t.is_active,
        isSystem: false,
        code: null,
        defaultPriceTier: t.default_price_tier,
        warehouseKind: null,
      })),
    ),
    expense_categories: sortActiveFirst(
      (expenseCategories.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        isActive: c.is_active,
        isSystem: c.is_system,
        code: c.code,
        defaultPriceTier: null,
        warehouseKind: null,
      })),
    ),
    income_categories: sortActiveFirst(
      (incomeCategories.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        isActive: c.is_active,
        isSystem: c.is_system,
        code: c.code,
        defaultPriceTier: null,
        warehouseKind: null,
      })),
    ),
  };
}
