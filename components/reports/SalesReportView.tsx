'use client';

/**
 * Reportes › Ventas · M5 compacto dentro de un tab M0: toolbar M1 (periodo
 * M12 + «Exportar CSV»), fila de `KpiTile`, card «Ventas por día» (barras de
 * una serie) y card «Por forma de pago» (lista rankeada). Las canceladas no
 * suman y se avisan en una nota terciaria.
 */

import { BarChart3, CircleDollarSign, HandCoins, Receipt, Ticket } from 'lucide-react';

import { countLabel, percentOf } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import { ReportBarChart, type ReportSeries } from '@/components/reports/ReportBarChart';
import {
  ReportCard,
  ReportCardEmpty,
  ReportEmptyCard,
  ReportKpis,
  ReportPanel,
} from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { ReportToolbar } from '@/components/reports/ReportToolbar';
import { SERIES_INCOME } from '@/components/reports/series';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { KpiTile } from '@/components/shared/DetailCard';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import { SALE_PAYMENT_METHOD_LABEL } from '@/lib/quotes/model';
import type { SalesSummary } from '@/lib/reports/model';

const SERIES: ReportSeries[] = [{ key: 'total', label: 'Ventas', colorVar: SERIES_INCOME }];

type SalesDay = SalesSummary['byDay'][number];

const DAY_COLUMNS: ReportColumn<SalesDay>[] = [
  {
    key: 'date',
    header: 'Fecha',
    cell: (d) => (
      <ReportMainCell
        title={<span className="tabular-nums">{formatDate(d.date)}</span>}
        sub={<span className="md:hidden">{countLabel(d.count, 'venta', 'ventas')}</span>}
      />
    ),
  },
  {
    key: 'count',
    header: 'Ventas',
    align: 'right',
    from: 'md',
    cell: (d) => formatNumber(d.count),
  },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    cell: (d) => <span className="text-text-primary font-semibold">{formatCurrency(d.total)}</span>,
  },
];

export function SalesReportView({ sales, range }: { sales: SalesSummary; range: DateRangeValue }) {
  const isEmpty = sales.count === 0 && sales.cancelledCount === 0;

  return (
    <ReportPanel>
      <ReportToolbar report="ventas" range={range} />

      {isEmpty ? (
        <ReportEmptyCard
          icon={<BarChart3 size={24} strokeWidth={1.5} />}
          title="Sin ventas en este periodo"
          description="Prueba con otro periodo; aquí se resumen las ventas que no están canceladas."
        />
      ) : (
        <>
          <ReportKpis>
            <KpiTile
              label="Total vendido"
              icon={CircleDollarSign}
              value={formatCurrency(sales.total)}
              detail="Contado y crédito del periodo"
            />
            <KpiTile
              label="Ventas"
              icon={Receipt}
              value={formatNumber(sales.count)}
              detail={countLabel(sales.byDay.length, 'día con venta', 'días con venta')}
            />
            <KpiTile
              label="Ticket promedio"
              icon={Ticket}
              value={formatCurrency(sales.avgTicket)}
              detail="Total vendido entre número de ventas"
            />
            <KpiTile
              label="A crédito"
              icon={HandCoins}
              value={formatCurrency(sales.creditTotal)}
              detail={`de contado ${formatCurrency(sales.cashTotal)}`}
            />
          </ReportKpis>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ReportCard title="Ventas por día" subtitle="Total vendido cada día del periodo">
              <ReportBarChart data={sales.byDay} xKey="date" series={SERIES} />
            </ReportCard>

            <ReportCard title="Por forma de pago" subtitle="Cómo se pactó cada venta">
              {sales.byMethod.length === 0 ? (
                <ReportCardEmpty>Sin ventas que desglosar.</ReportCardEmpty>
              ) : (
                <RankedBars
                  aria-label="Ventas por forma de pago"
                  items={sales.byMethod.map((m) => ({
                    key: m.method,
                    label: SALE_PAYMENT_METHOD_LABEL[m.method] ?? m.method,
                    value: m.total,
                    display: formatCurrency(m.total),
                    sub: `${countLabel(m.count, 'venta', 'ventas')} · ${percentOf(m.total, sales.total)}`,
                  }))}
                />
              )}
            </ReportCard>
          </div>

          <ReportTable
            title="Detalle por día"
            subtitle="Los mismos valores de la gráfica, día por día"
            grid="grid-cols-[minmax(0,1fr)_120px] md:grid-cols-[minmax(0,1fr)_120px_140px]"
            columns={DAY_COLUMNS}
            rows={[...sales.byDay].reverse()}
            rowKey={(d) => d.date}
            footer={
              <>
                <span>{countLabel(sales.byDay.length, 'día con venta', 'días con venta')}</span>
                <span className="tabular-nums">Total {formatCurrency(sales.total)}</span>
              </>
            }
            empty={{
              icon: <BarChart3 size={24} strokeWidth={1.5} />,
              title: 'Sin ventas en el periodo',
            }}
          />

          {sales.cancelledCount > 0 && (
            <p className="text-text-tertiary text-xs tabular-nums">
              {countLabel(sales.cancelledCount, 'cancelada', 'canceladas')} por{' '}
              {formatCurrency(sales.cancelledTotal)} no{' '}
              {sales.cancelledCount === 1 ? 'suma' : 'suman'}.
            </p>
          )}
        </>
      )}
    </ReportPanel>
  );
}
