import 'server-only';

import type { QuoteCustomerOption } from '@/components/quotes/QuoteForm';
import { listCustomers } from '@/lib/customers/queries';
import { presentationOptions, type PresentationOption } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';

/**
 * Catálogos del formulario de cotización: clientes activos (más `keepCustomerId`,
 * el de la cotización que se edita aunque ya esté inactivo) y presentaciones
 * activas.
 */
export async function loadQuoteFormData(keepCustomerId?: string): Promise<{
  customers: QuoteCustomerOption[];
  presentations: PresentationOption[];
}> {
  const [customers, products] = await Promise.all([listCustomers(), listProducts()]);
  return {
    customers: customers
      .filter((c) => c.isActive || c.id === keepCustomerId)
      .map((c) => ({
        id: c.id,
        folio: c.folio,
        name: c.name,
        businessName: c.businessName,
        phone: c.phone,
        typeName: c.customerTypeName,
        priceTier: c.priceTier,
        address: c.address,
        mapsUrl: c.mapsUrl,
      })),
    presentations: presentationOptions(products),
  };
}
