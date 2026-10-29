import * as React from 'react';
import type { Metadata } from 'next';

import { CustomersView } from '@/components/customers/CustomersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listCatalogs } from '@/lib/catalogs/queries';
import { listCustomers } from '@/lib/customers/queries';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { loadCustomerMetrics } from '@/lib/locations/queries';
import { listCustomerPrices, presentationOptions } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';

export const metadata: Metadata = { title: 'Clientes' };

/**
 * Clientes · M2 lista + ficha en panel (`?ver=`), búsqueda por nombre,
 * negocio, teléfono o folio, filtros de tipo, zona y estado, alta y edición en
 * drawer M6. Con `ventas.ver` la lista suma la última compra, lo comprado en
 * el mes y lo que debe cada cliente (`customer_map_metrics`, la misma cuenta
 * de Ubicaciones) y las vistas Con saldo · Atrasados · Dejaron de comprar. La
 * tab Precios de la ficha carga con `precios.ver`.
 */
export default async function ClientesPage() {
  const profile = await requirePagePermission('clientes.ver');
  const has = (key: (typeof profile.permissions)[number]) => profile.permissions.includes(key);
  const today = todayIsoEnMexico();
  const [customers, catalogs, prices, products, metrics] = await Promise.all([
    listCustomers(),
    listCatalogs(),
    has('precios.ver') ? listCustomerPrices() : Promise.resolve([]),
    has('precios.ver') ? listProducts() : Promise.resolve([]),
    // «Este mes» = del día 1 a hoy, en la hora de México.
    has('ventas.ver')
      ? loadCustomerMetrics(`${today.slice(0, 8)}01`, today)
      : Promise.resolve(null),
  ]);

  return (
    <React.Suspense fallback={null}>
      <CustomersView
        customers={customers}
        customerTypes={catalogs.customer_types}
        zones={catalogs.zones}
        prices={prices}
        presentations={presentationOptions(products)}
        metrics={metrics}
        today={today}
      />
    </React.Suspense>
  );
}
