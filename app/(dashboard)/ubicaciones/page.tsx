import type { Metadata } from 'next';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadCustomerLocations } from '@/lib/locations/queries';
import { LocationsView } from '@/components/locations/LocationsView';

export const metadata: Metadata = { title: 'Ubicaciones' };

export default async function UbicacionesPage() {
  const profile = await requirePagePermission('clientes.ver');
  await requirePagePermission('ventas.ver');
  const data = await loadCustomerLocations();
  return (
    <LocationsView
      initialCustomers={data.customers}
      initialZones={data.zones}
      canEdit={profile.permissions.includes('clientes.editar')}
      canCreateZone={profile.permissions.includes('configuracion.catalogos')}
    />
  );
}
