import 'server-only';

import { CUSTOMER_BUCKET } from '@/lib/customers/model';
import { signedImageUrls } from '@/lib/storage/images';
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
  /** URL firmada de su foto; null = sin foto. */
  imageUrl: string | null;
};

/** Clientes con tipo y zona (RLS: `clientes.ver`). */
export async function listCustomers(): Promise<CustomerRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .select(
      'id, folio, name, business_name, phone, email, address, rfc, customer_type_id, zone_id, branch, credit_limit, credit_days, maps_url, notes, is_active, created_at, updated_at, image_path, customer_types ( name ), zones ( name )',
    )
    .order('name', { ascending: true });
  if (error) throw new Error(`customers: ${error.message}`);

  // Las fotos viven en un bucket privado: una sola tanda de URLs firmadas.
  const urls = await signedImageUrls(
    CUSTOMER_BUCKET,
    (data ?? []).map((c) => c.image_path),
  );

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
    imageUrl: c.image_path ? (urls.get(c.image_path) ?? null) : null,
  }));
}
