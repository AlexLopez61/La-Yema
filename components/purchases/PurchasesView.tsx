'use client';

/**
 * Compras (Más) · M1 lista plana. El encabezado de la tabla es el
 * `TableToolbar` compartido: periodo cerrado (M12, `MonthPicker`) y proveedor,
 * ambos server-driven en la URL, y primaria «Nueva compra» (M7) con
 * `compras.registrar`. Cada fila abre el detalle en
 * `DetailModal` (`?ver=`). Una compra registrada es de solo lectura.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Plus, SearchX, ShoppingCart } from 'lucide-react';

import { DetailModal, type DetailSection } from '@/components/modals/DetailModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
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
import { MONEY_METHOD_LABEL } from '@/lib/finance/money';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import { PURCHASES_LIMIT, type PurchaseRow } from '@/lib/purchases/model';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_120px] md:grid-cols-[minmax(0,1.6fr)_104px_minmax(0,0.8fr)_120px] xl:grid-cols-[minmax(0,1.6fr)_104px_minmax(0,0.8fr)_minmax(0,0.9fr)_120px]';

const NEW_PURCHASE: Route = '/compras/nueva';

function detailSections(p: PurchaseRow): DetailSection[] {
  return [
    {
      title: 'Compra',
      rows: [
        { label: 'Proveedor', value: p.supplier.name },
        { label: 'Fecha', value: <span className="tabular-nums">{formatDate(p.date)}</span> },
        { label: 'Almacén que recibió', value: p.warehouse.name },
        { label: 'Forma de pago', value: MONEY_METHOD_LABEL[p.paymentMethod] },
        {
          label: 'Registró',
          value: `${p.user?.fullName ?? 'Sistema'} · ${formatDateTime(p.createdAt)}`,
        },
      ],
    },
    {
      title: 'Líneas',
      rows: [
        ...p.lines.map((l) => ({
          label: `${formatNumber(l.qty)} × ${l.product.name} · ${l.presentation.name}`,
          value: (
            <span className="block">
              <span className="block font-semibold tabular-nums">{formatCurrency(l.subtotal)}</span>
              <span className="text-muted-foreground block text-xs tabular-nums">
                {formatCurrency(l.unitPrice)} c/u · {formatNumber(l.qty * l.factor)}{' '}
                {unitLabel(l.product.baseUnit, l.qty * l.factor)}
              </span>
            </span>
          ),
        })),
        {
          label: 'Total',
          value: (
            <span className="text-base font-semibold tabular-nums">{formatCurrency(p.total)}</span>
          ),
        },
      ],
    },
    ...(p.notes ? [{ title: 'Notas', rows: [{ label: 'Observaciones', value: p.notes }] }] : []),
  ];
}

export function PurchasesView({
  purchases,
  outsidePurchase,
  suppliers,
  filters,
}: {
  purchases: PurchaseRow[];
  /** La compra de `?ver=` cuando no está en el periodo filtrado. */
  outsidePurchase: PurchaseRow | null;
  suppliers: { id: string; name: string }[];
  filters: { range: DateRangeValue; isDefaultRange: boolean; supplierId?: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canRegister = usePermissions().has('compras.registrar');
  const [ver, setVer] = useShallowSearchParam('ver');

  function navigate(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const qs = params.toString();
    router.replace((qs ? `${pathname}?${qs}` : pathname) as Route);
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
      for (const key of ['proveedor', 'desde', 'hasta', 'preset']) params.delete(key);
    });
  }

  const hasFilters = Boolean(filters.supplierId || !filters.isDefaultRange);
  const supplierOptions: FilterOption[] = suppliers.map((s) => ({ value: s.id, label: s.name }));
  const applied = [
    {
      key: 'proveedor',
      label: 'Proveedor',
      text: supplierOptions.find((o) => o.value === filters.supplierId)?.label,
      clear: () => navigate((params) => params.delete('proveedor')),
    },
  ];
  const selected = ver
    ? (purchases.find((p) => p.id === ver) ??
      (outsidePurchase?.id === ver ? outsidePurchase : undefined))
    : undefined;
  const total = purchases.reduce((sum, p) => sum + p.total, 0);

  // El modal conserva la última compra mientras se cierra.
  const [lastSelected, setLastSelected] = React.useState<PurchaseRow | undefined>(selected);
  if (selected && selected !== lastSelected) setLastSelected(selected);
  const shown = selected ?? lastSelected;

  const newPurchaseButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} asChild>
      <Link href={NEW_PURCHASE}>
        <Plus className="size-3.5" strokeWidth={1.5} />
        Nueva compra
      </Link>
    </Button>
  );

  return (
    <PageContainer>
      <div
        className={cn(
          DETAIL_CARD_CLASS,
          'animate-in fade-in-0 slide-in-from-bottom-1 flex flex-col overflow-hidden duration-300 ease-out motion-reduce:animate-none',
        )}
      >
        <TableToolbar
          title="Compras"
          action={canRegister ? newPurchaseButton('default') : undefined}
          controls={<MonthPicker value={filters.range} onChange={setRange} className="h-9" />}
          filtersTitle="Filtros de compras"
          filters={
            <FilterSelect
              label="Proveedor"
              allLabel="Todos"
              options={supplierOptions}
              value={filters.supplierId}
              onChange={(v) =>
                navigate((params) => {
                  if (v) params.set('proveedor', v);
                  else params.delete('proveedor');
                })
              }
            />
          }
          applied={applied}
        />

        <div className={cn(TABLE_HEAD_CLASS, GRID)}>
          <span className="h-5 leading-5">Compra</span>
          <span className="hidden h-5 leading-5 md:block">Fecha</span>
          <span className="hidden h-5 leading-5 md:block">Pago</span>
          <span className="hidden h-5 leading-5 xl:block">Registró</span>
          <span className="h-5 text-right leading-5">Total</span>
        </div>

        {purchases.length === 0 ? (
          <EmptyState
            className="min-h-[320px]"
            icon={
              hasFilters ? (
                <SearchX size={24} strokeWidth={1.5} />
              ) : (
                <ShoppingCart size={24} strokeWidth={1.5} />
              )
            }
            title={hasFilters ? 'Sin compras con esos filtros' : 'Sin compras este mes'}
            description={
              hasFilters
                ? 'Prueba con otro periodo o limpia los filtros.'
                : 'Cada compra da entrada al inventario y genera su egreso automático.'
            }
            action={
              hasFilters ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              ) : canRegister ? (
                newPurchaseButton('outline')
              ) : undefined
            }
          />
        ) : (
          purchases.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setVer(p.id)}
              className={cn('w-full', tableRowClass(false, i % 2 === 1), GRID)}
            >
              <span className="flex h-10 min-w-0 items-center gap-3">
                <IconCircle icon={ShoppingCart} tone="success" />
                <span className="min-w-0">
                  <span className="text-text-primary block truncate text-sm font-semibold">
                    {p.supplier.name}
                  </span>
                  <span className="text-text-tertiary block truncate text-xs">
                    <span className="tabular-nums">{p.folio}</span> ·{' '}
                    {p.lines.map((l) => `${formatNumber(l.qty)} ${l.presentation.name}`).join(', ')}{' '}
                    → {p.warehouse.name}
                    <span className="md:hidden"> · {formatDate(p.date)}</span>
                  </span>
                </span>
              </span>
              <span className="text-text-secondary hidden text-sm tabular-nums md:block">
                {formatDate(p.date)}
              </span>
              <span className="text-text-secondary hidden truncate text-sm md:block">
                {MONEY_METHOD_LABEL[p.paymentMethod]}
              </span>
              <span className="hidden min-w-0 items-center gap-2 xl:flex">
                {p.user ? (
                  <>
                    <UserAvatar user={p.user} size={24} />
                    <span className="text-text-secondary truncate text-sm">{p.user.fullName}</span>
                  </>
                ) : (
                  <span className="text-text-tertiary text-sm">Sistema</span>
                )}
              </span>
              <span className="text-text-primary text-right text-sm font-semibold tabular-nums">
                {formatCurrency(p.total)}
              </span>
            </button>
          ))
        )}

        <TableFooter>
          <span>
            {purchases.length} {purchases.length === 1 ? 'compra' : 'compras'}
            {purchases.length >= PURCHASES_LIMIT &&
              ` · se muestran las ${PURCHASES_LIMIT} más recientes del periodo`}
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
          name={shown.supplier.name}
          category={shown.folio}
          sections={detailSections(shown)}
        />
      )}
    </PageContainer>
  );
}
