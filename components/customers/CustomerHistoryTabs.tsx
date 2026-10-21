'use client';

/**
 * Contenido de las tabs Historial y Adeudos de la ficha del cliente. Los datos
 * se piden al abrir la tab (`getCustomerHistoryAction`), no con la lista de
 * clientes: cada bloque respeta la RLS y llega vacío sin permiso.
 */

import * as React from 'react';
import type { Route } from 'next';
import { FileText, HandCoins, Receipt, Undo2, Wallet } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { DenseList, DenseRow, IconCircle } from '@/components/shared/DetailCard';
import { PanelTile } from '@/components/shared/DetailPanel';
import { Skeleton } from '@/components/ui/skeleton';
import { MONEY_METHOD_LABEL } from '@/lib/finance/money';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { getCustomerHistoryAction } from '@/lib/sales/actions';
import {
  RECEIVABLE_STATUS_LABEL,
  RECEIVABLE_STATUS_TONE,
  SALE_PAYMENT_STATUS_LABEL,
  SALE_PAYMENT_STATUS_TONE,
  type CustomerHistory,
} from '@/lib/sales/model';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CustomerHistory };

/** Carga el historial del cliente cuando se abre una de sus tabs (no con la lista). */
export function useCustomerHistory(customerId: string, enabled: boolean): State {
  const [state, setState] = React.useState<State>({ status: 'loading' });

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
  }, [customerId, enabled]);

  return state;
}

function Loading() {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-2/3" />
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

export function CustomerHistoryTab({
  state,
  canSeeSales,
  canSeeQuotes,
}: {
  state: State;
  canSeeSales: boolean;
  canSeeQuotes: boolean;
}) {
  if (state.status === 'loading') return <Loading />;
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

  return (
    <div className="space-y-1 pb-1">
      {sales.length > 0 && (
        <Section title="Ventas">
          {sales.map((s) => (
            <DenseRow
              key={s.id}
              lead={
                <IconCircle
                  icon={Receipt}
                  tone={
                    s.status === 'cancelada' ? 'neutral' : SALE_PAYMENT_STATUS_TONE[s.paymentStatus]
                  }
                />
              }
              title={<span className="tabular-nums">{formatDate(s.date)}</span>}
              sub={
                <>
                  <span className="tabular-nums">{s.folio}</span> ·{' '}
                  {s.status === 'cancelada'
                    ? 'cancelada'
                    : SALE_PAYMENT_STATUS_LABEL[s.paymentStatus].toLowerCase()}
                </>
              }
              right={money(s.total, s.status === 'cancelada')}
              href={canSeeSales ? (`/pedidos?ver=${s.id}` as Route) : undefined}
              ariaLabel={`Ver la venta ${s.folio}`}
              className="px-4"
            />
          ))}
        </Section>
      )}
      {quotes.length > 0 && (
        <Section title="Cotizaciones">
          {quotes.map((c) => (
            <DenseRow
              key={c.id}
              lead={<IconCircle icon={FileText} />}
              title={<span className="tabular-nums">{formatDate(c.date)}</span>}
              sub={<span className="tabular-nums">{c.folio}</span>}
              right={money(c.total)}
              href={canSeeQuotes ? (`/pedidos?ver=${c.id}` as Route) : undefined}
              ariaLabel={`Ver la cotización ${c.folio}`}
              className="px-4"
            />
          ))}
        </Section>
      )}
      {payments.length > 0 && (
        <Section title="Pagos">
          {payments.map((p) => (
            <DenseRow
              key={p.id}
              lead={
                <IconCircle
                  icon={p.kind === 'devolucion' ? Undo2 : HandCoins}
                  tone={p.kind === 'devolucion' ? 'warning' : 'success'}
                />
              }
              title={<span className="tabular-nums">{formatDate(p.date)}</span>}
              sub={
                <>
                  {p.kind === 'devolucion' ? 'Devolución · ' : ''}
                  {MONEY_METHOD_LABEL[p.method]} ·{' '}
                  <span className="tabular-nums">{p.saleFolio}</span>
                </>
              }
              right={money(p.kind === 'devolucion' ? -p.amount : p.amount)}
              className="px-4"
            />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="text-text-tertiary px-4 pt-4 pb-1 text-xs">{title}</h4>
      <DenseList className="mt-0 border-t-0">{children}</DenseList>
    </section>
  );
}

export function CustomerDebtsTab({
  state,
  creditLimit,
  canSeeReceivables,
}: {
  state: State;
  creditLimit: number;
  canSeeReceivables: boolean;
}) {
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') {
    return <EmptyState className="min-h-[220px]" variant="error" title={state.message} />;
  }
  const { balance, overdueBalance, receivables } = state.data;
  if (receivables.length === 0) {
    return (
      <EmptyState
        className="min-h-[220px]"
        icon={<Wallet size={24} strokeWidth={1.5} />}
        title="Sin adeudos"
        description="Este cliente no tiene ventas a crédito pendientes de pago."
      />
    );
  }
  const available = Math.max(creditLimit - balance, 0);

  return (
    <div>
      <div className="p-4">
        <PanelTile
          label="Debe"
          value={formatCurrency(balance)}
          valueClassName={overdueBalance > 0 ? 'text-danger-text' : undefined}
          sub={
            overdueBalance > 0
              ? `${formatCurrency(overdueBalance)} atrasado · crédito disponible ${formatCurrency(available)}`
              : `Al corriente · crédito disponible ${formatCurrency(available)}`
          }
        />
      </div>
      <DenseList className="mt-0">
        {receivables.map((r) => (
          <DenseRow
            key={r.saleId}
            lead={<IconCircle icon={HandCoins} tone={RECEIVABLE_STATUS_TONE[r.status]} />}
            title={
              <span className="tabular-nums">
                {r.nextDueDate
                  ? `${
                      r.pendingPayment
                        ? 'Por cobrar desde el'
                        : r.installmentsCount > 1
                          ? 'Próximo pago'
                          : r.daysLate > 0
                            ? 'Venció el'
                            : 'Vence el'
                    } ${formatDate(r.nextDueDate)}`
                  : formatDate(r.date)}
              </span>
            }
            sub={
              <>
                <span className="tabular-nums">{r.folio}</span> ·{' '}
                {r.installmentsCount > 1 && `${r.installmentsDone}/${r.installmentsCount} pagos · `}
                {r.daysLate > 0
                  ? `${r.daysLate} ${r.daysLate === 1 ? 'día' : 'días'} de atraso`
                  : RECEIVABLE_STATUS_LABEL[r.status].toLowerCase()}{' '}
                · de {formatCurrency(r.total)}
              </>
            }
            right={money(r.balance)}
            href={canSeeReceivables ? (`/cuentas-por-cobrar?ver=${r.saleId}` as Route) : undefined}
            ariaLabel={`Ver la cuenta por cobrar ${r.folio}`}
            className="px-4"
          />
        ))}
      </DenseList>
    </div>
  );
}
