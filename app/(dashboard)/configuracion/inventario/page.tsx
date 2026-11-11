import type { Metadata } from 'next';

import { InventorySettingsForm } from '@/components/configuracion/InventorySettingsForm';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import { requirePagePermission } from '@/lib/auth/requirePermission';

export const metadata: Metadata = { title: 'Inventario' };

/**
 * Configuración › Inventario (M10, 0039): prender o apagar el control de
 * inventario. Prendido, cada venta descuenta la bodega y no se vende lo que no
 * hay; apagado, el módulo se queda en «Productos» y nada mueve existencias.
 */
export default async function InventarioConfigPage() {
  const profile = await requirePagePermission('configuracion.inventario');

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[
          { label: 'Más' },
          { label: 'Configuración', href: '/configuracion' },
          { label: 'Inventario' },
        ]}
        title="Inventario"
        description="Si la app lleva la existencia de cada bodega y no deja vender lo que no hay."
      />

      <div className="space-y-6">
        <InventorySettingsForm enabled={profile.inventoryEnabled} />
      </div>
    </PageContainer>
  );
}
