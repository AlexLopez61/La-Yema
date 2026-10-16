'use client';

/**
 * Reportes › Zonas · tab M0 con toolbar M1 (periodo M12 + «Exportar CSV»),
 * fila de `KpiTile` con el destacado «Zona de mayor venta» (nombre, total y %
 * del total), card nivel 3 con la lista rankeada por zona y tabla M1 de solo
 * lectura. La zona es la que la venta copió del cliente al registrarse.
 */

import { MapPin, MapPinned, Trophy, UsersRound } from 'lucide-react';

import { countLabel, percentOf } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import {
  ReportCard,
  ReportEmptyCard,
  ReportKpis,
  ReportPanel,
} from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { ReportToolbar } from '@/components/reports/ReportToolbar';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { KpiTile } from '@/components/shared/DetailCard';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import type { ZoneSales } from '@/lib/reports/model';

const GRID = 'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.6fr)_96px_96px_128px_72px]';

type ZoneRow = ZoneSales & { share: string };

const COLUMNS: ReportColumn<ZoneRow>[] = [
  {
    key: 'zone',
    header: 'Zona',
    cell: (z) => (
      <ReportMainCell
        title={z.zone}
        sub={
          <span className="tabular-nums md:hidden">
            {countLabel(z.sales, 'venta', 'ventas')} ·{' '}
            {countLabel(z.customers, 'cliente', 'clientes')} · {z.share}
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
    cell: (z) => formatNumber(z.sales),
  },
  {
    key: 'customers',
    header: 'Clientes',
    align: 'right',
    from: 'md',
    cell: (z) => formatNumber(z.customers),
  },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    cell: (z) => <span className="text-text-primary font-semibold">{formatCurrency(z.total)}</span>,
  },
  { key: 'share', header: '% del total', align: 'right', from: 'md', cell: (z) => z.share },
];

export function ZonesReportView({ zones, range }: { zones: ZoneSales[]; range: DateRangeValue }) {
  const total = zones.reduce((sum, z) => sum + z.total, 0);
  const customers = zones.reduce((sum, z) => sum + z.customers, 0);
  const rows: ZoneRow[] = zones.map((z) => ({ ...z, share: percentOf(z.total, total) }));
  // Llega ordenado por total: la primera es la zona de mayor venta.
  const top = rows[0];

  return (
    <ReportPanel>
      <ReportToolbar report="zonas" range={range} />

      {!top ? (
        <ReportEmptyCard
          icon={<MapPinned size={24} strokeWidth={1.5} />}
          title="Sin ventas por zona en este periodo"
          description="Prueba con otro periodo."
        />
      ) : (
        <>
          <ReportKpis>
            <KpiTile
              className="min-w-0 sm:col-span-2"
              label="Zona de mayor venta"
              icon={Trophy}
              value={top.zone}
              valueClassName="truncate"
              detail={
                <span className="tabular-nums">
                  {formatCurrency(top.total)} · {top.share} del total
                </span>
              }
            />
            <KpiTile
              label="Zonas con venta"
              icon={MapPin}
              value={formatNumber(zones.length)}
              detail={`Total vendido ${formatCurrency(total)}`}
            />
            <KpiTile
              label="Clientes atendidos"
              icon={UsersRound}
              value={formatNumber(customers)}
              detail="Con al menos una venta en el periodo"
            />
          </ReportKpis>

          <ReportCard title="Ventas por zona" subtitle="Total vendido en el periodo">
            <RankedBars
              numbered
              aria-label="Ventas por zona"
              items={rows.map((z) => ({
                key: z.zoneId ?? 'sin-zona',
                label: z.zone,
                value: z.total,
                display: formatCurrency(z.total),
                sub: `${countLabel(z.sales, 'venta', 'ventas')} · ${z.share}`,
              }))}
            />
          </ReportCard>

          <ReportTable
            title="Detalle por zona"
            subtitle="Ventas, clientes distintos y participación de cada zona"
            grid={GRID}
            columns={COLUMNS}
            rows={rows}
            rowKey={(z) => z.zoneId ?? 'sin-zona'}
            empty={{
              icon: <MapPinned size={24} strokeWidth={1.5} />,
              title: 'Sin ventas por zona',
            }}
            footer={
              <>
                <span>{countLabel(zones.length, 'zona', 'zonas')}</span>
                <span className="tabular-nums">Total del periodo {formatCurrency(total)}</span>
              </>
            }
          />
        </>
      )}
    </ReportPanel>
  );
}
