import type { Metadata } from 'next';

import { QuoteForm } from '@/components/quotes/QuoteForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { loadNoteSaleData, loadQuoteFormData } from '@/lib/quotes/formData';
import { newQuoteValues, quoteToFormValues } from '@/lib/quotes/formValues';
import { getQuote } from '@/lib/quotes/queries';
import { listWarehouses } from '@/lib/inventory/queries';

export const metadata: Metadata = { title: 'Nueva nota · Cotización' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Nueva cotización · M7 con `cotizaciones.crear`. `?desde=<id>` duplica una
 * cotización (con fecha de hoy y precios automáticos) y `?cliente=<id>` llega
 * prellenado desde la ficha del cliente.
 */
export default async function NuevaCotizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; cliente?: string }>;
}) {
  const profile = await requirePagePermission('cotizaciones.crear');
  const { desde, cliente } = await searchParams;
  const today = todayIsoEnMexico();

  const canSell = profile.permissions.includes('ventas.crear');
  const canConvert = profile.permissions.includes('cotizaciones.convertir');
  const [data, source, warehouses, sale] = await Promise.all([
    loadQuoteFormData(),
    desde && UUID.test(desde) ? getQuote(desde) : null,
    canSell || canConvert ? listWarehouses() : Promise.resolve([]),
    canSell
      ? loadNoteSaleData({ canSeeStock: profile.permissions.includes('inventario.ver') })
      : Promise.resolve({ credit: {}, stock: {} }),
  ]);
  const customerIds = new Set(data.customers.map((c) => c.id));

  let initialValues = newQuoteValues(
    today,
    cliente && customerIds.has(cliente) ? cliente : undefined,
  );
  if (source) {
    initialValues = quoteToFormValues(source, {
      duplicate: true,
      today,
      availablePresentationIds: new Set(data.presentations.map((p) => p.id)),
    });
    if (!customerIds.has(initialValues.customerId)) initialValues.customerId = '';
  }

  return (
    <QuoteForm
      quote={null}
      customers={data.customers}
      presentations={data.presentations}
      zones={data.zones}
      customerTypes={data.customerTypes}
      canChangePrice={profile.permissions.includes('ventas.cambiar_precio')}
      initialValues={initialValues}
      noteOptions={{
        initialMode: 'quote',
        canSell,
        canSaveQuote: true,
        canSeeQuotes: profile.permissions.includes('cotizaciones.ver'),
        canConvert,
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
