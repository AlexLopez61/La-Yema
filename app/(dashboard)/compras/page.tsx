import * as React from 'react';
import type { Metadata } from 'next';

import { PurchasesView } from '@/components/purchases/PurchasesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { getPurchase, listPurchases } from '@/lib/purchases/queries';
import { listSuppliers } from '@/lib/suppliers/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Compras' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Compras (Más) · M1 con `compras.ver`. Periodo (mes en curso por defecto) y
 * proveedor viven en la URL (`?desde&hasta&preset&proveedor`); `?ver=` abre
 * el detalle aunque la compra caiga fuera del periodo (recién registrada con
 * fecha atrasada).
 */
export default async function ComprasPage({
  searchParams,
}: {
  searchParams: Promise<{
    desde?: string;
    hasta?: string;
    preset?: string;
    proveedor?: string;
    ver?: string;
  }>;
}) {
  await requirePagePermission('compras.ver');
  const params = await searchParams;

  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);
  const supplierId = params.proveedor && UUID.test(params.proveedor) ? params.proveedor : undefined;

  const [purchases, suppliers] = await Promise.all([
    listPurchases({ from: dateWindow.from, to: dateWindow.to, supplierId }),
    listSuppliers(),
  ]);

  const ver = params.ver && UUID.test(params.ver) ? params.ver : undefined;
  const outside = ver && !purchases.some((p) => p.id === ver) ? await getPurchase(ver) : null;

  return (
    <React.Suspense fallback={null}>
      <PurchasesView
        purchases={purchases}
        outsidePurchase={outside}
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
        filters={{
          range: { from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset },
          isDefaultRange,
          supplierId,
        }}
      />
    </React.Suspense>
  );
}
