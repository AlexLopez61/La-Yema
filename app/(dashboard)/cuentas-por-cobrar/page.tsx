import * as React from 'react';
import type { Metadata } from 'next';

import { ReceivablesView } from '@/components/receivables/ReceivablesView';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { listCreditSales } from '@/lib/sales/queries';

export const metadata: Metadata = { title: 'Cuentas por cobrar' };

/**
 * Cuentas por cobrar · M2 con `cobranza.ver`: ventas a crédito con saldo (más
 * las liquidadas recientes), KPIs arriba y «Registrar abono» en drawer M6 con
 * `cobranza.registrar_abono`.
 */
export default async function CuentasPorCobrarPage() {
  await requirePagePermission('cobranza.ver');
  const today = todayIsoEnMexico();
  const sales = await listCreditSales(today);

  return (
    <React.Suspense fallback={null}>
      <ReceivablesView sales={sales} today={today} />
    </React.Suspense>
  );
}
