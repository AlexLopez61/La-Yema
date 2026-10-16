'use client';

/**
 * Reportes › Clientes › Por tipo: fila de `KpiTile` con el destacado «Tipo que
 * más compra», card nivel 3 con la lista rankeada y tabla M1 de solo lectura.
 * La venta no guarda el tipo: se agrupa por el tipo que el cliente tiene hoy.
 */

import { Tags, Trophy, UsersRound } from 'lucide-react';

import { countLabel, percentOf } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import { ReportCard, ReportEmptyCard, ReportKpis } from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { KpiTile } from '@/components/shared/DetailCard';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import type { CustomerTypeSales } from '@/lib/reports/model';

const GRID = 'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.6fr)_96px_96px_128px_72px]';

type TypeRow = CustomerTypeSales & { share: string };

const COLUMNS: ReportColumn<TypeRow>[] = [
  {
    key: 'type',
    header: 'Tipo de cliente',
    cell: (t) => (
      <ReportMainCell
        title={t.customerType}
        sub={
          <span className="tabular-nums md:hidden">
            {countLabel(t.sales, 'venta', 'ventas')} ·{' '}
            {countLabel(t.customers, 'cliente', 'clientes')} · {t.share}
          </span>
        }
      />
    ),
  },
  {
    key: 'sales',
    header: 'Ventas',
    align: 'right',
    from: 'md',
    cell: (t) => formatNumber(t.sales),
  },
  {
    key: 'customers',
    header: 'Clientes',
    align: 'right',
    from: 'md',
    cell: (t) => formatNumber(t.customers),
  },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    cell: (t) => <span className="text-text-primary font-semibold">{formatCurrency(t.total)}</span>,
  },
  { key: 'share', header: '% del total', align: 'right', from: 'md', cell: (t) => t.share },
];

export function CustomerTypesReport({ types }: { types: CustomerTypeSales[] }) {
  const total = types.reduce((sum, t) => sum + t.total, 0);
  const customers = types.reduce((sum, t) => sum + t.customers, 0);
  const rows: TypeRow[] = types.map((t) => ({ ...t, share: percentOf(t.total, total) }));
  // Llega ordenado por total: el primero es el tipo que más compra.
  const top = rows[0];

  if (!top) {
    return (
      <ReportEmptyCard
        icon={<Tags size={24} strokeWidth={1.5} />}
        title="Sin ventas por tipo de cliente en este periodo"
        description="Prueba con otro periodo."
      />
    );
  }

  return (
    <>
      <ReportKpis>
        <KpiTile
          className="min-w-0 sm:col-span-2"
          label="Tipo que más compra"
          icon={Trophy}
          value={top.customerType}
          valueClassName="truncate"
          detail={
            <span className="tabular-nums">
              {formatCurrency(top.total)} · {top.share} del total
            </span>
          }
        />
        <KpiTile
          label="Tipos con venta"
          icon={Tags}
          value={formatNumber(types.length)}
          detail={`Total vendido ${formatCurrency(total)}`}
        />
        <KpiTile
          label="Clientes atendidos"
          icon={UsersRound}
          value={formatNumber(customers)}
          detail="Con al menos una venta en el periodo"
        />
      </ReportKpis>

      <ReportCard title="Ventas por tipo de cliente" subtitle="Total vendido en el periodo">
        <RankedBars
          numbered
          aria-label="Ventas por tipo de cliente"
          items={rows.map((t) => ({
            key: t.customerTypeId,
            label: t.customerType,
            value: t.total,
            display: formatCurrency(t.total),
            sub: `${countLabel(t.sales, 'venta', 'ventas')} · ${t.share}`,
          }))}
        />
      </ReportCard>

      <ReportTable
        title="Detalle por tipo de cliente"
        subtitle="Ventas, clientes distintos y participación de cada tipo (con el tipo que tiene hoy)"
        grid={GRID}
        columns={COLUMNS}
        rows={rows}
        rowKey={(t) => t.customerTypeId}
        empty={{ icon: <Tags size={24} strokeWidth={1.5} />, title: 'Sin ventas por tipo' }}
        footer={
          <>
            <span>{countLabel(types.length, 'tipo', 'tipos')}</span>
            <span className="tabular-nums">Total del periodo {formatCurrency(total)}</span>
          </>
        }
      />
    </>
  );
}
