'use client';

/**
 * Cuentas por cobrar · M2 lista + ficha en panel (`?ver=`). Arriba, tres KPI
 * clicables que filtran la bandeja (por cobrar · vencido · clientes con
 * adeudo); toolbar M1 con buscador F y vista Con saldo · Vencidas · Pagadas.
 * Cada fila es una venta a crédito con su plan: pagos completos («1/2»), el
 * próximo pago y, si una fecha pasó sin cubrirse, el atraso. «Registrar
 * abono» abre el drawer M6, usable en el celular.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CircleAlert, HandCoins, Search, SearchX, UsersRound, Wallet } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { PaymentSheet } from '@/components/receivables/PaymentSheet';
import { SaleDetailPanel } from '@/components/sales/SaleDetailPanel';
import { IconCircle, KpiTile } from '@/components/shared/DetailCard';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import {
  RECEIVABLE_STATUS_LABEL,
  RECEIVABLE_STATUS_TONE,
  planProgress,
  receivableStatusOf,
  type PaymentTarget,
  type ReceivableStatus,
  type SaleRow,
} from '@/lib/sales/model';
import { cn } from '@/lib/utils';

type Vista = 'saldo' | 'vencidas' | 'pagadas';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_116px] md:grid-cols-[minmax(0,1.4fr)_112px_56px_minmax(176px,1fr)_116px] xl:grid-cols-[minmax(0,1.6fr)_112px_56px_208px_116px_116px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_116px]';

const DOT: Record<'warning' | 'info' | 'success' | 'danger', [string, string]> = {
  warning: ['bg-warning', 'text-warning-text'],
  info: ['bg-info', 'text-info-text'],
  success: ['bg-success-dot', 'text-success-text'],
  danger: ['bg-danger', 'text-danger-text'],
};

export function ReceivablesView({ sales, today }: { sales: SaleRow[]; today: string }) {
  const router = useRouter();
  const canPay = usePermissions().has('cobranza.registrar_abono');

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const vista: Vista = vistaParam === 'vencidas' || vistaParam === 'pagadas' ? vistaParam : 'saldo';
  const query = q ?? '';
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef);

  const [payTarget, setPayTarget] = React.useState<{ open: boolean; target: PaymentTarget | null }>(
    { open: false, target: null },
  );

  const rows = sales.map((sale) => {
    const plan = planProgress(sale, today);
    return {
      sale,
      plan,
      status: receivableStatusOf(sale, today) as ReceivableStatus,
      late: plan.daysLate,
      /** Número del primer pago atrasado (1-based), 0 si ninguno. */
      latePayment: plan.rows.findIndex((r) => r.state === 'atrasado') + 1,
    };
  });

  // KPIs sobre todo lo abierto, sin importar la búsqueda.
  const openRows = rows.filter((r) => r.sale.balance > 0);
  const receivable = openRows.reduce((sum, r) => sum + r.sale.balance, 0);
  const overdueRows = openRows.filter((r) => r.status === 'vencido');
  const overdue = overdueRows.reduce((sum, r) => sum + r.plan.overdueAmount, 0);
  const debtors = new Set(openRows.map((r) => r.sale.customer.id)).size;

  const needle = query.trim().toLowerCase();
  const base = rows.filter(
    (r) =>
      !needle ||
      `${r.sale.folio} ${r.sale.customer.name} ${r.sale.customer.businessName ?? ''} ${r.sale.customer.phone ?? ''}`
        .toLowerCase()
        .includes(needle),
  );
  const byVista: Record<Vista, typeof base> = {
    saldo: base.filter((r) => r.sale.balance > 0),
    vencidas: base.filter((r) => r.status === 'vencido'),
    pagadas: base.filter((r) => r.sale.balance <= 0),
  };
  const filtered = [...byVista[vista]].sort(
    (a, b) =>
      b.late - a.late || (a.plan.nextDueDate ?? '9999').localeCompare(b.plan.nextDueDate ?? '9999'),
  );

  const selected = ver ? rows.find((r) => r.sale.id === ver)?.sale : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || vista !== 'saldo');

  const vistaOptions: SegmentedOption<Vista>[] = [
    { value: 'saldo', label: `Con saldo · ${byVista.saldo.length}` },
    {
      value: 'vencidas',
      label: `Atrasadas · ${byVista.vencidas.length}`,
      tone: 'danger',
      tintInactive: byVista.vencidas.length > 0,
    },
    { value: 'pagadas', label: `Pagadas · ${byVista.pagadas.length}` },
  ];

  function pay(sale: SaleRow) {
    setPayTarget({
      open: true,
      target: {
        saleId: sale.id,
        folio: sale.folio,
        customerName: sale.customer.name,
        total: sale.total,
        paidAmount: sale.paidAmount,
        balance: sale.balance,
      },
    });
  }

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondaryMd = open ? 'hidden' : 'hidden md:block';
  const secondaryXl = open ? 'hidden' : 'hidden xl:block';

  return (
    <PageContainer>
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiTile
          label="Por cobrar"
          icon={Wallet}
          value={formatCurrency(receivable)}
          detail={`${openRows.length} ${openRows.length === 1 ? 'venta con saldo' : 'ventas con saldo'}`}
          onClick={() => setVistaParam(null)}
          active={vista === 'saldo'}
        />
        <KpiTile
          label="Atrasado"
          icon={CircleAlert}
          value={formatCurrency(overdue)}
          valueClassName={overdue > 0 ? 'text-danger-text' : undefined}
          detail={
            overdueRows.length === 0
              ? 'Nada atrasado'
              : `${overdueRows.length} ${overdueRows.length === 1 ? 'venta con pagos atrasados' : 'ventas con pagos atrasados'}`
          }
          onClick={() => setVistaParam('vencidas')}
          active={vista === 'vencidas'}
        />
        <KpiTile
          label="Clientes con adeudo"
          icon={UsersRound}
          value={debtors}
          detail={debtors === 0 ? 'Todos al corriente' : 'Con al menos una venta sin liquidar'}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search
            aria-hidden
            className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            strokeWidth={1.5}
          />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => setQ(e.target.value, { replace: true })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur();
            }}
            placeholder="Buscar por cliente, teléfono o folio…"
            aria-label="Buscar cuentas por cobrar"
            className="bg-bg-surface h-8 pr-9 pl-8"
          />
          <Kbd className="absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
        </div>
        <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <SegmentedControl
            variant="switch"
            className="w-max"
            aria-label="Vista"
            options={vistaOptions}
            value={vista}
            onChange={(v) => setVistaParam(v === 'saldo' ? null : v)}
          />
        </div>
      </div>

      <HybridSplit
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Cliente</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Próximo pago</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Pagos</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Estado</span>
              <span className={cn('h-5 text-right leading-5', secondaryXl)}>Pagado</span>
              <span className="h-5 text-right leading-5">Saldo</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <HandCoins size={24} strokeWidth={1.5} />
                  )
                }
                title={
                  vista === 'vencidas' && !needle
                    ? 'Nada atrasado'
                    : hasFilters
                      ? 'Sin cuentas con esos filtros'
                      : 'No hay nada por cobrar'
                }
                description={
                  vista === 'vencidas' && !needle
                    ? 'Ningún pago programado se ha pasado de su fecha.'
                    : hasFilters
                      ? 'Prueba con otra búsqueda o cambia la vista.'
                      : 'Las ventas a crédito aparecen aquí hasta que se liquidan.'
                }
                action={
                  hasFilters ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQ(null, { replace: true, clear: ['vista'] })}
                    >
                      Limpiar filtros
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map(({ sale, plan, status, late, latePayment }, i) => {
                const isSelected = sale.id === selected?.id;
                const [dot, text] = DOT[RECEIVABLE_STATUS_TONE[status]];
                return (
                  <button
                    key={sale.id}
                    type="button"
                    onClick={() => setVer(sale.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                  >
                    {isSelected && <SelectedStripe />}
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <IconCircle icon={HandCoins} tone={RECEIVABLE_STATUS_TONE[status]} />
                      <span className="min-w-0">
                        <span className="text-text-primary block truncate text-sm font-medium">
                          {sale.customer.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs tabular-nums">
                          <span className="font-mono">{sale.folio}</span> · venta del{' '}
                          {formatDate(sale.date)}
                          <span className={open ? '' : 'md:hidden'}>
                            {' '}
                            · {plan.done}/{plan.count} pagos ·{' '}
                            {late > 0
                              ? `${late} ${late === 1 ? 'día' : 'días'} de atraso`
                              : sale.pendingPayment && sale.balance > 0
                                ? 'pago pendiente'
                                : RECEIVABLE_STATUS_LABEL[status].toLowerCase()}
                          </span>
                        </span>
                      </span>
                    </span>
                    <span className={cn('tabular-nums', secondaryMd)}>
                      {sale.balance > 0 && plan.nextDueDate ? (
                        <>
                          <span
                            className={cn(
                              'block text-sm',
                              late > 0 ? 'text-danger-text' : 'text-text-secondary',
                            )}
                          >
                            {formatDate(plan.nextDueDate)}
                          </span>
                          <span className="text-text-tertiary block text-xs">
                            {formatCurrency(plan.nextDueAmount)}
                          </span>
                        </>
                      ) : (
                        <span className="text-text-tertiary text-sm">—</span>
                      )}
                    </span>
                    <span
                      className={cn('text-text-secondary text-sm tabular-nums', secondaryMd)}
                      aria-label={`${plan.done} de ${plan.count} pagos completos`}
                    >
                      {plan.done}/{plan.count}
                    </span>
                    <span className={secondaryMd}>
                      <span className={cn('inline-flex items-center gap-1.5 text-xs', text)}>
                        <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
                        {late > 0
                          ? `Atrasado · pago ${latePayment} de ${plan.count} · ${late} ${late === 1 ? 'día' : 'días'}`
                          : sale.pendingPayment && sale.balance > 0
                            ? 'Pago pendiente'
                            : RECEIVABLE_STATUS_LABEL[status]}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'text-text-secondary text-right text-sm tabular-nums',
                        secondaryXl,
                      )}
                    >
                      {formatCurrency(sale.paidAmount)}
                    </span>
                    <span className="text-right">
                      <span className="text-text-primary block text-sm font-medium tabular-nums">
                        {formatCurrency(sale.balance)}
                      </span>
                      <span className="text-text-tertiary block text-xs tabular-nums">
                        de {formatCurrency(sale.total)}
                      </span>
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'venta' : 'ventas'}
              </span>
              <span className="tabular-nums">
                Saldo {formatCurrency(filtered.reduce((sum, r) => sum + r.sale.balance, 0))}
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
              canEdit={false}
              canCancel={false}
              onClose={() => setVer(null)}
              onPay={() => pay(selected)}
              onCancel={() => undefined}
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
    </PageContainer>
  );
}
