import 'server-only';

import type { PriceTier } from '@/lib/catalogs/catalogs';
import { createClient } from '@/lib/supabase/server';

export type CustomerRow = {
  id: string;
  folio: string;
  name: string;
  businessName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  rfc: string | null;
  customerTypeId: string;
  customerTypeName: string;
  priceTier: PriceTier;
  zoneId: string | null;
  zoneName: string | null;
  branch: string | null;
  creditLimit: number;
  creditDays: number;
  mapsUrl: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Clientes con tipo y zona (RLS: `clientes.ver`). */
export async function listCustomers(): Promise<CustomerRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .select(
      'id, folio, name, business_name, phone, email, address, rfc, customer_type_id, zone_id, branch, credit_limit, credit_days, maps_url, notes, is_active, created_at, updated_at, customer_types ( name, default_price_tier ), zones ( name )',
    )
    .order('name', { ascending: true });
  if (error) throw new Error(`customers: ${error.message}`);

  return (data ?? []).map((c) => ({
    id: c.id,
    folio: c.folio,
    name: c.name,
    businessName: c.business_name,
    phone: c.phone,
    email: c.email,
    address: c.address,
    rfc: c.rfc,
    customerTypeId: c.customer_type_id,
    customerTypeName: c.customer_types?.name ?? '—',
    priceTier: c.customer_types?.default_price_tier ?? 'general',
    zoneId: c.zone_id,
    zoneName: c.zones?.name ?? null,
    branch: c.branch,
    creditLimit: Number(c.credit_limit),
    creditDays: c.credit_days,
    mapsUrl: c.maps_url,
    notes: c.notes,
    isActive: c.is_active,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));
}
