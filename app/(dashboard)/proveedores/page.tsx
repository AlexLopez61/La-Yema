import * as React from 'react';
import type { Metadata } from 'next';

import { SuppliersView } from '@/components/suppliers/SuppliersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listProductOptions } from '@/lib/products/queries';
import { listSupplierPurchaseData } from '@/lib/purchases/queries';
import { listSuppliers } from '@/lib/suppliers/queries';

export const metadata: Metadata = { title: 'Proveedores' };

/**
 * Proveedores (Más) · M2 lista + ficha en panel con tabs Datos · Compras ·
 * Precios (las dos últimas con `compras.ver`); alta y edición en drawer M6; productos que surte en modal M8.
 */
export default async function ProveedoresPage() {
  const profile = await requirePagePermission('proveedores.ver');
  const [suppliers, products, purchaseData] = await Promise.all([
    listSuppliers(),
    profile.permissions.includes('productos.ver') ? listProductOptions() : Promise.resolve([]),
    profile.permissions.includes('compras.ver')
      ? listSupplierPurchaseData()
      : Promise.resolve({ purchases: [], prices: [] }),
  ]);

  return (
    <React.Suspense fallback={null}>
      <SuppliersView suppliers={suppliers} products={products} purchaseData={purchaseData} />
    </React.Suspense>
  );
}
