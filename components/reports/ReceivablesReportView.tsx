'use client';

/**
 * Reportes › Cuentas por cobrar · tab M0 con toolbar M1 SIN periodo (es una
 * foto «Al día de hoy») y «Exportar CSV»; fila de `KpiTile` (por cobrar ·
 * vencido · clientes con adeudo), card nivel 3 «Antigüedad del saldo» como
 * lista rankeada en el orden fijo de los tramos (no por monto) y tabla M1 de
 * solo lectura por cliente. Solo lo vencido va en `danger-text`.
 */

import { CircleAlert, HandCoins, UsersRound, Wallet } from 'lucide-react';

import { countLabel } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import {
  ReportCard,
  ReportEmptyCard,
  ReportKpis,
  ReportPanel,
} from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { ReportToolbar } from '@/components/reports/ReportToolbar';
import { KpiTile } from '@/components/shared/DetailCard';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import {
  RECEIVABLE_BUCKET_LABEL,
  RECEIVABLE_BUCKETS,
  type ReceivablesReport,
} from '@/lib/reports/model';
import { cn } from '@/lib/utils';

type DebtorRow = ReceivablesReport['byCustomer'][number];

const GRID =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_120px_120px] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_128px_120px_120px_128px]';

function Overdue({ amount }: { amount: number }) {
  return amount > 0 ? (
    <span className="text-danger-text">{formatCurrency(amount)}</span>
  ) : (
    <span className="text-text-tertiary">—</span>
  );
}

const COLUMNS: ReportColumn<DebtorRow>[] = [
  {
    key: 'customer',
    header: 'Cliente',
    cell: (c) => (
      <ReportMainCell
        title={c.name}
        sub={
          <span className="tabular-nums md:hidden">
            {c.phone ?? 'Sin teléfono'}
            {c.overdue > 0 && (
              <span className="text-danger-text"> · vencido {formatCurrency(c.overdue)}</span>
            )}
          </span>
        }
      />
    ),
  },
  {
    key: 'phone',
    header: 'Teléfono',
    from: 'md',
    cell: (c) => <span className="block truncate tabular-nums">{c.phone ?? '—'}</span>,
  },
  {
    key: 'sales',
    header: 'Ventas con saldo',
    align: 'right',
    from: 'xl',
    cell: (c) => formatNumber(c.sales),
  },
  {
    key: 'balance',
    header: 'Saldo',
    align: 'right',
    cell: (c) => (
      <span className="text-text-primary font-semibold">{formatCurrency(c.balance)}</span>
    ),
  },
  {
    key: 'overdue',
    header: 'Vencido',
    align: 'right',
    from: 'md',
    cell: (c) => <Overdue amount={c.overdue} />,
  },
  {
    key: 'late',
    header: 'Atraso máximo',
    align: 'right',
    from: 'xl',
    cell: (c) =>
      c.maxDaysLate > 0 ? (
        countLabel(c.maxDaysLate, 'día', 'días')
      ) : (
        <span className="text-text-tertiary">Al corriente</span>
      ),
  },
];

export function ReceivablesReportView({ report }: { report: ReceivablesReport }) {
  const isEmpty = report.total <= 0 && report.byCustomer.length === 0;
  const openSales = report.buckets.reduce((sum, b) => sum + b.count, 0);

  return (
    <ReportPanel>
      <ReportToolbar report="por-cobrar" />

      {isEmpty ? (
        <ReportEmptyCard
          icon={<HandCoins size={24} strokeWidth={1.5} />}
          title="No hay nada por cobrar"
          description="Todas las ventas a crédito están liquidadas."
        />
      ) : (
        <>
          <ReportKpis className="sm:grid-cols-3 xl:grid-cols-3">
            <KpiTile
              label="Por cobrar"
              icon={Wallet}
              value={formatCurrency(report.total)}
              detail={countLabel(openSales, 'venta con saldo', 'ventas con saldo')}
            />
            <KpiTile
              label="Vencido"
              icon={CircleAlert}
              value={formatCurrency(report.overdue)}
              valueClassName={cn(report.overdue > 0 && 'text-danger-text')}
              detail={report.overdue > 0 ? 'Saldo fuera de su plazo' : 'Nada vencido'}
            />
            <KpiTile
              label="Clientes con adeudo"
              icon={UsersRound}
              value={formatNumber(report.customers)}
              detail="Con al menos una venta sin liquidar"
            />
          </ReportKpis>

          <ReportCard title="Antigüedad del saldo" subtitle="Saldo pendiente por días de atraso">
            <RankedBars
              aria-label="Antigüedad del saldo"
              items={RECEIVABLE_BUCKETS.map((key) => {
                const bucket = report.buckets.find((b) => b.key === key);
                return {
                  key,
                  label: RECEIVABLE_BUCKET_LABEL[key],
                  value: bucket?.total ?? 0,
                  display: formatCurrency(bucket?.total ?? 0),
                  sub: countLabel(bucket?.count ?? 0, 'venta', 'ventas'),
                };
              })}
            />
          </ReportCard>

          <ReportTable
            title="Saldo por cliente"
            subtitle="Ordenados por saldo; el atraso es el de su venta más vencida"
            grid={GRID}
            columns={COLUMNS}
            rows={report.byCustomer}
            rowKey={(c) => c.customerId}
            empty={{
              icon: <HandCoins size={24} strokeWidth={1.5} />,
              title: 'Sin clientes con adeudo',
            }}
            footer={
              <>
                <span>{countLabel(report.byCustomer.length, 'cliente', 'clientes')}</span>
                <span className="tabular-nums">Por cobrar {formatCurrency(report.total)}</span>
              </>
            }
          />
        </>
      )}
    </ReportPanel>
  );
}
