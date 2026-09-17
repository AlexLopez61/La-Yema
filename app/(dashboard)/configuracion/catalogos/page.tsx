import type { Metadata } from 'next';

import { CatalogsView } from '@/components/catalogs/CatalogsView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { listCatalogs } from '@/lib/catalogs/queries';

export const metadata: Metadata = { title: 'Catálogos' };

/** Configuración › Catálogos (M10): una `SettingsCard` por catálogo, altas y ediciones en M8. */
export default async function CatalogosPage() {
  await requirePagePermission('configuracion.catalogos');
  const catalogs = await listCatalogs();

  return <CatalogsView catalogs={catalogs} />;
}
