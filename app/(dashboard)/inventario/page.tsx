import * as React from 'react';
import type { Metadata } from 'next';

import { ModuleTabs } from '@/components/shared/ModuleTabs';
import { MovementsView } from '@/components/inventory/MovementsView';
import { StockView } from '@/components/inventory/StockView';
import { MaterialsView } from '@/components/materials/MaterialsView';
import { ProductsView } from '@/components/products/ProductsView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { getCurrentProfile } from '@/lib/auth/session';
import { isMovementKind } from '@/lib/inventory/model';
import { listMovements, listStock, listWarehouses } from '@/lib/inventory/queries';
import { listMaterials } from '@/lib/materials/queries';
import { listPendingCostChanges } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

/** Sin existencias (sin `inventario.ver` o con el control apagado, 0039) el módulo es «Productos». */
export async function generateMetadata(): Promise<Metadata> {
  const profile = await getCurrentProfile();
  return { title: profile?.permissions.includes('inventario.ver') ? 'Inventario' : 'Productos' };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Inventario · M0 con tabs de módulo (`?tab=`): Existencias y Movimientos con
 * `inventario.ver`, Productos y Materiales (0031) con `productos.ver`. La
 * página abre con cualquiera de los dos. Los filtros de Movimientos viven en
 * la URL (`?desde&hasta&preset&tipo&almacen&producto`) y se resuelven aquí.
 * Con el control de inventario apagado (0039) nadie tiene `inventario.ver`: el
 * módulo se queda con Productos y Materiales y en el menú se llama «Productos».
 */
export default async function InventarioPage({
  searchParams,
}: {
  searchParams: Promise<{
    desde?: string;
    hasta?: string;
    preset?: string;
    tipo?: string;
    almacen?: string;
    producto?: string;
  }>;
}) {
  const profile = await requirePagePermission('inventario.ver', 'productos.ver');
  const canSeeStock = profile.permissions.includes('inventario.ver');
  const canSeeProducts = profile.permissions.includes('productos.ver');
  const params = await searchParams;

  const dateWindow = resolveDateWindow(params);
  const kind = isMovementKind(params.tipo) ? params.tipo : undefined;
  const warehouseId = params.almacen && UUID.test(params.almacen) ? params.almacen : undefined;
  const productId = params.producto && UUID.test(params.producto) ? params.producto : undefined;

  const [products, warehouses, stock, movements, pendingCosts, materials] = await Promise.all([
    listProducts(),
    canSeeStock ? listWarehouses() : [],
    canSeeStock ? listStock() : [],
    canSeeStock
      ? listMovements({ from: dateWindow.from, to: dateWindow.to, kind, warehouseId, productId })
      : [],
    profile.permissions.includes('precios.editar') ? listPendingCostChanges() : [],
    canSeeProducts ? listMaterials() : [],
  ]);

  const activeWarehouses = warehouses.filter((w) => w.isActive);
  const context = {
    products: products.filter((p) => p.isActive),
    warehouses: activeWarehouses,
    stock,
    defaultWarehouseId: profile.defaultWarehouseId,
  };

  return (
    <React.Suspense fallback={null}>
      <ModuleTabs
        tabs={[
          { value: 'existencias', label: 'Existencias', visible: canSeeStock },
          { value: 'movimientos', label: 'Movimientos', visible: canSeeStock },
          { value: 'productos', label: 'Productos', visible: canSeeProducts },
          { value: 'materiales', label: 'Materiales', visible: canSeeProducts },
        ]}
        panels={{
          existencias: (
            <StockView
              stock={stock}
              warehouses={activeWarehouses}
              products={products}
              context={context}
            />
          ),
          movimientos: (
            <MovementsView
              movements={movements}
              warehouses={warehouses}
              products={products.map((p) => ({ id: p.id, name: p.name }))}
              filters={{
                range: { from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset },
                isDefaultRange: !params.preset && !params.desde && !params.hasta,
                kind,
                warehouseId,
                productId,
              }}
              context={context}
            />
          ),
          productos: (
            <ProductsView
              products={products}
              pendingCosts={pendingCosts}
              stock={stock}
              materials={materials}
            />
          ),
          materiales: <MaterialsView materials={materials} products={products} />,
        }}
      />
    </React.Suspense>
  );
}
