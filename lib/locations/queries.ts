import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type {
  CustomerMetrics,
  DeliveryPoint,
  LocationAddress,
  LocationCustomer,
  LocationSource,
  LocationZone,
} from '@/lib/locations/model';

const PAGE = 500;

type AddressRow = {
  id: string;
  label: string;
  address: string | null;
  delivery_references: string | null;
  location: string | null;
  zone_id: string | null;
  is_default: boolean;
  lat: number | null;
  lng: number | null;
  located_source: string | null;
  located_at: string | null;
};

function toAddress(row: AddressRow): LocationAddress {
  return {
    id: row.id,
    label: row.label,
    address: row.address,
    references: row.delivery_references,
    location: row.location,
    zoneId: row.zone_id,
    isDefault: row.is_default,
    point: row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null,
    source: (row.located_source as LocationSource | null) ?? null,
    locatedAt: row.located_at,
  };
}

/**
 * Todos los clientes con su libreta de direcciones activas: el mapa dibuja una
 * chincheta por dirección ubicada y la lista deja ver quién falta. A diferencia
 * de antes, NO se filtra por «ya me compró»: un cliente nuevo con dirección
 * también se ubica.
 */
export async function loadCustomerLocations(): Promise<{
  customers: LocationCustomer[];
  zones: LocationZone[];
}> {
  const supabase = await createClient();
  const customers: LocationCustomer[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('customers')
      .select(
        `id, folio, name, business_name, phone, address, zone_id, is_active,
         customer_addresses ( id, label, address, delivery_references, location, zone_id,
           is_default, lat, lng, located_source, located_at )`,
      )
      .eq('customer_addresses.is_active', true)
      .order('name')
      .order('id')
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(`locations: ${error.message}`);
    customers.push(
      ...(data ?? []).map((customer) => ({
        id: customer.id,
        folio: customer.folio,
        name: customer.name,
        businessName: customer.business_name,
        phone: customer.phone,
        address: customer.address,
        zoneId: customer.zone_id,
        isActive: customer.is_active,
        addresses: (customer.customer_addresses ?? [])
          .map(toAddress)
          .sort(
            (a, b) =>
              Number(b.isDefault) - Number(a.isDefault) || a.label.localeCompare(b.label, 'es'),
          ),
      })),
    );
    if (!data || data.length < PAGE) break;
  }

  const zones: LocationZone[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('zones')
      .select('id, name, is_active')
      .order('name')
      .order('id')
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(`location zones: ${error.message}`);
    zones.push(
      ...(data ?? []).map((zone) => ({ id: zone.id, name: zone.name, isActive: zone.is_active })),
    );
    if (!data || data.length < PAGE) break;
  }
  return { customers, zones };
}

type MetricRow = {
  customer_id?: string;
  amount?: number | string;
  sales_count?: number;
  last_date?: string | null;
  balance?: number | string;
  overdue?: number | string;
};

/**
 * Venta del periodo, saldo y vencido por cliente. Pide `ventas.ver`: si el rol
 * no lo tiene, la capa de negocio del mapa no se pide ni se renderiza.
 */
export async function loadCustomerMetrics(
  from: string,
  to: string,
): Promise<Record<string, CustomerMetrics>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('customer_map_metrics', { p_from: from, p_to: to });
  if (error) throw new Error(`location metrics: ${error.message}`);
  const out: Record<string, CustomerMetrics> = {};
  for (const row of (data ?? []) as MetricRow[]) {
    if (!row.customer_id) continue;
    out[row.customer_id] = {
      amount: Number(row.amount ?? 0),
      salesCount: Number(row.sales_count ?? 0),
      lastDate: row.last_date ?? null,
      balance: Number(row.balance ?? 0),
      overdue: Number(row.overdue ?? 0),
    };
  }
  return out;
}

type DeliveryPointRow = {
  customer_id?: string;
  address_id?: string | null;
  sale_id?: string;
  folio?: string;
  lat?: number | string;
  lng?: number | string;
  at?: string;
};

/** El GPS del repartidor al marcar «Entregada», por cliente y dirección. */
export async function loadDeliveryPoints(): Promise<DeliveryPoint[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('customer_delivery_points', {});
  if (error) throw new Error(`delivery points: ${error.message}`);
  const out: DeliveryPoint[] = [];
  for (const row of (data ?? []) as DeliveryPointRow[]) {
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!row.customer_id || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({
      customerId: row.customer_id,
      addressId: row.address_id ?? null,
      saleId: row.sale_id ?? '',
      folio: row.folio ?? '',
      point: { lat, lng },
      at: row.at ?? '',
    });
  }
  return out;
}
