import type { Metadata } from 'next';

import { DeliverySettingsForm } from '@/components/configuracion/DeliverySettingsForm';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { getDeliverySettings } from '@/lib/deliveries/queries';

export const metadata: Metadata = { title: 'Entregas' };

/** Configuración › Entregas (M10): reglas de la prueba de entrega (firma y foto obligatorias). */
export default async function EntregasConfigPage() {
  await requirePagePermission('configuracion.entregas');
  const settings = await getDeliverySettings();

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[
          { label: 'Más' },
          { label: 'Configuración', href: '/configuracion' },
          { label: 'Entregas' },
        ]}
        title="Entregas"
        description="Qué pide la prueba de entrega cuando el conductor marca un pedido como entregado."
      />

      <div className="space-y-6">
        <DeliverySettingsForm settings={settings} />
      </div>
    </PageContainer>
  );
}
