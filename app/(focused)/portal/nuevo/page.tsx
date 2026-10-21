import type { Metadata } from 'next';
import type { Route } from 'next';
import { redirect } from 'next/navigation';

import { PortalOrderForm } from '@/components/portal/PortalOrderForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadPortalForm } from '@/lib/portal/formData';

export const metadata: Metadata = { title: 'Nuevo pedido' };

/**
 * Portal de vendedores · pedido o cotización nueva (M7, `portal.pedidos`).
 * `?cliente=` llega prellenado desde su ficha, `?tipo=cotizacion` abre como
 * cotización y `?desde=<pedido>` repite los productos de otro pedido.
 */
export default async function PortalNewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; tipo?: string; desde?: string }>;
}) {
  const profile = await requirePagePermission('portal.pedidos');
  const params = await searchParams;
  const data = await loadPortalForm(
    { canCreateCustomers: profile.permissions.includes('portal.clientes') },
    params,
  );
  if (!data) redirect('/portal/pedidos' as Route);

  return <PortalOrderForm data={data} back={'/portal/pedidos' as Route} />;
}
