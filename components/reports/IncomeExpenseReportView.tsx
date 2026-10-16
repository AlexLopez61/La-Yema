'use client';

/**
 * Reportes › Ingresos y egresos · tab M0 con toolbar M1 (periodo M12 +
 * `SegmentedControl` switch Flujo · Cortes en `?vista=`, shallow + «Exportar
 * CSV», que en Cortes descarga `cortes`). Cortes vive aquí como vista porque
 * el módulo ya llegó al tope de siete tabs (M0).
 *
 *  - Flujo (M5 compacto): `KpiTile` de ingresos, egresos y utilidad estimada
 *    (roja solo si es negativa), barras agrupadas de DOS series con leyenda y
 *    dos cards lado a lado con la lista rankeada por categoría.
 *  - Cortes (M1 de solo lectura): esperado contra contado; la diferencia va
 *    en `danger-text` solo si falta dinero y «Cuadró» si es cero.
 */

import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined, Scale, WalletCards } from 'lucide-react';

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
import { SERIES_EXPENSE, SERIES_INCOME } from '@/components/reports/series';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { KpiTile, SignedAmount } from '@/components/shared/DetailCard';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { CashClosingReportRow, CategoryTotal, IncomeExpenseReport } from '@/lib/reports/model';

type Vista = 'flujo' | 'cortes';

const VISTA_OPTIONS: SegmentedOption<Vista>[] = [
  { value: 'flujo', label: 'Flujo' },
  { value: 'cortes', label: 'Cortes' },
];

const SERIES: ReportSeries[] = [
  { key: 'income', label: 'Ingresos', colorVar: SERIES_INCOME },
  { key: 'expense', label: 'Egresos', colorVar: SERIES_EXPENSE },
];

type FlowDay = IncomeExpenseReport['byDay'][number];

const DAY_COLUMNS: ReportColumn<FlowDay>[] = [
  {
    key: 'date',
    header: 'Fecha',
    cell: (d) => (
      <ReportMainCell
        title={<span className="tabular-nums">{formatDate(d.date)}</span>}
        sub={
          <span className="tabular-nums md:hidden">
            entró {formatCurrency(d.income)} · salió {formatCurrency(d.expense)}
          </span>
        }
      />
    ),
  },
  {
    key: 'income',
    header: 'Ingresos',
    align: 'right',
    from: 'md',
    cell: (d) => formatCurrency(d.income),
  },
  {
    key: 'expense',
    header: 'Egresos',
    align: 'right',
    from: 'md',
    cell: (d) => formatCurrency(d.expense),
  },
  {
    key: 'net',
    header: 'Diferencia',
    align: 'right',
    cell: (d) => <SignedAmount value={d.income - d.expense} className="font-semibold" />,
  },
];

const CLOSINGS_GRID =
  'grid-cols-[minmax(0,1fr)_120px] md:grid-cols-[96px_minmax(0,1fr)_120px_120px_120px] xl:grid-cols-[96px_minmax(0,1fr)_120px_120px_120px_minmax(0,1fr)]';

function Difference({ value }: { value: number }) {
  return value === 0 ? (
    <span className="text-text-secondary">Cuadró</span>
  ) : (
    <SignedAmount value={value} showPlus className="font-semibold" />
  );
}

const CLOSINGS_COLUMNS: ReportColumn<CashClosingReportRow>[] = [
  {
    key: 'folio',
    header: 'Folio',
    from: 'md',
    cell: (c) => <span className="tabular-nums text-xs">{c.folio}</span>,
  },
  {
    key: 'date',
    header: 'Fecha',
    cell: (c) => (
      <ReportMainCell
        title={<span className="tabular-nums">{formatDate(c.date)}</span>}
        sub={
          <span className="tabular-nums md:hidden">
            <span className="tabular-nums">{c.folio}</span> · contado{' '}
            {formatCurrency(c.countedCash)}
          </span>
        }
      />
    ),
  },
  {
    key: 'expected',
    header: 'Esperado',
    align: 'right',
    from: 'md',
    cell: (c) => formatCurrency(c.expectedCash),
  },
  {
    key: 'counted',
    header: 'Contado',
    align: 'right',
    from: 'md',
    cell: (c) => (
      <span className="text-text-primary font-semibold">{formatCurrency(c.countedCash)}</span>
    ),
  },
  {
    key: 'difference',
    header: 'Diferencia',
    align: 'right',
    cell: (c) => <Difference value={c.difference} />,
  },
  {
    key: 'closedBy',
    header: 'Cerró',
    from: 'xl',
    cell: (c) => <span className="block truncate">{c.closedBy ?? 'Sistema'}</span>,
  },
];

function categoryItems(categories: CategoryTotal[], total: number) {
  return categories.map((c) => ({
    key: c.category,
    label: c.category,
    value: c.total,
    display: formatCurrency(c.total),
    sub: `${countLabel(c.count, 'movimiento', 'movimientos')} · ${percentOf(c.total, total)}`,
  }));
}

export function IncomeExpenseReportView({
  report,
  closings,
  range,
}: {
  report: IncomeExpenseReport;
  closings: CashClosingReportRow[];
  range: DateRangeValue;
}) {
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const vista: Vista = vistaParam === 'cortes' ? 'cortes' : 'flujo';

  const isFlowEmpty =
    report.incomeTotal === 0 && report.expenseTotal === 0 && report.byDay.length === 0;
  const differenceTotal = closings.reduce((sum, c) => sum + c.difference, 0);

  return (
    <ReportPanel>
      <ReportToolbar report={vista === 'cortes' ? 'cortes' : 'ingresos-egresos'} range={range}>
        <SegmentedControl
          variant="switch"
          className="w-auto"
          aria-label="Vista"
          options={VISTA_OPTIONS}
          value={vista}
          onChange={(v) => setVistaParam(v === 'flujo' ? null : v)}
        />
      </ReportToolbar>

      {vista === 'cortes' ? (
        <ReportTable
          key="cortes"
          title="Cortes de caja"
          subtitle="Efectivo esperado contra contado en cada cierre del periodo"
          grid={CLOSINGS_GRID}
          columns={CLOSINGS_COLUMNS}
          rows={closings}
          rowKey={(c) => c.id}
          empty={{
            icon: <WalletCards size={24} strokeWidth={1.5} />,
            title: 'Sin cortes en este periodo',
            description: 'Prueba con otro periodo; los cortes se cierran en Caja.',
          }}
          footer={
            <>
              <span>{countLabel(closings.length, 'corte', 'cortes')}</span>
              {closings.length > 0 && (
                <span className="tabular-nums">
                  Diferencia acumulada{' '}
                  {differenceTotal === 0 ? (
                    'en ceros'
                  ) : (
                    <span className={differenceTotal < 0 ? 'text-danger-text' : undefined}>
                      {differenceTotal < 0 ? '−' : '+'}
                      {formatCurrency(Math.abs(differenceTotal))}
                    </span>
                  )}
                </span>
              )}
            </>
          }
        />
      ) : isFlowEmpty ? (
        <ReportEmptyCard
          icon={<ChartNoAxesCombined size={24} strokeWidth={1.5} />}
          title="Sin ingresos ni egresos en este periodo"
          description="Prueba con otro periodo; los movimientos anulados no cuentan."
        />
      ) : (
        <>
          <ReportKpis className="sm:grid-cols-3 xl:grid-cols-3">
            <KpiTile
              label="Ingresos"
              icon={ArrowDownLeft}
              value={formatCurrency(report.incomeTotal)}
              detail="Ventas, abonos y otros ingresos"
            />
            <KpiTile
              label="Egresos"
              icon={ArrowUpRight}
              value={formatCurrency(report.expenseTotal)}
              detail="Compras, gastos, merma y devoluciones"
            />
            <KpiTile
              label="Utilidad estimada"
              icon={Scale}
              value={<SignedAmount value={report.profit} />}
              detail="Ingresos − egresos del periodo"
            />
          </ReportKpis>

          <ReportCard
            title="Ingresos y egresos por día"
            subtitle="Lo que entró y lo que salió cada día del periodo"
          >
            <ReportBarChart data={report.byDay} xKey="date" series={SERIES} />
          </ReportCard>

          <ReportTable
            title="Detalle por día"
            subtitle="Los mismos valores de la gráfica, día por día"
            grid="grid-cols-[minmax(0,1fr)_120px] md:grid-cols-[minmax(0,1fr)_130px_130px_130px]"
            columns={DAY_COLUMNS}
            rows={[...report.byDay].reverse()}
            rowKey={(d) => d.date}
            footer={
              <>
                <span>
                  {report.byDay.length === 1 ? '1 día' : `${report.byDay.length} días`} con
                  movimiento
                </span>
                <span className="tabular-nums">
                  Utilidad estimada <SignedAmount value={report.profit} className="font-semibold" />
                </span>
              </>
            }
            empty={{
              icon: <ChartNoAxesCombined size={24} strokeWidth={1.5} />,
              title: 'Sin movimientos en el periodo',
            }}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <ReportCard title="Ingresos por categoría" subtitle="De mayor a menor">
              {report.incomeByCategory.length === 0 ? (
                <ReportCardEmpty>Sin ingresos en el periodo.</ReportCardEmpty>
              ) : (
                <RankedBars
                  numbered
                  aria-label="Ingresos por categoría"
                  items={categoryItems(report.incomeByCategory, report.incomeTotal)}
                />
              )}
            </ReportCard>
            <ReportCard title="Egresos por categoría" subtitle="De mayor a menor">
              {report.expenseByCategory.length === 0 ? (
                <ReportCardEmpty>Sin egresos en el periodo.</ReportCardEmpty>
              ) : (
                <RankedBars
                  numbered
                  aria-label="Egresos por categoría"
                  items={categoryItems(report.expenseByCategory, report.expenseTotal)}
                />
              )}
            </ReportCard>
          </div>
        </>
      )}
    </ReportPanel>
  );
}
