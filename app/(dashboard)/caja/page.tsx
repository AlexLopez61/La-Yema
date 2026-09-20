import * as React from 'react';
import type { Metadata } from 'next';

import { CashCutView } from '@/components/cash/CashCutView';
import { CashHistoryView } from '@/components/cash/CashHistoryView';
import { ModuleTabs } from '@/components/shared/ModuleTabs';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { getCashMovements, getCashPreview, listCashClosings } from '@/lib/cash/queries';

export const metadata: Metadata = { title: 'Caja' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Caja · M0 con tabs de módulo (`?tab=`): **Corte de hoy** (M5 compacto con
 * los totales en vivo de lo que todavía no entra a un corte) e **Historial**
 * (M1 de cortes cerrados, detalle en modal con `?ver=`). Todo con `caja.ver`;
 * cerrar el corte pide `caja.corte`.
 */
export default async function CajaPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; ver?: string }>;
}) {
  const profile = await requirePagePermission('caja.ver');
  const params = await searchParams;

  const [preview, closings] = await Promise.all([getCashPreview(), listCashClosings()]);
  const ver = params.ver && UUID.test(params.ver) ? params.ver : undefined;
  const selectedMovements =
    ver && closings.some((c) => c.id === ver) ? await getCashMovements(ver) : [];

  return (
    <React.Suspense fallback={null}>
      <ModuleTabs
        tabs={[
          { value: 'corte', label: 'Corte de hoy', visible: true },
          { value: 'historial', label: 'Historial', visible: true },
        ]}
        panels={{
          corte: (
            <CashCutView preview={preview} canClose={profile.permissions.includes('caja.corte')} />
          ),
          historial: <CashHistoryView closings={closings} selectedMovements={selectedMovements} />,
        }}
      />
    </React.Suspense>
  );
}
