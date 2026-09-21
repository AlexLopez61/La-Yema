import type { Metadata } from 'next';

import { Cockpit } from '@/components/inicio/Cockpit';
import { PageContainer } from '@/components/patterns/PageContainer';
import { getDashboardSummary } from '@/lib/reports/queries';

export const metadata: Metadata = { title: 'Inicio' };

/**
 * Inicio · cockpit M5 (docs/02-moldes.md §M5). El resumen sale de una sola
 * RPC (`dashboard_summary`) que arma cada bloque solo si el rol tiene su
 * permiso: las tarjetas financieras no existen para quien no tiene
 * `reportes.ver_finanzas`. La sesión ya la validó el layout del dashboard.
 */
export default async function HomePage() {
  const summary = await getDashboardSummary();

  return (
    <PageContainer>
      <Cockpit summary={summary} />
    </PageContainer>
  );
}
