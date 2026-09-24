import 'server-only';

import { createClient } from '@/lib/supabase/server';
import {
  parseMapCoordinates,
  type LocationCustomer,
  type LocationZone,
} from '@/lib/locations/model';

/** Buyers across all periods. The inner relation excludes customers with only cancelled sales. */
export async function loadCustomerLocations(): Promise<{
  customers: LocationCustomer[];
  zones: LocationZone[];
}> {
  const supabase = await createClient();
  const customers: LocationCustomer[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from('customers')
      .select(
        'id, folio, name, business_name, phone, address, zone_id, maps_url, is_active, sales!inner(id)',
      )
      .eq('sales.status', 'activa')
      .limit(1, { referencedTable: 'sales' })
      .order('name')
      .order('id')
      .range(offset, offset + 499);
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
        mapsUrl: customer.maps_url,
        isActive: customer.is_active,
        coordinates: parseMapCoordinates(customer.maps_url),
      })),
    );
    if (!data || data.length < 500) break;
  }
  const zones: LocationZone[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from('zones')
      .select('id, name, is_active')
      .order('name')
      .order('id')
      .range(offset, offset + 499);
    if (error) throw new Error(`location zones: ${error.message}`);
    zones.push(
      ...(data ?? []).map((zone) => ({ id: zone.id, name: zone.name, isActive: zone.is_active })),
    );
    if (!data || data.length < 500) break;
  }
  return { customers, zones };
}
