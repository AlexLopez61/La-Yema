import type { Metadata } from 'next';

import { Cockpit } from '@/components/inicio/Cockpit';
import { PageContainer } from '@/components/patterns/PageContainer';
import { getCurrentProfile, hasPermission } from '@/lib/auth/session';
import { getInvoiceSummary } from '@/lib/invoices/queries';
import { getDashboardSummary } from '@/lib/reports/queries';

export const metadata: Metadata = { title: 'Inicio' };

/**
 * Inicio · cockpit M5 (docs/02-moldes.md §M5). El resumen sale de una sola
 * RPC (`dashboard_summary`) que arma cada bloque solo si el rol tiene su
 * permiso: las tarjetas financieras no existen para quien no tiene
 * `reportes.ver_finanzas`. La sesión ya la validó el layout del dashboard.
 * Facturas (0035) llega aparte y solo con `facturas.ver`.
 */
export default async function HomePage() {
  const profile = await getCurrentProfile();
  const [summary, invoices] = await Promise.all([
    getDashboardSummary(),
    profile && hasPermission(profile, ['facturas.ver']) ? getInvoiceSummary() : null,
  ]);

  return (
    <PageContainer>
      <Cockpit summary={summary} invoices={invoices} />
    </PageContainer>
  );
}
