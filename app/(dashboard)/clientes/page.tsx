import * as React from 'react';
import type { Metadata } from 'next';

import { CustomersView } from '@/components/customers/CustomersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listCatalogs } from '@/lib/catalogs/queries';
import { listCustomers } from '@/lib/customers/queries';
import { listCustomerPrices, presentationOptions } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';

export const metadata: Metadata = { title: 'Clientes' };

/**
 * Clientes · M2 lista + ficha en panel (`?ver=`), búsqueda por nombre,
 * negocio, teléfono o folio, filtros de tipo y zona, alta y edición en
 * drawer M6. La tab Precios de la ficha (precio propio de cada presentación,
 * con su lista y su costo) carga con `precios.ver`.
 */
export default async function ClientesPage() {
  const profile = await requirePagePermission('clientes.ver');
  const [customers, catalogs, prices, products] = await Promise.all([
    listCustomers(),
    listCatalogs(),
    profile.permissions.includes('precios.ver') ? listCustomerPrices() : Promise.resolve([]),
    profile.permissions.includes('precios.ver') ? listProducts() : Promise.resolve([]),
  ]);

  return (
    <React.Suspense fallback={null}>
      <CustomersView
        customers={customers}
        customerTypes={catalogs.customer_types}
        zones={catalogs.zones}
        prices={prices}
        presentations={presentationOptions(products)}
      />
    </React.Suspense>
  );
}
