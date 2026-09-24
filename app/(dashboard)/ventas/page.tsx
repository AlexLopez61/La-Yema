import * as React from 'react';
import type { Metadata } from 'next';

import { SalesView } from '@/components/sales/SalesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listCatalogs } from '@/lib/catalogs/queries';
import { listCustomers } from '@/lib/customers/queries';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { SALE_PAYMENT_METHODS, type SalePaymentMethod } from '@/lib/quotes/model';
import { isSalePaymentStatus } from '@/lib/sales/model';
import { getSale, listSales } from '@/lib/sales/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Ventas' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ventas · M2 con `ventas.ver`. Periodo (mes en curso por defecto), estado de
 * pago, cliente, forma de pago y zona viven en la URL
 * (`?desde&hasta&preset&estado&cliente&pago&zona`); `?ver=` abre la ficha
 * aunque la venta caiga fuera de los filtros.
 */
export default async function VentasPage({
  searchParams,
}: {
  searchParams: Promise<{
    desde?: string;
    hasta?: string;
    preset?: string;
    estado?: string;
    cliente?: string;
    pago?: string;
    zona?: string;
    ver?: string;
    q?: string;
  }>;
}) {
  await requirePagePermission('ventas.ver');
  const params = await searchParams;

  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);
  const uuid = (value: string | undefined) => (value && UUID.test(value) ? value : undefined);
  const paymentStatus = isSalePaymentStatus(params.estado) ? params.estado : undefined;
  const paymentMethod = (SALE_PAYMENT_METHODS as string[]).includes(params.pago ?? '')
    ? (params.pago as SalePaymentMethod)
    : undefined;
  const customerId = uuid(params.cliente);
  const zoneId = uuid(params.zona);
  const search = typeof params.q === 'string' ? params.q.trim().slice(0, 120) : undefined;

  const [sales, customers, catalogs] = await Promise.all([
    listSales({
      from: dateWindow.from,
      to: dateWindow.to,
      paymentStatus,
      customerId,
      paymentMethod,
      zoneId,
      search,
    }),
    listCustomers(),
    listCatalogs(),
  ]);

  const ver = uuid(params.ver);
  const outside = ver && !sales.some((s) => s.id === ver) ? await getSale(ver) : null;

  return (
    <React.Suspense fallback={null}>
      <SalesView
        sales={sales}
        outsideSale={outside}
        customers={customers.map((c) => ({ id: c.id, name: c.name }))}
        zones={catalogs.zones.map((z) => ({ id: z.id, name: z.name }))}
        filters={{
          range: { from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset },
          isDefaultRange,
          paymentStatus,
          customerId,
          paymentMethod,
          zoneId,
          search,
        }}
        today={todayIsoEnMexico()}
      />
    </React.Suspense>
  );
}
