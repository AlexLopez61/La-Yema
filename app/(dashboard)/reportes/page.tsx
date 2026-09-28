import * as React from 'react';
import type { Metadata } from 'next';

import { CustomersReportView } from '@/components/reports/CustomersReportView';
import { IncomeExpenseReportView } from '@/components/reports/IncomeExpenseReportView';
import { ProductsReportView } from '@/components/reports/ProductsReportView';
import { PurchasesReportView } from '@/components/reports/PurchasesReportView';
import { ReceivablesReportView } from '@/components/reports/ReceivablesReportView';
import { SalesReportView } from '@/components/reports/SalesReportView';
import { ZonesReportView } from '@/components/reports/ZonesReportView';
import { ModuleTabs } from '@/components/shared/ModuleTabs';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { REPORT_TABS, type ReportTab } from '@/lib/reports/model';
import { getReportsData } from '@/lib/reports/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Reportes' };

/**
 * Reportes (Más) · M0 con tabs de módulo (`?tab=`, tope siete; Cortes vive
 * como vista de «Ingresos y egresos») con `reportes.ver`; los tabs de
 * finanzas solo existen con `reportes.ver_finanzas`. El periodo (mes en curso
 * por defecto, M12) vive en la URL (`?desde&hasta&preset`) y se resuelve
 * aquí. Como el cambio de tab es shallow (no vuelve al servidor), se cargan
 * todos los reportes visibles de una vez; lo que el rol no ve llega en null y
 * su panel no se arma.
 */
export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; preset?: string }>;
}) {
  const profile = await requirePagePermission('reportes.ver');
  const canSeeFinance = profile.permissions.includes('reportes.ver_finanzas');
  const params = await searchParams;

  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);
  const range = { from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset };

  const data = await getReportsData({ from: dateWindow.from, to: dateWindow.to }, canSeeFinance);

  const panels: Record<ReportTab, React.ReactNode> = {
    ventas: <SalesReportView sales={data.sales} range={range} />,
    clientes: (
      <CustomersReportView
        customers={data.customers}
        customerTypes={data.customerTypes}
        range={range}
      />
    ),
    productos: <ProductsReportView products={data.products} range={range} />,
    zonas: <ZonesReportView zones={data.zones} range={range} />,
    'por-cobrar': data.receivables && <ReceivablesReportView report={data.receivables} />,
    'ingresos-egresos': data.incomeExpense && (
      <IncomeExpenseReportView
        report={data.incomeExpense}
        closings={data.closings ?? []}
        range={range}
      />
    ),
    compras: data.purchases && <PurchasesReportView report={data.purchases} range={range} />,
  };

  return (
    <React.Suspense fallback={null}>
      <ModuleTabs
        tabs={REPORT_TABS.map((t) => ({
          value: t.value,
          label: t.label,
          visible: !t.finance || canSeeFinance,
        }))}
        panels={panels}
      />
    </React.Suspense>
  );
}
