import type { Metadata } from 'next';

import { CustomerImportForm } from '@/components/customers/CustomerImportForm';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listCatalogs } from '@/lib/catalogs/queries';
import { listCustomerKeys } from '@/lib/customers/queries';

export const metadata: Metadata = { title: 'Importar clientes' };

/**
 * Importar clientes · M7 página enfocada, con `clientes.crear`. Lee el Excel
 * en el navegador (sin subirlo a ningún lado), lo revisa contra los clientes
 * que ya existen y da de alta en grupos. Las zonas y los tipos que no estén en
 * el catálogo se crean al importar, lo que pide `configuracion.catalogos`: sin
 * ese permiso esos renglones se marcan con error en la vista previa.
 */
export default async function ImportarClientesPage() {
  const profile = await requirePagePermission('clientes.crear');
  const [catalogs, existing] = await Promise.all([listCatalogs(), listCustomerKeys()]);

  return (
    <CustomerImportForm
      customerTypes={catalogs.customer_types.filter((t) => t.isActive)}
      zones={catalogs.zones.filter((z) => z.isActive)}
      existing={existing}
      canCreateCatalogs={profile.permissions.includes('configuracion.catalogos')}
    />
  );
}
