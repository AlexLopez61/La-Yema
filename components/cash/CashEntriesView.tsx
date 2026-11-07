'use client';

/**
 * Ingresos y egresos (Más) · M1 lista plana para UN tipo (`kind`), como tab
 * del módulo (M0). El encabezado de la tabla es el `TableToolbar` compartido:
 * periodo cerrado (M12, `MonthPicker`) y, en el popover, categoría y forma de
 * pago; los tres server-driven en la URL (`?desde&hasta&preset&categoria&forma`,
 * conservando `?tab=`), con primaria «Registrar ingreso» / «Registrar egreso»
 * (drawer M6) con `*.registrar`. Cada fila abre el detalle
 * en `DetailModal` (`?ver=`); un movimiento manual vigente y fuera de corte se
 * anula desde ahí (`VoidEntryModal`). Los automáticos (venta, compra, merma)
 * son de solo lectura. Los anulados siguen a la vista pero no suman.
 */

import * as React from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Ban, Plus, SearchX, TrendingDown, TrendingUp } from 'lucide-react';

import { CashEntrySheet, type CashEntrySupplier } from '@/components/cash/CashEntrySheet';
import { VoidEntryModal } from '@/components/cash/VoidEntryModal';
import { DetailModal, type DetailRow, type DetailSection } from '@/components/modals/DetailModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { MonthPicker } from '@/components/shared/MonthPicker';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import {
  CASH_ENTRIES_LIMIT,
  CASH_ENTRY_KIND_LABEL,
  canVoidEntry,
  isActiveEntry,
  type CashCategoryOption,
  type CashEntryKind,
  type CashEntryRow,
} from '@/lib/cash/model';
import { MONEY_METHOD_LABEL, MONEY_METHODS, type MoneyMethod } from '@/lib/finance/money';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_120px] md:grid-cols-[minmax(0,1.6fr)_104px_minmax(0,0.8fr)_120px] xl:grid-cols-[minmax(0,1.6fr)_104px_minmax(0,0.8fr)_minmax(0,0.9fr)_120px]';

const FILTER_KEYS = ['categoria', 'forma', 'desde', 'hasta', 'preset'] as const;

/** Sustantivo del documento que generó un movimiento automático (`ref_type`). */
const ORIGIN_NOUN: Record<string, string> = {
  sale: 'venta',
  purchase: 'compra',
  inventory_movement: 'merma',
};

function originNoun(refType: string): string {
  return ORIGIN_NOUN[refType] ?? refType;
}

function methodLabel(method: MoneyMethod | null): string {
  return method ? MONEY_METHOD_LABEL[method] : 'Sin salida de dinero';
}

/** Punto + texto, como `SaleStatusDot`: tono neutro porque ya no cuenta. */
function VoidedDot() {
  return (
    <span className="text-text-tertiary inline-flex items-center gap-1.5 text-xs">
      <span aria-hidden className="bg-text-tertiary size-1.5 shrink-0 rounded-full" />
      Anulado
    </span>
  );
}

function detailSections(e: CashEntryRow, onVoid?: () => void): DetailSection[] {
  const voided = !isActiveEntry(e);
  const label = CASH_ENTRY_KIND_LABEL[e.kind].singular;
  const rows: DetailRow[] = [
    {
      label: 'Monto',
      value: (
        <span
          className={cn(
            'text-base font-semibold tabular-nums',
            voided && 'text-muted-foreground line-through',
          )}
        >
          {formatCurrency(e.amount)}
        </span>
      ),
    },
    { label: 'Categoría', value: e.category.name },
    { label: 'Fecha', value: <span className="tabular-nums">{formatDate(e.date)}</span> },
    { label: 'Forma de pago', value: methodLabel(e.method) },
    e.kind === 'income'
      ? { label: 'Referencia', value: e.reference }
      : { label: 'Proveedor', value: e.supplier?.name },
    {
      label: 'Registró',
      value: `${e.user?.fullName ?? 'Sistema'} · ${formatDateTime(e.createdAt)}`,
    },
    {
      label: 'Origen',
      value: e.refType ? `Automático desde ${originNoun(e.refType)}` : 'Manual',
    },
    { label: 'Incluido en el corte', value: e.cashClosingId ? 'Sí' : 'No' },
    ...(e.voidedAt
      ? [
          {
            label: 'Anulado el',
            value: `${formatDateTime(e.voidedAt)}${e.voidReason ? ` · ${e.voidReason}` : ''}`,
          },
        ]
      : []),
    ...(onVoid
      ? [
          {
            label: 'Anular',
            value: (
              <Button type="button" variant="outline" size="sm" onClick={onVoid}>
                <Ban className="size-3.5" strokeWidth={1.5} />
                Anular {label}
              </Button>
            ),
          },
        ]
      : []),
  ];
  return [
    { title: e.kind === 'income' ? 'Ingreso' : 'Egreso', rows },
    ...(e.notes ? [{ title: 'Notas', rows: [{ label: 'Observaciones', value: e.notes }] }] : []),
  ];
}

export function CashEntriesView({
  kind,
  entries,
  categories,
  suppliers,
  filters,
}: {
  kind: CashEntryKind;
  entries: CashEntryRow[];
  /** Todas las del tipo (el filtro incluye las de sistema; el alta las descarta). */
  categories: CashCategoryOption[];
  /** Activos, solo con `egresos.registrar`; vacío en ingresos. */
  suppliers: CashEntrySupplier[];
  filters: {
    range: DateRangeValue;
    isDefaultRange: boolean;
    categoryId?: string;
    method?: MoneyMethod;
  };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canRegister = usePermissions().has(
    kind === 'income' ? 'ingresos.registrar' : 'egresos.registrar',
  );
  const [ver, setVer] = useShallowSearchParam('ver');
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [voidTarget, setVoidTarget] = React.useState<CashEntryRow | null>(null);

  const isIncome = kind === 'income';
  const labels = CASH_ENTRY_KIND_LABEL[kind];
  const Icon = isIncome ? TrendingUp : TrendingDown;
  const tone = isIncome ? 'success' : 'danger';
  const registerLabel = isIncome ? 'Registrar ingreso' : 'Registrar egreso';

  function navigate(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    // Una categoría del otro tab (quedó en la URL al cambiar de pestaña) no aplica aquí.
    const category = params.get('categoria');
    if (category && !categories.some((c) => c.id === category)) params.delete('categoria');
    const qs = params.toString();
    router.replace((qs ? `${pathname}?${qs}` : pathname) as Route);
  }

  function setFilter(key: 'categoria' | 'forma', value: string | undefined) {
    navigate((params) => {
      if (value) params.set(key, value);
      else params.delete(key);
    });
  }

  function setRange(next: DateRangeValue) {
    navigate((params) => {
      params.delete('desde');
      params.delete('hasta');
      params.delete('preset');
      if (next.preset === 'all_time') params.set('preset', 'all_time');
      else {
        params.set('desde', next.from);
        params.set('hasta', next.to);
      }
    });
  }

  function clearFilters() {
    navigate((params) => {
      for (const key of FILTER_KEYS) params.delete(key);
    });
  }

  const hasFilters = Boolean(filters.categoryId || filters.method || !filters.isDefaultRange);
  const categoryOptions: FilterOption[] = categories.map((c) => ({ value: c.id, label: c.name }));
  const methodOptions: FilterOption[] = MONEY_METHODS.map((m) => ({
    value: m,
    label: MONEY_METHOD_LABEL[m],
  }));
  const applied = [
    {
      key: 'categoria',
      label: 'Categoría',
      text: categoryOptions.find((o) => o.value === filters.categoryId)?.label,
      clear: () => setFilter('categoria', undefined),
    },
    {
      key: 'forma',
      label: 'Forma de pago',
      text: methodOptions.find((o) => o.value === filters.method)?.label,
      clear: () => setFilter('forma', undefined),
    },
  ];

  const selected = ver ? entries.find((e) => e.id === ver) : undefined;
  const active = entries.filter(isActiveEntry);
  const voidedCount = entries.length - active.length;
  const total = active.reduce((sum, e) => sum + e.amount, 0);

  // El modal conserva el último movimiento mientras se cierra.
  const [lastSelected, setLastSelected] = React.useState<CashEntryRow | undefined>(selected);
  if (selected && selected !== lastSelected) setLastSelected(selected);
  const shown = selected ?? lastSelected;

  function requestVoid(entry: CashEntryRow) {
    setVer(null);
    setVoidTarget(entry);
  }

  const registerButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} onClick={() => setSheetOpen(true)}>
      <Plus className="size-3.5" strokeWidth={1.5} />
      {registerLabel}
    </Button>
  );

  return (
    <div className="space-y-6">
      <div
        className={cn(
          DETAIL_CARD_CLASS,
          'animate-in fade-in-0 slide-in-from-bottom-1 flex flex-col overflow-hidden duration-300 ease-out motion-reduce:animate-none',
        )}
      >
        <TableToolbar
          title={isIncome ? 'Ingresos' : 'Egresos'}
          action={canRegister ? registerButton('default') : undefined}
          controls={<MonthPicker value={filters.range} onChange={setRange} className="h-9" />}
          filtersTitle={`Filtros de ${labels.plural}`}
          filters={
            <>
              <FilterSelect
                label="Categoría"
                allLabel="Todas"
                options={categoryOptions}
                value={filters.categoryId}
                onChange={(v) => setFilter('categoria', v)}
              />
              <FilterSelect
                label="Forma de pago"
                allLabel="Todas"
                options={methodOptions}
                value={filters.method}
                onChange={(v) => setFilter('forma', v)}
              />
            </>
          }
          applied={applied}
        />

        <div className={cn(TABLE_HEAD_CLASS, GRID)}>
          <span className="h-5 leading-5">Concepto</span>
          <span className="hidden h-5 leading-5 md:block">Fecha</span>
          <span className="hidden h-5 leading-5 md:block">Forma de pago</span>
          <span className="hidden h-5 leading-5 xl:block">Registró</span>
          <span className="h-5 text-right leading-5">Monto</span>
        </div>

        {entries.length === 0 ? (
          <EmptyState
            className="min-h-[320px]"
            icon={
              hasFilters ? (
                <SearchX size={24} strokeWidth={1.5} />
              ) : (
                <Icon size={24} strokeWidth={1.5} />
              )
            }
            title={
              hasFilters ? `Sin ${labels.plural} con esos filtros` : `Sin ${labels.plural} este mes`
            }
            description={
              hasFilters
                ? 'Prueba con otro periodo o limpia los filtros.'
                : isIncome
                  ? 'Las ventas y los abonos entran solos; aquí también se registran otros ingresos.'
                  : 'Las compras y la merma entran solas; aquí también se registran otros gastos.'
            }
            action={
              hasFilters ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              ) : canRegister ? (
                registerButton('outline')
              ) : undefined
            }
          />
        ) : (
          entries.map((e, i) => {
            const voided = !isActiveEntry(e);
            const secondary = voided ? 'text-text-tertiary' : 'text-text-secondary';
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => setVer(e.id)}
                className={cn('w-full', tableRowClass(false, i % 2 === 1), GRID)}
              >
                <span className="flex h-10 min-w-0 items-center gap-3">
                  <IconCircle icon={Icon} tone={voided ? 'neutral' : tone} />
                  <span className="min-w-0">
                    <span
                      className={cn(
                        'block truncate text-sm font-semibold',
                        voided ? 'text-text-tertiary' : 'text-text-primary',
                      )}
                    >
                      {e.concept}
                    </span>
                    <span className="text-text-tertiary block truncate text-xs">
                      {voided && (
                        <>
                          <VoidedDot /> ·{' '}
                        </>
                      )}
                      {e.category.name} ·{' '}
                      {e.refType ? `automático desde ${originNoun(e.refType)}` : 'manual'}
                      <span className="md:hidden"> · {formatDate(e.date)}</span>
                    </span>
                  </span>
                </span>
                <span className={cn('hidden text-sm tabular-nums md:block', secondary)}>
                  {formatDate(e.date)}
                </span>
                <span className={cn('hidden truncate text-sm md:block', secondary)}>
                  {methodLabel(e.method)}
                </span>
                <span className="hidden min-w-0 items-center gap-2 xl:flex">
                  {e.user ? (
                    <>
                      <UserAvatar user={e.user} size={24} />
                      <span className={cn('truncate text-sm', secondary)}>{e.user.fullName}</span>
                    </>
                  ) : (
                    <span className="text-text-tertiary text-sm">Sistema</span>
                  )}
                </span>
                <span
                  className={cn(
                    'text-right text-sm font-semibold tabular-nums',
                    voided ? 'text-text-tertiary line-through' : 'text-text-primary',
                  )}
                >
                  {formatCurrency(e.amount)}
                </span>
              </button>
            );
          })
        )}

        <TableFooter>
          <span>
            {entries.length} {entries.length === 1 ? labels.singular : labels.plural}
            {voidedCount > 0 &&
              ` · ${voidedCount} ${voidedCount === 1 ? 'anulado no suma' : 'anulados no suman'}`}
            {entries.length >= CASH_ENTRIES_LIMIT &&
              ` · se muestran los ${CASH_ENTRIES_LIMIT} más recientes del periodo`}
          </span>
          <span className="tabular-nums">Total del periodo {formatCurrency(total)}</span>
        </TableFooter>
      </div>

      {shown && (
        <DetailModal
          open={selected !== undefined}
          onOpenChange={(o) => {
            if (!o) setVer(null);
          }}
          name={shown.concept}
          category={shown.category.name}
          sections={detailSections(
            shown,
            canRegister && canVoidEntry(shown) ? () => requestVoid(shown) : undefined,
          )}
        />
      )}

      <CashEntrySheet
        open={sheetOpen}
        kind={kind}
        categories={categories}
        suppliers={suppliers}
        onOpenChange={setSheetOpen}
        onSaved={() => router.refresh()}
      />

      <VoidEntryModal
        target={voidTarget}
        onOpenChange={(o) => {
          if (!o) setVoidTarget(null);
        }}
        onVoided={() => router.refresh()}
      />
    </div>
  );
}
