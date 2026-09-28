'use client';

/**
 * M1 · Lista plana (estilo deployments): card nivel 3 que abre con su
 * encabezado (`TableToolbar`), sigue con la tabla y cierra con `TableFooter`
 * (conteo y total). El buscador (atajo «F») y los filtros filtran de verdad
 * las filas.
 */

import { DetailCard } from '@/components/shared/DetailCard';

import { OrderRow, OrdersEmpty, OrdersTableFooter, OrdersTableHead } from './OrdersTable';
import { OrdersToolbar } from './OrdersToolbar';
import { useOrderFilters } from './useOrderFilters';

export function FlatListDemo() {
  const filters = useOrderFilters();
  return (
    <div className="space-y-4">
      <DetailCard className="overflow-hidden">
        <OrdersToolbar filters={filters} shortcut />
        <OrdersTableHead density="full" />
        {filters.filtered.length === 0 ? (
          <OrdersEmpty />
        ) : (
          filters.filtered.map((order, i) => (
            <OrderRow key={order.id} order={order} index={i} density="full" />
          ))
        )}
        <OrdersTableFooter orders={filters.filtered} />
      </DetailCard>
    </div>
  );
}
