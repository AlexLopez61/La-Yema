'use client';

/**
 * Ventas · M2 lista + ficha en panel (`?ver=`). Toolbar M1 con periodo cerrado
 * (M12), estado de pago, cliente, forma de pago y zona, todos server-driven en
 * la URL, y primaria «Nueva venta» (M7) con `ventas.crear`. Desde la ficha se
 * registra un abono (drawer M6) o se cancela la venta.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Plus, Receipt, Search, SearchX, SlidersHorizontal, X } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { PaymentSheet } from '@/components/receivables/PaymentSheet';
import { CancelSaleModal } from '@/components/sales/CancelSaleModal';
import { SaleDetailPanel } from '@/components/sales/SaleDetailPanel';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { IconCircle } from '@/components/shared/DetailCard';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { FilterCombobox, FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { MonthPicker } from '@/components/shared/MonthPicker';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import {
  SALE_PAYMENT_METHOD_LABEL,
  SALE_PAYMENT_METHODS,
  type SalePaymentMethod,
} from '@/lib/quotes/model';
import {
  DELIVERY_STATUS_LABEL,
  SALE_PAYMENT_STATUS_LABEL,
  SALE_PAYMENT_STATUS_TONE,
  SALE_PAYMENT_STATUSES,
  SALES_LIMIT,
  planProgress,
  refundModeOf,
  type PaymentTarget,
  type SalePaymentStatus,
  type SaleRow,
} from '@/lib/sales/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_116px] md:grid-cols-[minmax(0,1.6fr)_104px_124px_116px] xl:grid-cols-[minmax(0,1.6fr)_104px_minmax(0,0.7fr)_124px_116px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_116px]';

const NEW_SALE: Route = '/ventas/nueva';
const FILTER_KEYS = ['estado', 'cliente', 'pago', 'zona', 'desde', 'hasta', 'preset', 'q'] as const;

const DOT: Record<'success' | 'info' | 'warning' | 'danger' | 'neutral', [string, string]> = {
  success: ['bg-success-dot', 'text-success-text'],
  info: ['bg-info', 'text-info-text'],
  warning: ['bg-warning', 'text-warning-text'],
  danger: ['bg-danger', 'text-danger-text'],
  neutral: ['bg-text-tertiary', 'text-text-tertiary'],
};

function SaleStatusDot({ sale, today }: { sale: SaleRow; today: string }) {
  const cancelled = sale.status === 'cancelada';
  const overdue = !cancelled && sale.balance > 0 && planProgress(sale, today).overdueAmount > 0;
  const tone = cancelled
    ? 'neutral'
    : overdue
      ? 'danger'
      : SALE_PAYMENT_STATUS_TONE[sale.paymentStatus];
  const [dot, text] = DOT[tone];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', text)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
      {cancelled
        ? 'Cancelada'
        : overdue
          ? 'Atrasada'
          : sale.pendingPayment && sale.balance > 0
            ? 'Pago pendiente'
            : SALE_PAYMENT_STATUS_LABEL[sale.paymentStatus]}
    </span>
  );
}

export function SalesView({
  sales,
  outsideSale,
  customers,
  zones,
  filters,
  today,
}: {
  sales: SaleRow[];
  /** La venta de `?ver=` cuando no está en el periodo o los filtros actuales. */
  outsideSale: SaleRow | null;
  customers: { id: string; name: string }[];
  zones: { id: string; name: string }[];
  filters: {
    range: DateRangeValue;
    isDefaultRange: boolean;
    search?: string;
    paymentStatus?: SalePaymentStatus;
    customerId?: string;
    paymentMethod?: SalePaymentMethod;
    zoneId?: string;
  };
  today: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const permissions = usePermissions();
  const canCreate = permissions.has('ventas.crear');
  const canEdit = permissions.has('ventas.modificar');
  const canCancel = permissions.has('ventas.cancelar');
  const canPay = permissions.has('cobranza.registrar_abono');

  const [search, setSearch] = React.useState(filters.search ?? '');
  const [isPending, startTransition] = React.useTransition();
  const [previousSearch, setPreviousSearch] = React.useState(filters.search);
  if (previousSearch !== filters.search) {
    setPreviousSearch(filters.search);
    setSearch(filters.search ?? '');
  }

  const [ver, setVer] = useShallowSearchParam('ver');
  const [payTarget, setPayTarget] = React.useState<{ open: boolean; target: PaymentTarget | null }>(
    { open: false, target: null },
  );
  const [cancelTarget, setCancelTarget] = React.useState<SaleRow | null>(null);

  function navigate(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const qs = params.toString();
    startTransition(() =>
      router.replace((qs ? `${pathname}?${qs}` : pathname) as Route, { scroll: false }),
    );
  }
  const setFilter = (key: (typeof FILTER_KEYS)[number], value: string | undefined) =>
    navigate((params) => {
      if (value) params.set(key, value);
      else params.delete(key);
    });
  const clearFilters = () => {
    setSearch('');
    navigate((params) => {
      for (const key of FILTER_KEYS) params.delete(key);
    });
  };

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

  const hasFilters = Boolean(
    filters.search ||
    filters.paymentStatus ||
    filters.customerId ||
    filters.paymentMethod ||
    filters.zoneId ||
    !filters.isDefaultRange,
  );
  const selected = ver
    ? (sales.find((s) => s.id === ver) ?? (outsideSale?.id === ver ? outsideSale : undefined))
    : undefined;
  const open = selected !== undefined;

  const statusOptions: FilterOption[] = SALE_PAYMENT_STATUSES.map((s) => ({
    value: s,
    label: SALE_PAYMENT_STATUS_LABEL[s],
  }));
  const methodOptions: FilterOption[] = SALE_PAYMENT_METHODS.map((m) => ({
    value: m,
    label: SALE_PAYMENT_METHOD_LABEL[m],
  }));
  const customerOptions: FilterOption[] = customers.map((c) => ({ value: c.id, label: c.name }));
  const zoneOptions: FilterOption[] = zones.map((z) => ({ value: z.id, label: z.name }));

  const activeFilters = [
    {
      key: 'estado',
      label: 'Pago',
      value: filters.paymentStatus,
      text: statusOptions.find((o) => o.value === filters.paymentStatus)?.label,
    },
    {
      key: 'cliente',
      label: 'Cliente',
      value: filters.customerId,
      text: customerOptions.find((o) => o.value === filters.customerId)?.label,
    },
    {
      key: 'pago',
      label: 'Forma de pago',
      value: filters.paymentMethod,
      text: methodOptions.find((o) => o.value === filters.paymentMethod)?.label,
    },
    {
      key: 'zona',
      label: 'Zona',
      value: filters.zoneId,
      text: zoneOptions.find((o) => o.value === filters.zoneId)?.label,
    },
  ] as const;
  const appliedFilters = activeFilters.filter((filter) => filter.value);
  const filterFieldClass =
    'flex-col items-stretch gap-2 [&>button]:w-full [&>button]:max-w-none [&>span]:text-text-secondary';

  const activeSales = sales.filter((s) => s.status === 'activa');
  const total = activeSales.reduce((sum, s) => sum + s.total, 0);
  const pending = activeSales.reduce((sum, s) => sum + s.balance, 0);

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondaryMd = open ? 'hidden' : 'hidden md:block';
  const secondaryXl = open ? 'hidden' : 'hidden xl:block';

  const newSaleButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} asChild>
      <Link href={NEW_SALE}>
        <Plus className="size-3.5" strokeWidth={1.5} />
        Nueva venta
      </Link>
    </Button>
  );

  return (
    <PageContainer>
      <HybridSplit
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <div className="border-border-subtle space-y-4 border-b p-4" aria-busy={isPending}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-text-primary text-base font-semibold">Ventas</h2>
                {canCreate && newSaleButton('default')}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <form
                  role="search"
                  className="relative min-w-0 basis-full sm:min-w-56 sm:flex-1 sm:basis-56"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setFilter('q', search.trim() || undefined);
                  }}
                >
                  <Search
                    aria-hidden
                    className="text-text-tertiary pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2"
                    strokeWidth={1.5}
                  />
                  <Input
                    aria-label="Buscar ventas por cliente o folio"
                    placeholder="Buscar por cliente o folio…"
                    value={search}
                    maxLength={120}
                    onChange={(event) => setSearch(event.target.value)}
                    className="bg-bg-overlay h-9 rounded-lg border-transparent pl-9 pr-24 shadow-none"
                  />
                  <button
                    type="submit"
                    className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus absolute right-9 top-1/2 h-7 -translate-y-1/2 rounded-md px-2 text-xs outline-none"
                  >
                    Buscar
                  </button>
                  {(search || filters.search) && (
                    <button
                      type="button"
                      aria-label="Borrar búsqueda"
                      className="text-text-tertiary hover:text-text-primary focus-visible:shadow-focus absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md outline-none"
                      onClick={() => {
                        setSearch('');
                        setFilter('q', undefined);
                      }}
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  )}
                </form>
                <MonthPicker value={filters.range} onChange={setRange} className="h-9" />
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 rounded-lg"
                      aria-label={`Filtros, ${appliedFilters.length} activos`}
                    >
                      <SlidersHorizontal aria-hidden className="size-3.5" strokeWidth={1.5} />
                      Filtros
                      {appliedFilters.length > 0 && (
                        <span className="bg-bg-overlay rounded-full px-1.5 text-xs tabular-nums">
                          {appliedFilters.length}
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    className="w-80 max-w-[calc(100vw-2rem)] space-y-4 rounded-xl p-4"
                    aria-label="Filtros de ventas"
                  >
                    <div>
                      <h3 className="text-sm font-semibold">Filtros de ventas</h3>
                      <p className="text-text-tertiary mt-1 text-xs">
                        Refina las ventas del periodo seleccionado.
                      </p>
                    </div>
                    <div className="grid gap-4">
                      <FilterSelect
                        className={filterFieldClass}
                        label="Estado de pago"
                        allLabel="Todos"
                        options={statusOptions}
                        value={filters.paymentStatus}
                        onChange={(v) => setFilter('estado', v)}
                      />
                      <FilterCombobox
                        className={filterFieldClass}
                        label="Cliente"
                        allLabel="Todos"
                        options={customerOptions}
                        value={filters.customerId}
                        onChange={(v) => setFilter('cliente', v)}
                        searchPlaceholder="Buscar cliente…"
                      />
                      <FilterSelect
                        className={filterFieldClass}
                        label="Forma de pago"
                        allLabel="Todas"
                        options={methodOptions}
                        value={filters.paymentMethod}
                        onChange={(v) => setFilter('pago', v)}
                      />
                      <FilterSelect
                        className={filterFieldClass}
                        label="Zona"
                        allLabel="Todas"
                        options={zoneOptions}
                        value={filters.zoneId}
                        onChange={(v) => setFilter('zona', v)}
                      />
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
              {(appliedFilters.length > 0 || filters.search) && (
                <div className="flex flex-wrap items-center gap-2">
                  {filters.search && (
                    <span className="text-text-secondary text-xs">Búsqueda: {filters.search}</span>
                  )}
                  {appliedFilters.map((filter) => (
                    <button
                      key={filter.key}
                      type="button"
                      onClick={() => setFilter(filter.key, undefined)}
                      aria-label={`Quitar filtro ${filter.label}: ${filter.text ?? filter.value}`}
                      className="bg-bg-overlay text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs outline-none"
                    >
                      <span className="truncate">
                        {filter.label}: {filter.text ?? filter.value}
                      </span>
                      <X aria-hidden className="size-3 shrink-0" />
                    </button>
                  ))}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto h-7 text-xs"
                    onClick={() => {
                      setSearch('');
                      navigate((params) => {
                        for (const key of ['estado', 'cliente', 'pago', 'zona', 'q'])
                          params.delete(key);
                      });
                    }}
                  >
                    Limpiar
                  </Button>
                </div>
              )}
              <span role="status" className="sr-only">
                {isPending ? 'Actualizando ventas…' : `${sales.length} ventas encontradas`}
              </span>
            </div>

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Venta</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Fecha</span>
              <span className={cn('h-5 leading-5', secondaryXl)}>Zona</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Estado</span>
              <span className="h-5 text-right leading-5">Total</span>
            </div>

            {sales.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <Receipt size={24} strokeWidth={1.5} />
                  )
                }
                title={hasFilters ? 'Sin ventas con esos filtros' : 'Sin ventas este mes'}
                description={
                  hasFilters
                    ? 'Prueba con otro periodo o limpia los filtros.'
                    : 'Cada venta descuenta del vehículo que entrega y, si es a crédito, entra a cuentas por cobrar.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : canCreate ? (
                    newSaleButton('outline')
                  ) : undefined
                }
              />
            ) : (
              sales.map((s, i) => {
                const isSelected = s.id === selected?.id;
                const cancelled = s.status === 'cancelada';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setVer(s.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn(
                      'w-full',
                      tableRowClass(isSelected, i % 2 === 1),
                      'border-b-0',
                      isSelected && 'bg-bg-overlay',
                      grid,
                    )}
                  >
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <IconCircle
                        icon={Receipt}
                        tone={cancelled ? 'neutral' : SALE_PAYMENT_STATUS_TONE[s.paymentStatus]}
                      />
                      <span className="min-w-0">
                        <span
                          className={cn(
                            'block truncate text-sm font-medium',
                            cancelled ? 'text-text-tertiary' : 'text-text-primary',
                          )}
                        >
                          {s.customer.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="font-mono">{s.folio}</span> ·{' '}
                          {s.pendingPayment
                            ? 'pago pendiente'
                            : SALE_PAYMENT_METHOD_LABEL[s.paymentMethod].toLowerCase()}{' '}
                          ·{' '}
                          {s.delivery.kind === 'domicilio'
                            ? `${s.delivery.vehicle?.name ?? 'domicilio'}${
                                s.status === 'activa' && s.delivery.status !== 'entregada'
                                  ? ` · ${DELIVERY_STATUS_LABEL[s.delivery.status].toLowerCase()}`
                                  : ''
                              }`
                            : 'mostrador'}
                          <span className={open ? '' : 'md:hidden'}> · {formatDate(s.date)}</span>
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary text-sm tabular-nums', secondaryMd)}>
                      {formatDate(s.date)}
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondaryXl)}>
                      {s.zone?.name ?? '—'}
                    </span>
                    <span className={secondaryMd}>
                      <SaleStatusDot sale={s} today={today} />
                    </span>
                    <span className="text-right">
                      <span
                        className={cn(
                          'block text-sm font-medium tabular-nums',
                          cancelled ? 'text-text-tertiary line-through' : 'text-text-primary',
                        )}
                      >
                        {formatCurrency(s.total)}
                      </span>
                      {!cancelled && s.balance > 0 && (
                        <span className="text-text-tertiary block text-xs tabular-nums">
                          saldo {formatCurrency(s.balance)}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {sales.length} {sales.length === 1 ? 'venta' : 'ventas'}
                {sales.length >= SALES_LIMIT &&
                  ` · se muestran las ${SALES_LIMIT} más recientes del periodo`}
              </span>
              <span className="tabular-nums">
                Vendido {formatCurrency(total)}
                {pending > 0 && ` · por cobrar ${formatCurrency(pending)}`}
              </span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <SaleDetailPanel
              sale={selected}
              today={today}
              canPay={canPay}
              canEdit={canEdit}
              canCancel={canCancel}
              onClose={() => setVer(null)}
              onPay={() =>
                setPayTarget({
                  open: true,
                  target: {
                    saleId: selected.id,
                    folio: selected.folio,
                    customerName: selected.customer.name,
                    total: selected.total,
                    paidAmount: selected.paidAmount,
                    balance: selected.balance,
                  },
                })
              }
              onCancel={() => setCancelTarget(selected)}
            />
          ) : null
        }
      />

      <PaymentSheet
        open={payTarget.open}
        target={payTarget.target}
        onOpenChange={(o) => setPayTarget((p) => ({ ...p, open: o }))}
        onSaved={() => router.refresh()}
      />

      <CancelSaleModal
        target={
          cancelTarget
            ? {
                id: cancelTarget.id,
                folio: cancelTarget.folio,
                customerName: cancelTarget.customer.name,
                total: cancelTarget.total,
                paidAmount: cancelTarget.paidAmount,
                refundMode: refundModeOf(cancelTarget.payments),
              }
            : null
        }
        onOpenChange={(o) => {
          if (!o) setCancelTarget(null);
        }}
        onCancelled={() => router.refresh()}
      />
    </PageContainer>
  );
}
