import * as React from 'react';
import type { Metadata } from 'next';

import { CustomersView } from '@/components/customers/CustomersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listCatalogs } from '@/lib/catalogs/queries';
import { listCustomers } from '@/lib/customers/queries';

export const metadata: Metadata = { title: 'Clientes' };

/**
 * Clientes · M2 lista + ficha en panel (`?ver=`), búsqueda por nombre,
 * negocio, teléfono o folio, filtros de tipo y zona, alta y edición en
 * drawer M6.
 */
export default async function ClientesPage() {
  await requirePagePermission('clientes.ver');
  const [customers, catalogs] = await Promise.all([listCustomers(), listCatalogs()]);

  return (
    <React.Suspense fallback={null}>
      <CustomersView
        customers={customers}
        customerTypes={catalogs.customer_types}
        zones={catalogs.zones}
      />
    </React.Suspense>
  );
}
