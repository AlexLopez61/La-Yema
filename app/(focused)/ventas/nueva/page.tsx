import type { Metadata } from 'next';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadNoteSaleData, loadQuoteFormData } from '@/lib/quotes/formData';
import { newQuoteValues } from '@/lib/quotes/formValues';
import { listWarehouses } from '@/lib/inventory/queries';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';

export const metadata: Metadata = { title: 'Nueva nota · Venta' };

/**
 * Nueva venta · M7 mobile-first con `ventas.crear`. El almacén llega
 * preseleccionado con el vehículo del perfil y la nota muestra la existencia
 * por línea y por almacén; `?cliente=<id>` prellena el cliente desde su ficha.
 */
export default async function NuevaVentaPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string }>;
}) {
  const profile = await requirePagePermission('ventas.crear');
  const { cliente } = await searchParams;

  const [data, warehouses, sale] = await Promise.all([
    loadQuoteFormData(),
    listWarehouses(),
    loadNoteSaleData({ canSeeStock: profile.permissions.includes('inventario.ver') }),
  ]);

  return (
    <QuoteForm
      quote={null}
      customers={data.customers}
      presentations={data.presentations}
      zones={data.zones}
      customerTypes={data.customerTypes}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      initialValues={newQuoteValues(
        todayIsoEnMexico(),
        data.customers.some((c) => c.id === cliente) ? cliente : undefined,
      )}
      noteOptions={{
        initialMode: 'sale',
        canSell: true,
        canSaveQuote: profile.permissions.includes('cotizaciones.crear'),
        canSeeQuotes: profile.permissions.includes('cotizaciones.ver'),
        canConvert: profile.permissions.includes('cotizaciones.convertir'),
        canEditQuotes: profile.permissions.includes('cotizaciones.editar'),
        warehouses: warehouses.filter((warehouse) => warehouse.isActive),
        defaultWarehouseId: profile.defaultWarehouseId,
        canExceedCredit: profile.permissions.includes('ventas.exceder_credito'),
        credit: sale.credit,
        stock: sale.stock,
      }}
    />
  );
}
