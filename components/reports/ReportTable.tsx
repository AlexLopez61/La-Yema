/**
 * Reportes · tabla M1 dentro de una card nivel 3: `DetailCardHeader` +
 * encabezado `TABLE_HEAD_CLASS` + filas `tableRowClass(false, zebra)` + pie
 * `TableFooter`. Las filas son de solo lectura (sin ficha que abrir), por eso
 * van compactas (`min-h-12`) y sin `cursor-pointer`. Las columnas secundarias
 * se ocultan por breakpoint (`from`) para que a 390 px nunca haya scroll
 * horizontal; lo que se oculta baja a la sublínea de la celda principal
 * (`ReportMainCell`). El vacío ocupa el cuerpo de la card (M11).
 */

import * as React from 'react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { REPORT_ENTER_CLASS } from '@/components/reports/ReportPanel';
import { DetailCard, DetailCardHeader } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { cn } from '@/lib/utils';

export type ReportColumn<T> = {
  key: string;
  header: string;
  align?: 'left' | 'right';
  /** Breakpoint desde el que la columna se ve; sin `from` se ve siempre. */
  from?: 'md' | 'xl';
  cell: (row: T) => React.ReactNode;
};

const FROM_CLASS = { md: 'hidden md:block', xl: 'hidden xl:block' } as const;

/** Celda principal: nombre `font-semibold` + sublínea terciaria. */
export function ReportMainCell({ title, sub }: { title: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <span className="block min-w-0 py-2">
      <span className="text-text-primary block truncate text-sm font-semibold">{title}</span>
      {sub && <span className="text-text-tertiary block truncate text-xs">{sub}</span>}
    </span>
  );
}

export function ReportTable<T>({
  title,
  subtitle,
  grid,
  columns,
  rows,
  rowKey,
  footer,
  empty,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** Clases `grid-cols-*` por breakpoint, las mismas para encabezado y filas. */
  grid: string;
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Contenido del `TableFooter` (conteo a la izquierda, total a la derecha). */
  footer?: React.ReactNode;
  empty: { icon: React.ReactNode; title: string; description?: string };
}) {
  const isEmpty = rows.length === 0;

  // Sin filas no hay tabla que anunciar: el encabezado queda como guía visual.
  const head = (
    <div role={isEmpty ? undefined : 'row'} className={cn(TABLE_HEAD_CLASS, grid)}>
      {columns.map((col) => (
        <span
          key={col.key}
          role={isEmpty ? undefined : 'columnheader'}
          className={cn(
            'h-5 leading-5',
            col.align === 'right' && 'text-right',
            col.from && FROM_CLASS[col.from],
          )}
        >
          {col.header}
        </span>
      ))}
    </div>
  );

  return (
    <DetailCard className={cn(REPORT_ENTER_CLASS, 'flex flex-col overflow-hidden')}>
      <DetailCardHeader title={title} subtitle={subtitle} className="px-4 pt-4" />
      {isEmpty ? (
        <div className="mt-2 flex flex-col">
          {head}
          <EmptyState
            className="min-h-[240px]"
            icon={empty.icon}
            title={empty.title}
            description={empty.description}
          />
        </div>
      ) : (
        <div role="table" aria-label={title} className="mt-2 flex flex-col">
          {head}
          {rows.map((row, i) => (
            <div
              key={rowKey(row)}
              role="row"
              className={cn(tableRowClass(false, i % 2 === 1), 'min-h-12 cursor-default', grid)}
            >
              {columns.map((col) => (
                <span
                  key={col.key}
                  role="cell"
                  className={cn(
                    'text-text-secondary min-w-0 text-sm',
                    col.align === 'right' && 'text-right tabular-nums',
                    col.from && FROM_CLASS[col.from],
                  )}
                >
                  {col.cell(row)}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      {footer && <TableFooter>{footer}</TableFooter>}
    </DetailCard>
  );
}
