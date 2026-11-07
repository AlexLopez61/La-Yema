import type { Metadata } from 'next';

import { PriceAdjustmentForm } from '@/components/pricing/PriceAdjustmentForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import {
  listCustomerTypeOptions,
  listPendingCostChanges,
  loadAdjustmentPrices,
} from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';

export const metadata: Metadata = { title: 'Ajustar precios' };

/**
 * Ajustar precios · M7 página enfocada, con `precios.editar`. `?producto=`
 * llega desde la ficha del producto (menú o aviso de costo por trasladar) o
 * desde el aviso que deja una compra que cambió el costo.
 */
export default async function AjustarPreciosPage({
  searchParams,
}: {
  searchParams: Promise<{ producto?: string }>;
}) {
  const profile = await requirePagePermission('precios.editar');
  const { producto } = await searchParams;

  const products = (await listProducts()).filter((p) => p.isActive);
  const product = products.find((p) => p.id === producto) ?? null;
  const presentations = product ? product.presentations.filter((x) => x.isActive) : [];

  const [pending, adjustment, customerTypes] = await Promise.all([
    product ? listPendingCostChanges(product.id) : Promise.resolve([]),
    loadAdjustmentPrices(presentations.map((p) => p.id)),
    listCustomerTypeOptions(),
  ]);

  return (
    <PriceAdjustmentForm
      key={product?.id ?? 'none'}
      products={products.map((p) => ({ id: p.id, name: p.name }))}
      product={
        product && {
          id: product.id,
          name: product.name,
          baseUnit: product.baseUnit,
          unitCost: product.unitCost,
          presentations: presentations.map((p) => ({
            id: p.id,
            name: p.name,
            factor: p.factor,
            purchasePrice: p.purchasePrice,
            generalPrice: p.generalPrice,
            markupPct: p.markupPct,
            materials: p.materials.map((m) => ({ cost: m.cost, qty: m.qty })),
          })),
        }
      }
      pending={pending}
      prices={adjustment.prices}
      activeCustomers={adjustment.activeCustomers}
      customerTypes={customerTypes}
      canEditCosts={profile.permissions.includes('productos.editar')}
    />
  );
}
