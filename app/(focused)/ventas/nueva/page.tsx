import type { Metadata } from 'next';

import { SaleForm } from '@/components/sales/SaleForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadSaleFormData } from '@/lib/sales/formData';
import { newSaleValues } from '@/lib/sales/formValues';

export const metadata: Metadata = { title: 'Nueva venta' };

/**
 * Nueva venta · M7 mobile-first con `ventas.crear`. El almacén llega
 * preseleccionado con el vehículo del perfil; `?cliente=<id>` prellena el
 * cliente desde su ficha.
 */
export default async function NuevaVentaPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string }>;
}) {
  const profile = await requirePagePermission('ventas.crear');
  const { cliente } = await searchParams;

  const data = await loadSaleFormData({
    canSeeStock: profile.permissions.includes('inventario.ver'),
  });
  const mine = data.warehouses.find((w) => w.id === profile.defaultWarehouseId);
  const onlyOne = data.warehouses.length === 1 ? data.warehouses[0] : undefined;

  return (
    <SaleForm
      sale={null}
      customers={data.customers}
      warehouses={data.warehouses}
      presentations={data.presentations}
      stock={data.stock}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      canExceedCredit={profile.permissions.includes('ventas.exceder_credito')}
      initialValues={newSaleValues({
        customerId: data.customers.some((c) => c.id === cliente) ? cliente : undefined,
        warehouseId: (mine ?? onlyOne)?.id,
      })}
    />
  );
}
