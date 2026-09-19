import * as React from 'react';
import type { Metadata } from 'next';

import { InventoryTabs } from '@/components/inventory/InventoryTabs';
import { ProductsView } from '@/components/products/ProductsView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listProducts } from '@/lib/products/queries';

export const metadata: Metadata = { title: 'Inventario' };

/**
 * Inventario · M0 con tabs de módulo. En esta fase solo existe Productos
 * (catálogo con presentaciones); Existencias y Movimientos llegan en la fase 2.
 * La página abre con `inventario.ver` o `productos.ver`; cada tab exige el suyo.
 */
export default async function InventarioPage() {
  const profile = await requirePagePermission('inventario.ver', 'productos.ver');
  const canSeeProducts = profile.permissions.includes('productos.ver');
  const products = canSeeProducts ? await listProducts() : [];

  return (
    <React.Suspense fallback={null}>
      <InventoryTabs
        tabs={[{ value: 'productos', label: 'Productos', visible: canSeeProducts }]}
        panels={{ productos: <ProductsView products={products} /> }}
      />
    </React.Suspense>
  );
}
