import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { SaleForm } from '@/components/sales/SaleForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { retiredPresentationOptions } from '@/lib/pricing/queries';
import { loadSaleFormData } from '@/lib/sales/formData';
import { saleToFormValues } from '@/lib/sales/formValues';
import { refundModeOf } from '@/lib/sales/model';
import { getSale } from '@/lib/sales/queries';

export const metadata: Metadata = { title: 'Editar venta' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Editar venta · M7 con `ventas.modificar`: líneas, descuento global y notas.
 * Una venta cancelada ya no se edita: regresa a su ficha.
 */
export default async function EditarVentaPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requirePagePermission('ventas.modificar');
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const sale = await getSale(id);
  if (!sale) notFound();
  if (sale.status === 'cancelada') redirect(`/pedidos?ver=${sale.id}`);

  const data = await loadSaleFormData({
    canSeeStock: profile.permissions.includes('inventario.ver'),
    keepCustomerId: sale.customer.id,
    keepWarehouseId: sale.warehouse.id,
  });
  // Lo que la venta ya lleva y salió del catálogo se queda en su renglón.
  const presentations = [
    ...data.presentations,
    ...(await retiredPresentationOptions(
      sale.lines.map((l) => l.presentation.id),
      data.presentations,
    )),
  ];

  return (
    <SaleForm
      sale={{
        id: sale.id,
        folio: sale.folio,
        paidAmount: sale.paidAmount,
        paymentMethod: sale.paymentMethod,
        refundMode: refundModeOf(sale.payments),
        canRefund: profile.permissions.includes('ventas.cancelar'),
      }}
      customers={data.customers}
      warehouses={data.warehouses}
      presentations={presentations}
      stock={data.stock}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      canExceedCredit={profile.permissions.includes('ventas.exceder_credito')}
      initialValues={saleToFormValues(sale)}
    />
  );
}
