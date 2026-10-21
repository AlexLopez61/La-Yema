import type { Metadata } from 'next';
import type { Route } from 'next';
import { redirect } from 'next/navigation';

import { PortalOrderForm } from '@/components/portal/PortalOrderForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadPortalForm } from '@/lib/portal/formData';

export const metadata: Metadata = { title: 'Editar pedido' };

/**
 * Portal de vendedores · editar una cotización o un pedido suyo que la
 * oficina no ha confirmado (M7). `?pedido=1` la abre lista para mandarse como
 * pedido. Si ya no es editable (se confirmó, se canceló o no es suya), regresa
 * a su ficha.
 */
export default async function PortalEditOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pedido?: string }>;
}) {
  const profile = await requirePagePermission('portal.pedidos');
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const data = await loadPortalForm(
    { canCreateCustomers: profile.permissions.includes('portal.clientes') },
    { id, pedido: query.pedido },
  );
  if (!data) redirect(`/portal/pedidos?ver=${id}` as Route);

  return <PortalOrderForm data={data} back={`/portal/pedidos?ver=${id}` as Route} />;
}
