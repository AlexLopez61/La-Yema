import type { Metadata } from 'next';

import { LocationsView } from '@/components/locations/LocationsView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import {
  loadCustomerLocations,
  loadCustomerMetrics,
  loadDeliveryPoints,
} from '@/lib/locations/queries';
import type { CustomerMetrics, DeliveryPoint } from '@/lib/locations/model';

export const metadata: Metadata = { title: 'Ubicaciones' };

/** Del día 1 del mes a hoy: la capa de negocio del mapa habla del mes en curso. */
function monthRange(): { from: string; to: string } {
  const today = todayIsoEnMexico();
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export default async function UbicacionesPage() {
  // Ubicar clientes es trabajo del catálogo de clientes; el dinero del mapa pide
  // `ventas.ver` y, si el rol no lo tiene, simplemente no se renderiza (§4.12).
  const profile = await requirePagePermission('clientes.ver');
  const canSeeMoney = profile.permissions.includes('ventas.ver');
  const { from, to } = monthRange();

  const [data, metrics, deliveryPoints] = await Promise.all([
    loadCustomerLocations(),
    canSeeMoney
      ? loadCustomerMetrics(from, to)
      : Promise.resolve({} as Record<string, CustomerMetrics>),
    loadDeliveryPoints().catch(() => [] as DeliveryPoint[]),
  ]);

  return (
    <LocationsView
      initialCustomers={data.customers}
      initialZones={data.zones}
      metrics={metrics}
      deliveryPoints={deliveryPoints}
      canEdit={profile.permissions.includes('clientes.editar')}
      canCreateZone={profile.permissions.includes('configuracion.catalogos')}
      canSell={profile.permissions.includes('ventas.crear')}
      canSeeMoney={canSeeMoney}
    />
  );
}
