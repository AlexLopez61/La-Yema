import 'server-only';

import { CUSTOMER_BUCKET } from '@/lib/customers/model';
import type { TaxData } from '@/lib/invoices/model';
import { signedImageUrls } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';

export type CustomerRow = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Código postal de la dirección principal (5 dígitos). */
  postalCode: string | null;
  rfc: string | null;
  /** Datos fiscales (0035); `tax.rfc` es el mismo `rfc`. */
  tax: TaxData;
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
      'id, folio, name, contact_name, phone, email, address, postal_code, rfc, tax_name, tax_regime, tax_postal_code, cfdi_use, always_invoice, customer_type_id, zone_id, branch, credit_limit, credit_days, maps_url, notes, is_active, created_at, updated_at, image_path, customer_types ( name ), zones ( name )',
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
    contactName: c.contact_name,
    phone: c.phone,
    email: c.email,
    address: c.address,
    postalCode: c.postal_code,
    rfc: c.rfc,
    tax: {
      rfc: c.rfc,
      taxName: c.tax_name,
      taxRegime: c.tax_regime,
      taxPostalCode: c.tax_postal_code,
      cfdiUse: c.cfdi_use,
      alwaysInvoice: c.always_invoice,
    },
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

/**
 * Lo mínimo para no duplicar al importar: folio, nombre, negocio y teléfono
 * de todos los clientes (RLS: `clientes.ver`). Sin fotos ni catálogos, que la
 * vista previa compara miles de renglones en el navegador.
 */
export async function listCustomerKeys(): Promise<
  { id: string; folio: string; name: string; contactName: string | null; phone: string | null }[]
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .select('id, folio, name, contact_name, phone')
    .order('name', { ascending: true });
  if (error) throw new Error(`customer keys: ${error.message}`);
  return (data ?? []).map((c) => ({
    id: c.id,
    folio: c.folio,
    name: c.name,
    contactName: c.contact_name,
    phone: c.phone,
  }));
}
