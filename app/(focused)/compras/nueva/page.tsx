import type { Metadata } from 'next';

import { NewPurchaseForm } from '@/components/purchases/NewPurchaseForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { listWarehouses } from '@/lib/inventory/queries';
import { listProducts } from '@/lib/products/queries';
import { listLastPrices } from '@/lib/purchases/queries';
import { listSuppliers } from '@/lib/suppliers/queries';

export const metadata: Metadata = { title: 'Nueva compra' };

/**
 * Nueva compra · M7 página enfocada, con `compras.registrar`. `?proveedor=`
 * llega prellenado desde la ficha del proveedor.
 */
export default async function NuevaCompraPage({
  searchParams,
}: {
  searchParams: Promise<{ proveedor?: string }>;
}) {
  await requirePagePermission('compras.registrar');
  const { proveedor } = await searchParams;

  const [suppliers, warehouses, products, lastPrices] = await Promise.all([
    listSuppliers(),
    listWarehouses(),
    listProducts(),
    listLastPrices(),
  ]);

  return (
    <NewPurchaseForm
      suppliers={suppliers
        .filter((s) => s.isActive)
        .map((s) => ({
          id: s.id,
          folio: s.folio,
          name: s.name,
          productIds: s.products.map((p) => p.id),
        }))}
      warehouses={warehouses.filter((w) => w.isActive)}
      products={products.filter((p) => p.isActive)}
      lastPrices={lastPrices}
      today={todayIsoEnMexico()}
      initialSupplierId={proveedor ?? null}
    />
  );
}
