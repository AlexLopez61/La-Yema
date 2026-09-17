import type { Metadata } from 'next';

import { ConfigSectionsGrid } from '@/components/configuracion/ConfigSectionsGrid';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { CONFIG_PERMISSIONS } from '@/lib/permissions';

export const metadata: Metadata = { title: 'Configuración' };

/** M10 · Hub de configuración: una card por sección, solo las que el usuario puede abrir. */
export default async function ConfiguracionPage() {
  await requirePagePermission(...CONFIG_PERMISSIONS);

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: 'Más' }, { label: 'Configuración' }]}
        title="Configuración"
        description="Usuarios, roles y permisos, catálogos y actividad del sistema."
      />
      <ConfigSectionsGrid />
    </PageContainer>
  );
}
