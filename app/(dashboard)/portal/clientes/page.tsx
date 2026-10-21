import * as React from 'react';
import type { Metadata } from 'next';

import { PortalCustomersView } from '@/components/portal/PortalCustomersView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { listPortalCustomers } from '@/lib/portal/queries';
import { listActiveZones } from '@/lib/quotes/formData';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Clientes' };

/**
 * Portal de vendedores · Clientes (M2, `portal.pedidos`). Todos los clientes
 * activos con su saldo; la ficha se carga bajo demanda (`?ver=`). Con
 * `portal.clientes` trae zonas y tipos para el alta rápida (`?nuevo=1`).
 */
export default async function PortalCustomersPage() {
  const profile = await requirePagePermission('portal.pedidos');
  const canCreate = profile.permissions.includes('portal.clientes');
  const supabase = await createClient();

  const [customers, zones, types] = await Promise.all([
    listPortalCustomers(),
    canCreate ? listActiveZones() : Promise.resolve([]),
    canCreate
      ? supabase.from('customer_types').select('id, name').eq('is_active', true).order('name')
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);

  return (
    <React.Suspense fallback={null}>
      <PortalCustomersView
        customers={customers}
        zones={zones}
        customerTypes={types.data ?? []}
        canCreate={canCreate}
        today={todayIsoEnMexico()}
      />
    </React.Suspense>
  );
}
