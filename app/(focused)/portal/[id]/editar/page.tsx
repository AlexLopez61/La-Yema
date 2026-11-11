import type { Metadata } from 'next';
import type { Route } from 'next';
import { redirect } from 'next/navigation';

import { PortalOrderForm } from '@/components/portal/PortalOrderForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { loadPortalForm, officeFormRedirect } from '@/lib/portal/formData';

export const metadata: Metadata = { title: 'Editar pedido' };

/**
 * Portal de vendedores · editar una cotización o un pedido suyo que la
 * oficina no ha confirmado (M7). `?pedido=1` la abre lista para mandarse como
 * pedido. Si ya no es editable (se confirmó, se canceló o no es suya), regresa
 * a su ficha. Quien también es la oficina (el Vendedor admin) edita en el
 * formulario de la oficina y confirma en la ficha de la cotización
 * (`officeFormRedirect`).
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
  const office = await officeFormRedirect(profile.permissions, {
    kind: 'editar',
    id,
    pedido: query.pedido,
  });
  if (office) redirect(office);
  const data = await loadPortalForm(
    { canCreateCustomers: profile.permissions.includes('portal.clientes') },
    { id, pedido: query.pedido },
  );
  if (!data) redirect(`/portal/pedidos?ver=${id}` as Route);

  return <PortalOrderForm data={data} back={`/portal/pedidos?ver=${id}` as Route} />;
}
