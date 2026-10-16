'use client';

/**
 * Reportes › Compras · tab M0 con toolbar M1 (periodo M12 + «Exportar CSV»),
 * fila de `KpiTile` (total comprado · compras), card nivel 3 con la lista
 * rankeada por proveedor y tabla M1 de solo lectura por producto (cantidad en
 * unidad base).
 */

import { CircleDollarSign, Package, ShoppingCart } from 'lucide-react';

import { countLabel } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import {
  ReportCard,
  ReportCardEmpty,
  ReportEmptyCard,
  ReportKpis,
  ReportPanel,
} from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { ReportToolbar } from '@/components/reports/ReportToolbar';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { KpiTile } from '@/components/shared/DetailCard';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import type { PurchasesReport } from '@/lib/reports/model';

type ProductRow = PurchasesReport['byProduct'][number];

const GRID = 'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.6fr)_160px_128px]';

function quantity(p: ProductRow): string {
  return `${formatNumber(p.qtyBase)} ${unitLabel(p.baseUnit, p.qtyBase)}`;
}

const COLUMNS: ReportColumn<ProductRow>[] = [
  {
    key: 'product',
    header: 'Producto',
    cell: (p) => (
      <ReportMainCell
        title={p.product}
        sub={<span className="tabular-nums md:hidden">{quantity(p)}</span>}
      />
    ),
  },
  { key: 'qty', header: 'Cantidad', align: 'right', from: 'md', cell: (p) => quantity(p) },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    cell: (p) => <span className="text-text-primary font-semibold">{formatCurrency(p.total)}</span>,
  },
];

export function PurchasesReportView({
  report,
  range,
}: {
  report: PurchasesReport;
  range: DateRangeValue;
}) {
  return (
    <ReportPanel>
      <ReportToolbar report="compras" range={range} />

      {report.count === 0 ? (
        <ReportEmptyCard
          icon={<ShoppingCart size={24} strokeWidth={1.5} />}
          title="Sin compras en este periodo"
          description="Prueba con otro periodo."
        />
      ) : (
        <>
          <ReportKpis>
            <KpiTile
              label="Total comprado"
              icon={CircleDollarSign}
              value={formatCurrency(report.total)}
              detail="Suma de las compras del periodo"
            />
            <KpiTile
              label="Compras"
              icon={ShoppingCart}
              value={formatNumber(report.count)}
              detail={`a ${countLabel(report.bySupplier.length, 'proveedor', 'proveedores')}`}
            />
          </ReportKpis>

          <ReportCard title="Compras por proveedor" subtitle="Total comprado en el periodo">
            {report.bySupplier.length === 0 ? (
              <ReportCardEmpty>Sin proveedores que desglosar.</ReportCardEmpty>
            ) : (
              <RankedBars
                numbered
                aria-label="Compras por proveedor"
                items={report.bySupplier.map((s) => ({
                  key: s.supplierId,
                  label: s.supplier,
                  value: s.total,
                  display: formatCurrency(s.total),
                  sub: countLabel(s.count, 'compra', 'compras'),
                }))}
              />
            )}
          </ReportCard>

          <ReportTable
            title="Compras por producto"
            subtitle="Cantidad recibida en unidad base y lo que costó"
            grid={GRID}
            columns={COLUMNS}
            rows={report.byProduct}
            rowKey={(p) => `${p.product}·${p.baseUnit}`}
            empty={{
              icon: <Package size={24} strokeWidth={1.5} />,
              title: 'Sin productos comprados',
            }}
            footer={
              <>
                <span>{countLabel(report.byProduct.length, 'producto', 'productos')}</span>
                <span className="tabular-nums">
                  Total del periodo {formatCurrency(report.total)}
                </span>
              </>
            }
          />
        </>
      )}
    </ReportPanel>
  );
}
