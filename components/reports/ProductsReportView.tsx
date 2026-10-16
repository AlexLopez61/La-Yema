'use client';

/**
 * Reportes › Productos · tab M0 con toolbar M1 (periodo M12 + «Exportar
 * CSV»), card nivel 3 con la lista rankeada de los diez productos más
 * vendidos y tabla M1 de solo lectura. La cantidad va en unidad base; el total
 * ya trae su parte del descuento global, así que cuadra con lo vendido.
 */

import { Package } from 'lucide-react';

import { countLabel } from '@/components/reports/format';
import { RankedBars } from '@/components/reports/RankedBars';
import { ReportCard, ReportEmptyCard, ReportPanel } from '@/components/reports/ReportPanel';
import { ReportMainCell, ReportTable, type ReportColumn } from '@/components/reports/ReportTable';
import { ReportToolbar } from '@/components/reports/ReportToolbar';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import type { TopProduct } from '@/lib/reports/model';

const TOP = 10;

const GRID = 'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.6fr)_160px_96px_128px]';

function quantity(p: { qtyBase: number; baseUnit: string }): string {
  return `${formatNumber(p.qtyBase)} ${unitLabel(p.baseUnit, p.qtyBase)}`;
}

const COLUMNS: ReportColumn<TopProduct>[] = [
  {
    key: 'product',
    header: 'Producto',
    cell: (p) => (
      <ReportMainCell
        title={p.product}
        sub={
          <span className="tabular-nums md:hidden">
            {quantity(p)} · {countLabel(p.sales, 'venta', 'ventas')}
          </span>
        }
      />
    ),
  },
  { key: 'qty', header: 'Cantidad', align: 'right', from: 'md', cell: (p) => quantity(p) },
  {
    key: 'sales',
    header: 'Ventas',
    align: 'right',
    from: 'md',
    cell: (p) => formatNumber(p.sales),
  },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    cell: (p) => <span className="text-text-primary font-semibold">{formatCurrency(p.total)}</span>,
  },
];

export function ProductsReportView({
  products,
  range,
}: {
  products: TopProduct[];
  range: DateRangeValue;
}) {
  const total = products.reduce((sum, p) => sum + p.total, 0);

  return (
    <ReportPanel>
      <ReportToolbar report="productos" range={range} />

      {products.length === 0 ? (
        <ReportEmptyCard
          icon={<Package size={24} strokeWidth={1.5} />}
          title="Sin productos vendidos en este periodo"
          description="Prueba con otro periodo."
        />
      ) : (
        <>
          <ReportCard
            title="Productos más vendidos"
            subtitle={
              products.length > TOP
                ? `Los ${TOP} primeros por total vendido en el periodo`
                : 'Por total vendido en el periodo'
            }
          >
            <RankedBars
              numbered
              aria-label="Productos más vendidos"
              items={products.slice(0, TOP).map((p) => ({
                key: p.productId,
                label: p.product,
                value: p.total,
                display: formatCurrency(p.total),
                sub: quantity(p),
              }))}
            />
          </ReportCard>

          <ReportTable
            title="Ventas por producto"
            subtitle="Cantidad en unidad base; el total incluye su parte del descuento global"
            grid={GRID}
            columns={COLUMNS}
            rows={products}
            rowKey={(p) => p.productId}
            empty={{
              icon: <Package size={24} strokeWidth={1.5} />,
              title: 'Sin productos vendidos',
            }}
            footer={
              <>
                <span>{countLabel(products.length, 'producto', 'productos')}</span>
                <span className="tabular-nums">
                  Total de estos productos {formatCurrency(total)}
                </span>
              </>
            }
          />
        </>
      )}
    </ReportPanel>
  );
}
