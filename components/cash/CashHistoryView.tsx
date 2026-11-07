'use client';

/**
 * Historial (tab de Caja) · M1 lista plana de cortes cerrados con el
 * `TableToolbar` compartido de encabezado, el más reciente primero: esperado, contado y diferencia (coral si faltó). Cada fila abre el
 * detalle en `DetailModal` (`?ver=`) con el desglose del corte y sus
 * movimientos de efectivo (los carga la página cuando hay `?ver=`). Un corte
 * cerrado es de solo lectura.
 */

import * as React from 'react';
import { SearchX, Wallet } from 'lucide-react';

import { DetailModal, type DetailSection } from '@/components/modals/DetailModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { CASH_CLOSINGS_LIMIT, type CashClosingRow, type CashMovement } from '@/lib/cash/model';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.4fr)_120px_120px_112px] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_120px_120px_112px]';

function differenceLabel(d: number): string {
  if (d === 0) return 'Cuadró';
  return `${d > 0 ? '+' : '−'}${formatCurrency(Math.abs(d))}`;
}

function money(n: number, className?: string) {
  return <span className={cn('tabular-nums', className)}>{formatCurrency(n)}</span>;
}

function detailSections(c: CashClosingRow, movements: CashMovement[]): DetailSection[] {
  return [
    {
      title: 'Corte',
      rows: [
        { label: 'Fecha', value: <span className="tabular-nums">{formatDate(c.date)}</span> },
        {
          label: 'Cerró',
          value: `${c.user?.fullName ?? 'Sistema'} · ${formatDateTime(c.closedAt)}`,
        },
        ...(c.notes ? [{ label: 'Notas', value: c.notes }] : []),
      ],
    },
    {
      title: 'Efectivo',
      rows: [
        { label: 'Caja inicial', value: money(c.openingCash) },
        { label: 'Ventas y abonos en efectivo', value: money(c.cashSales, 'text-success-text') },
        { label: 'Otros ingresos en efectivo', value: money(c.otherIncome, 'text-success-text') },
        { label: 'Egresos en efectivo', value: money(c.cashExpenses, 'text-danger-text') },
        ...(c.routeCash !== 0
          ? [
              {
                label: 'Rutas',
                value: (
                  <span
                    className={cn(
                      'tabular-nums',
                      c.routeCash < 0 ? 'text-danger-text' : 'text-success-text',
                    )}
                  >
                    {c.routeCash < 0 ? '−' : '+'}
                    {formatCurrency(Math.abs(c.routeCash))}
                  </span>
                ),
              },
            ]
          : []),
        { label: 'Efectivo esperado', value: money(c.expectedCash, 'font-semibold') },
        { label: 'Efectivo contado', value: money(c.countedCash, 'font-semibold') },
        {
          label: 'Diferencia',
          value: (
            <span
              className={cn(
                'text-base font-semibold tabular-nums',
                c.difference < 0 ? 'text-danger-text' : undefined,
              )}
            >
              {differenceLabel(c.difference)}
            </span>
          ),
        },
      ],
    },
    {
      title: 'Otras formas de pago',
      rows: [
        { label: 'Transferencias', value: money(c.transferSales) },
        { label: 'Tarjeta', value: money(c.cardSales) },
      ],
    },
    ...(movements.length > 0
      ? [
          {
            title: `Movimientos de efectivo (${movements.length})`,
            rows: movements.map((m) => ({
              label: `${m.concept} · ${m.category}`,
              value: (
                <span className={cn('tabular-nums', m.kind === 'expense' && 'text-danger-text')}>
                  {m.kind === 'income' ? '+' : '−'}
                  {formatCurrency(m.amount)}
                </span>
              ),
            })),
          },
        ]
      : []),
  ];
}

export function CashHistoryView({
  closings,
  selectedMovements,
}: {
  closings: CashClosingRow[];
  /** Movimientos de efectivo del corte de `?ver=`. */
  selectedMovements: CashMovement[];
}) {
  const [ver, setVer] = useShallowSearchParam('ver');
  const selected = ver ? closings.find((c) => c.id === ver) : undefined;

  // El modal conserva el último corte mientras se cierra.
  const [lastSelected, setLastSelected] = React.useState<CashClosingRow | undefined>(selected);
  if (selected && selected !== lastSelected) setLastSelected(selected);
  const shown = selected ?? lastSelected;

  const shortfall = closings.reduce((sum, c) => sum + Math.min(c.difference, 0), 0);

  return (
    <div
      className={cn(
        DETAIL_CARD_CLASS,
        'animate-in fade-in-0 slide-in-from-bottom-1 flex flex-col overflow-hidden duration-300 ease-out motion-reduce:animate-none',
      )}
    >
      <TableToolbar
        title="Cortes"
        hint="Los cortes cerrados son de solo lectura, el más reciente primero."
      />

      <div className={cn(TABLE_HEAD_CLASS, GRID)}>
        <span className="h-5 leading-5">Corte</span>
        <span className="hidden h-5 leading-5 xl:block">Cerró</span>
        <span className="hidden h-5 text-right leading-5 md:block">Esperado</span>
        <span className="hidden h-5 text-right leading-5 md:block">Contado</span>
        <span className="h-5 text-right leading-5">Diferencia</span>
      </div>

      {closings.length === 0 ? (
        <EmptyState
          className="min-h-[320px]"
          icon={<SearchX size={24} strokeWidth={1.5} />}
          title="Todavía no hay cortes"
          description="El primer corte toma todo lo registrado hasta ahora; a partir de ahí, uno por día."
        />
      ) : (
        closings.map((c, i) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setVer(c.id)}
            className={cn('w-full', tableRowClass(false, i % 2 === 1), GRID)}
          >
            <span className="flex h-10 min-w-0 items-center gap-3">
              <IconCircle icon={Wallet} tone={c.difference < 0 ? 'danger' : 'success'} />
              <span className="min-w-0">
                <span className="text-text-primary block truncate text-sm font-semibold tabular-nums">
                  {formatDate(c.date)}
                </span>
                <span className="text-text-tertiary block truncate text-xs">
                  <span className="tabular-nums">{c.folio}</span> · efectivo{' '}
                  {formatCurrency(c.cashSales)}
                  {c.transferSales > 0 && ` · transf. ${formatCurrency(c.transferSales)}`}
                  {c.cardSales > 0 && ` · tarjeta ${formatCurrency(c.cardSales)}`}
                </span>
              </span>
            </span>
            <span className="hidden min-w-0 items-center gap-2 xl:flex">
              {c.user ? (
                <>
                  <UserAvatar user={c.user} size={24} />
                  <span className="text-text-secondary truncate text-sm">{c.user.fullName}</span>
                </>
              ) : (
                <span className="text-text-tertiary text-sm">Sistema</span>
              )}
            </span>
            <span className="text-text-secondary hidden text-right text-sm tabular-nums md:block">
              {formatCurrency(c.expectedCash)}
            </span>
            <span className="text-text-secondary hidden text-right text-sm tabular-nums md:block">
              {formatCurrency(c.countedCash)}
            </span>
            <span
              className={cn(
                'text-right text-sm font-semibold tabular-nums',
                c.difference < 0 ? 'text-danger-text' : 'text-text-primary',
              )}
            >
              {differenceLabel(c.difference)}
            </span>
          </button>
        ))
      )}

      <TableFooter>
        <span>
          {closings.length} {closings.length === 1 ? 'corte' : 'cortes'}
          {closings.length >= CASH_CLOSINGS_LIMIT &&
            ` · se muestran los ${CASH_CLOSINGS_LIMIT} más recientes`}
        </span>
        {shortfall < 0 && (
          <span className="text-danger-text tabular-nums">
            Faltantes acumulados {formatCurrency(-shortfall)}
          </span>
        )}
      </TableFooter>

      {shown && (
        <DetailModal
          open={selected !== undefined}
          onOpenChange={(o) => {
            if (!o) setVer(null);
          }}
          name={`Corte del ${formatDate(shown.date)}`}
          category={shown.folio}
          sections={detailSections(shown, selected ? selectedMovements : [])}
        />
      )}
    </div>
  );
}
