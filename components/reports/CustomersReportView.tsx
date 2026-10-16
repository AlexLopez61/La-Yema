'use client';

/**
 * Reportes › Clientes · tab M0 con toolbar M1 (periodo M12 + «Exportar CSV»),
 * card nivel 3 con la lista rankeada de los diez que más compran y tabla M1
 * de solo lectura con todos los clientes del reporte. El saldo a crédito es el
 * de hoy (no del periodo) y va neutro: es deuda del cliente, no un negativo.
 * `SegmentedControl` Por cliente · Por tipo en `?vista=tipos` (shallow; el CSV
 * sigue a la vista), como Flujo · Cortes en Ingresos y egresos.
 */

import { UsersRound } from 'lucide-react';

import { CustomerTypesReport } from '@/components/reports/CustomerTypesReport';
import { countLabel } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import { ReportCard, ReportEmptyCard, ReportPanel } from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { ReportToolbar } from '@/components/reports/ReportToolbar';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import type { CustomerTypeSales, TopCustomer } from '@/lib/reports/model';

const TOP = 10;

type Vista = 'clientes' | 'tipos';

const VISTA_OPTIONS: SegmentedOption<Vista>[] = [
  { value: 'clientes', label: 'Por cliente' },
  { value: 'tipos', label: 'Por tipo' },
];

const GRID =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[88px_minmax(0,1.6fr)_minmax(0,1fr)_120px_120px] xl:grid-cols-[88px_minmax(0,1.6fr)_minmax(0,1fr)_80px_120px_120px]';

const COLUMNS: ReportColumn<TopCustomer>[] = [
  {
    key: 'folio',
    header: 'Folio',
    from: 'md',
    cell: (c) => <span className="tabular-nums text-xs">{c.folio}</span>,
  },
  {
    key: 'customer',
    header: 'Cliente',
    cell: (c) => (
      <ReportMainCell
        title={c.name}
        sub={
          <span className="md:hidden">
            <span className="tabular-nums">{c.folio}</span> · {c.zone ?? 'Sin zona'} ·{' '}
            {countLabel(c.sales, 'venta', 'ventas')}
          </span>
        }
      />
    ),
  },
  {
    key: 'zone',
    header: 'Zona',
    from: 'md',
    cell: (c) => <span className="block truncate">{c.zone ?? 'Sin zona'}</span>,
  },
  {
    key: 'sales',
    header: 'Ventas',
    align: 'right',
    from: 'xl',
    cell: (c) => formatNumber(c.sales),
  },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    cell: (c) => <span className="text-text-primary font-semibold">{formatCurrency(c.total)}</span>,
  },
  {
    key: 'balance',
    header: 'Saldo a crédito hoy',
    align: 'right',
    from: 'md',
    cell: (c) => formatCurrency(c.balance),
  },
];

export function CustomersReportView({
  customers,
  customerTypes,
  range,
}: {
  customers: TopCustomer[];
  customerTypes: CustomerTypeSales[];
  range: DateRangeValue;
}) {
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const vista: Vista = vistaParam === 'tipos' ? 'tipos' : 'clientes';
  const total = customers.reduce((sum, c) => sum + c.total, 0);

  return (
    <ReportPanel>
      <ReportToolbar report={vista === 'tipos' ? 'tipos-de-cliente' : 'clientes'} range={range}>
        <SegmentedControl
          variant="switch"
          className="w-auto"
          aria-label="Vista"
          options={VISTA_OPTIONS}
          value={vista}
          onChange={(v) => setVistaParam(v === 'clientes' ? null : v)}
        />
      </ReportToolbar>

      {vista === 'tipos' ? (
        <CustomerTypesReport types={customerTypes} />
      ) : customers.length === 0 ? (
        <ReportEmptyCard
          icon={<UsersRound size={24} strokeWidth={1.5} />}
          title="Sin clientes con ventas en este periodo"
          description="Prueba con otro periodo."
        />
      ) : (
        <>
          <ReportCard
            title="Clientes que más compran"
            subtitle={
              customers.length > TOP
                ? `Los ${TOP} primeros por total vendido en el periodo`
                : 'Por total vendido en el periodo'
            }
          >
            <RankedBars
              numbered
              aria-label="Clientes que más compran"
              items={customers.slice(0, TOP).map((c) => ({
                key: c.customerId,
                label: c.name,
                value: c.total,
                display: formatCurrency(c.total),
                sub: countLabel(c.sales, 'venta', 'ventas'),
              }))}
            />
          </ReportCard>

          <ReportTable
            title="Ventas por cliente"
            subtitle="Ordenados por total vendido; el saldo a crédito es el de hoy"
            grid={GRID}
            columns={COLUMNS}
            rows={customers}
            rowKey={(c) => c.customerId}
            empty={{
              icon: <UsersRound size={24} strokeWidth={1.5} />,
              title: 'Sin clientes con ventas',
            }}
            footer={
              <>
                <span>{countLabel(customers.length, 'cliente', 'clientes')}</span>
                <span className="tabular-nums">
                  Total de estos clientes {formatCurrency(total)}
                </span>
              </>
            }
          />
        </>
      )}
    </ReportPanel>
  );
}
