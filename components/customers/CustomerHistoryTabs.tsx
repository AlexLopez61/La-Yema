'use client';

/**
 * Lo que la ficha del cliente sabe de su dinero y sus pedidos. Los datos se
 * piden al abrir la ficha (`getCustomerHistoryAction`), no con la lista de
 * clientes: cada bloque respeta la RLS y llega vacío sin permiso.
 *   · `CustomerDebts` — lo que debe, venta por venta, con «Abonar» y el
 *     recordatorio por WhatsApp de lo vencido (Resumen).
 *   · `RecentSales` — los últimos pedidos con su estado (Resumen).
 *   · `CustomerHistoryTab` — ventas, cotizaciones y pagos en una sola lista por
 *     fecha, con filtro.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { FileText, HandCoins, MessageCircle, Receipt, Undo2 } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { DenseList, DenseRow, IconCircle } from '@/components/shared/DetailCard';
import { PanelSubCard } from '@/components/shared/DetailPanel';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { overdueReminder, receivableDue } from '@/lib/customers/model';
import { whatsappUrl } from '@/lib/customers/phone';
import { MONEY_METHOD_LABEL } from '@/lib/finance/money';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { getCustomerHistoryAction } from '@/lib/sales/actions';
import {
  SALE_PAYMENT_STATUS_LABEL,
  SALE_PAYMENT_STATUS_TONE,
  type CustomerHistory,
  type ReceivableRow,
} from '@/lib/sales/model';
import { cn } from '@/lib/utils';

export type CustomerHistoryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CustomerHistory };

/** Carga el historial del cliente al abrir su ficha; `reload` lo vuelve a pedir (tras un abono). */
export function useCustomerHistory(
  customerId: string,
  enabled: boolean,
): { state: CustomerHistoryState; reload: () => void } {
  const [state, setState] = React.useState<CustomerHistoryState>({ status: 'loading' });
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void getCustomerHistoryAction(customerId).then((res) => {
      if (cancelled) return;
      setState(
        res.ok ? { status: 'ready', data: res.data } : { status: 'error', message: res.error },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [customerId, enabled, version]);

  const reload = React.useCallback(() => setVersion((v) => v + 1), []);
  return { state, reload };
}

function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cn('h-10', i === rows - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  );
}

function money(amount: number, muted = false) {
  return (
    <span
      className={
        muted
          ? 'text-text-tertiary text-sm tabular-nums line-through'
          : 'text-text-primary text-sm font-semibold tabular-nums'
      }
    >
      {formatCurrency(amount)}
    </span>
  );
}

const DOT_TONE = {
  success: 'bg-success-dot',
  info: 'bg-info',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-text-tertiary',
} as const;

/** Estado como punto + texto (regla del kit). */
function StatusText({ tone, label }: { tone: keyof typeof DOT_TONE; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT_TONE[tone])} />
      {label}
    </span>
  );
}

type Sale = CustomerHistory['sales'][number];

function saleStatus(s: Sale): { tone: keyof typeof DOT_TONE; label: string } {
  if (s.status === 'cancelada') return { tone: 'neutral', label: 'Cancelada' };
  return {
    tone: SALE_PAYMENT_STATUS_TONE[s.paymentStatus],
    label: SALE_PAYMENT_STATUS_LABEL[s.paymentStatus],
  };
}

function SaleRow({ sale, href }: { sale: Sale; href?: Route }) {
  const status = saleStatus(sale);
  return (
    <DenseRow
      lead={<IconCircle icon={Receipt} tone={status.tone} />}
      title={<span className="tabular-nums">{sale.folio}</span>}
      sub={
        <>
          <span className="tabular-nums">{formatDate(sale.date)}</span> ·{' '}
          <StatusText tone={status.tone} label={status.label} />
        </>
      }
      right={money(sale.total, sale.status === 'cancelada')}
      href={href}
      ariaLabel={`Ver la venta ${sale.folio}`}
      className="px-4"
    />
  );
}

// ---------------------------------------------------------------------------
// Resumen: lo que debe
// ---------------------------------------------------------------------------

export function CustomerDebts({
  state,
  customer,
  canSeeReceivables,
  canRegisterPayment,
  onPay,
}: {
  state: CustomerHistoryState;
  customer: { name: string; contactName: string | null; phone: string | null };
  canSeeReceivables: boolean;
  canRegisterPayment: boolean;
  onPay: (receivable: ReceivableRow) => void;
}) {
  if (state.status === 'loading') {
    return (
      <PanelSubCard title="Lo que debe">
        <Loading rows={2} />
      </PanelSubCard>
    );
  }
  if (state.status === 'error' || state.data.receivables.length === 0) return null;
  const { receivables } = state.data;
  const reminder = overdueReminder(customer, receivables);
  const reminderUrl = reminder ? whatsappUrl(customer.phone, reminder) : null;

  return (
    <PanelSubCard
      title={`Lo que debe · ${receivables.length}`}
      action={
        reminderUrl ? (
          <a
            href={reminderUrl}
            target="_blank"
            rel="noreferrer"
            className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex shrink-0 items-center gap-1 rounded-sm text-xs transition-colors duration-150 outline-none"
          >
            <MessageCircle className="size-3.5" strokeWidth={1.5} />
            Mandar recordatorio
          </a>
        ) : undefined
      }
    >
      <ul className="divide-border-subtle -mx-4 -mb-1 divide-y">
        {receivables.map((r) => {
          const due = receivableDue(r);
          // Folio y de cuánto arriba; cuándo tocaba pagar en su propio renglón, para
          // que en el celular no se corte la fecha.
          const body = (
            <>
              <span className="text-text-primary block truncate text-sm tabular-nums">
                <span className="font-semibold">{r.folio}</span>
                <span className="text-text-tertiary text-xs">
                  {' · de '}
                  {formatCurrency(r.total)}
                  {r.installmentsCount > 1 &&
                    ` · pago ${Math.min(r.installmentsDone + 1, r.installmentsCount)} de ${r.installmentsCount}`}
                </span>
              </span>
              <span
                className={cn(
                  'block truncate text-xs tabular-nums',
                  due.late ? 'text-destructive' : 'text-text-tertiary',
                )}
              >
                {due.text}
              </span>
            </>
          );
          return (
            <li key={r.saleId} className="flex items-center gap-3 px-4 py-2.5">
              {canSeeReceivables ? (
                <Link
                  href={`/cuentas-por-cobrar?ver=${r.saleId}` as Route}
                  aria-label={`Ver la cuenta por cobrar ${r.folio}`}
                  className="focus-visible:shadow-focus min-w-0 flex-1 rounded-sm outline-none hover:underline hover:underline-offset-2"
                >
                  {body}
                </Link>
              ) : (
                <span className="min-w-0 flex-1">{body}</span>
              )}
              <span className="flex shrink-0 flex-col items-end gap-1 @md/detail:flex-row @md/detail:items-center @md/detail:gap-3">
                {money(r.balance)}
                {canRegisterPayment && (
                  <Button variant="outline" size="xs" onClick={() => onPay(r)}>
                    Abonar
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </PanelSubCard>
  );
}

// ---------------------------------------------------------------------------
// Resumen: últimos pedidos
// ---------------------------------------------------------------------------

export function RecentSales({
  state,
  canSeeSales,
  onSeeAll,
}: {
  state: CustomerHistoryState;
  canSeeSales: boolean;
  onSeeAll: () => void;
}) {
  if (state.status !== 'ready' || state.data.sales.length === 0) return null;
  return (
    <PanelSubCard
      title="Últimos pedidos"
      action={
        <button
          type="button"
          onClick={onSeeAll}
          className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm text-xs transition-colors duration-150 outline-none"
        >
          Ver historial
        </button>
      }
    >
      <DenseList className="-mx-4 -mb-1 mt-0 border-t-0">
        {state.data.sales.slice(0, 3).map((s) => (
          <SaleRow
            key={s.id}
            sale={s}
            href={canSeeSales ? (`/pedidos?ver=${s.id}` as Route) : undefined}
          />
        ))}
      </DenseList>
    </PanelSubCard>
  );
}

// ---------------------------------------------------------------------------
// Historial
// ---------------------------------------------------------------------------

type Kind = 'ventas' | 'cotizaciones' | 'pagos';

export function CustomerHistoryTab({
  state,
  canSeeSales,
  canSeeQuotes,
}: {
  state: CustomerHistoryState;
  canSeeSales: boolean;
  canSeeQuotes: boolean;
}) {
  const [kind, setKind] = React.useState<'todo' | Kind>('todo');
  if (state.status === 'loading') {
    return (
      <div className="p-4">
        <Loading />
      </div>
    );
  }
  if (state.status === 'error') {
    return <EmptyState className="min-h-[220px]" variant="error" title={state.message} />;
  }
  const { sales, quotes, payments } = state.data;
  if (sales.length === 0 && quotes.length === 0 && payments.length === 0) {
    return (
      <EmptyState
        className="min-h-[220px]"
        title="Sin movimientos todavía"
        description="Las ventas, cotizaciones y pagos de este cliente aparecerán aquí."
      />
    );
  }

  // Una sola lista por fecha; a igual fecha, la venta antes que su pago.
  const order: Record<Kind, number> = { ventas: 0, cotizaciones: 1, pagos: 2 };
  const entries = [
    ...sales.map((s) => ({ kind: 'ventas' as const, key: `v-${s.id}`, date: s.date, sale: s })),
    ...quotes.map((c) => ({
      kind: 'cotizaciones' as const,
      key: `c-${c.id}`,
      date: c.date,
      quote: c,
    })),
    ...payments.map((p) => ({
      kind: 'pagos' as const,
      key: `p-${p.id}`,
      date: p.date,
      payment: p,
    })),
  ]
    .filter((e) => kind === 'todo' || e.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date) || order[a.kind] - order[b.kind]);
  const activeSales = sales.filter((s) => s.status !== 'cancelada');
  const counts: Record<Kind, number> = {
    ventas: sales.length,
    cotizaciones: quotes.length,
    pagos: payments.length,
  };
  const kinds = (['ventas', 'cotizaciones', 'pagos'] as const).filter((k) => counts[k] > 0);
  const kindLabel: Record<Kind, string> = {
    ventas: 'Ventas',
    cotizaciones: 'Cotizaciones',
    pagos: 'Pagos',
  };

  return (
    <div className="pb-1">
      <div className="space-y-2 px-4 pt-4 pb-2">
        {kinds.length > 1 && (
          <SegmentedControl
            aria-label="Qué ver"
            className="w-max"
            options={[
              { value: 'todo', label: 'Todo' },
              ...kinds.map((k) => ({ value: k, label: `${kindLabel[k]} · ${counts[k]}` })),
            ]}
            value={kind}
            onChange={setKind}
          />
        )}
        {activeSales.length > 0 && (
          <p className="text-text-tertiary text-xs tabular-nums">
            Compró {formatCurrency(activeSales.reduce((sum, s) => sum + s.total, 0))} en{' '}
            {activeSales.length} {activeSales.length === 1 ? 'venta' : 'ventas'}
            {sales.length > activeSales.length &&
              ` · ${sales.length - activeSales.length} ${sales.length - activeSales.length === 1 ? 'cancelada' : 'canceladas'}`}
          </p>
        )}
      </div>
      <DenseList className="mt-0 border-t-0">
        {entries.map((e) =>
          e.kind === 'ventas' ? (
            <SaleRow
              key={e.key}
              sale={e.sale}
              href={canSeeSales ? (`/pedidos?ver=${e.sale.id}` as Route) : undefined}
            />
          ) : e.kind === 'cotizaciones' ? (
            <DenseRow
              key={e.key}
              lead={<IconCircle icon={FileText} />}
              title={<span className="tabular-nums">{e.quote.folio}</span>}
              sub={
                <>
                  <span className="tabular-nums">{formatDate(e.quote.date)}</span> · Cotización
                </>
              }
              right={money(e.quote.total)}
              href={canSeeQuotes ? (`/cotizaciones?ver=${e.quote.id}` as Route) : undefined}
              ariaLabel={`Ver la cotización ${e.quote.folio}`}
              className="px-4"
            />
          ) : (
            <DenseRow
              key={e.key}
              lead={
                <IconCircle
                  icon={e.payment.kind === 'devolucion' ? Undo2 : HandCoins}
                  tone={e.payment.kind === 'devolucion' ? 'warning' : 'success'}
                />
              }
              title={
                <>
                  {e.payment.kind === 'devolucion' ? 'Devolución' : 'Pago'} ·{' '}
                  <span className="tabular-nums">{e.payment.saleFolio}</span>
                </>
              }
              sub={
                <>
                  <span className="tabular-nums">{formatDate(e.payment.date)}</span> ·{' '}
                  {MONEY_METHOD_LABEL[e.payment.method]}
                </>
              }
              right={money(e.payment.kind === 'devolucion' ? -e.payment.amount : e.payment.amount)}
              className="px-4"
            />
          ),
        )}
      </DenseList>
    </div>
  );
}
