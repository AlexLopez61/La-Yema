import 'server-only';

import { createClient } from '@/lib/supabase/server';

export type SupplierProductRow = { id: string; folio: string; name: string; isActive: boolean };

export type SupplierRow = {
  id: string;
  folio: string;
  name: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  products: SupplierProductRow[];
};

/** Proveedores con los productos que surten (RLS: `proveedores.ver`, productos por `productos.ver`). */
export async function listSuppliers(): Promise<SupplierRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('suppliers')
    .select(
      'id, folio, name, company, phone, email, address, notes, is_active, created_at, updated_at, supplier_products ( product_id, products ( id, folio, name, is_active ) )',
    )
    .order('name', { ascending: true });
  if (error) throw new Error(`suppliers: ${error.message}`);

  return (data ?? []).map((s) => ({
    id: s.id,
    folio: s.folio,
    name: s.name,
    company: s.company,
    phone: s.phone,
    email: s.email,
    address: s.address,
    notes: s.notes,
    isActive: s.is_active,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
    products: (s.supplier_products ?? [])
      .flatMap((sp) =>
        sp.products
          ? [
              {
                id: sp.products.id,
                folio: sp.products.folio,
                name: sp.products.name,
                isActive: sp.products.is_active,
              },
            ]
          : [],
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
  }));
}
