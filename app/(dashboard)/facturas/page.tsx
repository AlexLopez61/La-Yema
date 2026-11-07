import * as React from 'react';
import type { Metadata } from 'next';

import { InvoicesView } from '@/components/invoices/InvoicesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { getInvoice, listInvoices } from '@/lib/invoices/queries';
import { listSalesToInvoice } from '@/lib/sales/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Facturas' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Facturas (0035) · M2 con `facturas.ver`. La app no timbra: lista los pedidos
 * que piden factura y guarda la que se hizo fuera. «Por facturar» y «Por
 * corregir» no dependen del periodo; Facturadas y Canceladas sí (mes en curso
 * por defecto, `?desde&hasta&preset`). `?ver=` abre un pedido o una factura,
 * aunque la factura caiga fuera del periodo (el enlace de la ficha del pedido).
 * Lee las ventas con los permisos de ventas, que el Administrador y el
 * Empleado ya tienen.
 */
export default async function FacturasPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; preset?: string; ver?: string }>;
}) {
  await requirePagePermission('facturas.ver');
  const params = await searchParams;
  const today = todayIsoEnMexico();

  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);

  const [pending, invoices] = await Promise.all([
    listSalesToInvoice(),
    listInvoices({ from: dateWindow.from, to: dateWindow.to }),
  ]);

  const ver = params.ver && UUID.test(params.ver) ? params.ver : undefined;
  const outside =
    ver && !pending.some((s) => s.id === ver) && !invoices.some((i) => i.id === ver)
      ? await getInvoice(ver)
      : null;

  return (
    <React.Suspense fallback={null}>
      <InvoicesView
        pending={pending}
        invoices={invoices}
        outsideInvoice={outside}
        today={today}
        filters={{
          range: { from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset },
          isDefaultRange,
        }}
      />
    </React.Suspense>
  );
}
