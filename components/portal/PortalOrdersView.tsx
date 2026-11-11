'use client';

/**
 * Portal de vendedores · Mis pedidos (M2 lista + ficha en panel, `?ver=`). Lo
 * que levantó el vendedor, con las mismas etapas que Pedidos pero dichas para
 * él: Abiertos · Por confirmar (lo espera la oficina) · Por entregar · Todos
 * (del periodo, con `MonthPicker` en la URL). La búsqueda filtra en el cliente.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ClipboardPen, Plus, SearchX } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PortalOrderDetail } from '@/components/portal/PortalOrderDetail';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { IconCircle } from '@/components/shared/DetailCard';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { MonthPicker } from '@/components/shared/MonthPicker';
import { StatusPill } from '@/components/shared/StatusPill';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { officeOrderFormHref } from '@/lib/navigation';
import { deliveryPill, type OrderPill, type OrderRow } from '@/lib/orders/model';
import {
  inPortalQueue,
  isPortalQueue,
  PORTAL_QUEUE_HINT,
  PORTAL_QUEUE_LABEL,
  PORTAL_QUEUES,
  portalOrderPill,
  portalQueueUsesPeriod,
  type PortalOrder,
  type PortalQueue,
} from '@/lib/portal/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1fr)_132px_112px] lg:grid-cols-[minmax(0,1.4fr)_96px_132px_148px_112px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';
const NEW_ORDER = '/portal/nuevo' as Route;

const EMPTY: Record<PortalQueue, { title: string; description: string }> = {
  abiertos: {
    title: 'No tienes nada abierto',
    description: 'Lo que levantes y todavía no llegue al cliente aparece aquí.',
  },
  confirmar: {
    title: 'La oficina ya confirmó todo',
    description: 'Los pedidos que mandes y esperen confirmación aparecen aquí.',
  },
  entregar: {
    title: 'Nada pendiente de entregar',
    description: 'Lo confirmado que todavía no llega al cliente aparece aquí.',
  },
  todos: { title: 'Sin pedidos en el periodo', description: 'Prueba con otro mes.' },
};

function Pill({ pill }: { pill: OrderPill | null }) {
  if (!pill) return <span className="text-text-disabled text-sm">—</span>;
  return <StatusPill tone={pill.tone}>{pill.label}</StatusPill>;
}

/** El estado en una línea para filas angostas (celular o con la ficha abierta). */
function compactStatus(o: OrderRow, today: string): { text: string; alert: boolean } {
  const stage = portalOrderPill(o);
  const delivery = o.sale ? deliveryPill(o, today) : null;
  return {
    text: [stage.label, delivery?.label.toLowerCase()].filter(Boolean).join(' · '),
    alert: delivery?.tone === 'danger',
  };
}

export function PortalOrdersView({
  orders,
  outsideOrder,
  range,
  today,
}: {
  orders: PortalOrder[];
  /** El pedido de `?ver=` cuando no está en la lista (de otro, o de otro periodo). */
  outsideOrder: PortalOrder | null;
  range: DateRangeValue;
  today: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const permissions = usePermissions();
  // Quien también es la oficina (el Vendedor admin) captura en la de la oficina.
  const newOrderHref = officeOrderFormHref(permissions, { kind: 'pedido' }) ?? NEW_ORDER;
  const [isPending, startTransition] = React.useTransition();
  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVista] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const vista: PortalQueue = isPortalQueue(vistaParam) ? vistaParam : 'abiertos';
  const query = q ?? '';

  function setRange(next: DateRangeValue) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('desde');
    params.delete('hasta');
    params.delete('preset');
    if (next.preset === 'all_time') params.set('preset', 'all_time');
    else {
      params.set('desde', next.from);
      params.set('hasta', next.to);
    }
    const qs = params.toString();
    startTransition(() =>
      router.replace((qs ? `${pathname}?${qs}` : pathname) as Route, { scroll: false }),
    );
  }

  const needle = query.trim().toLowerCase();
  const base = orders.filter(
    (o) =>
      !needle ||
      `${o.customer.name} ${o.customer.contactName ?? ''} ${o.quote?.folio ?? ''} ${o.sale?.folio ?? ''}`
        .toLowerCase()
        .includes(needle),
  );
  const period = { from: range.from, to: range.to };
  const filtered = base.filter((o) => inPortalQueue(o, vista, period));

  const matches = (o: OrderRow) => o.id === ver || o.sale?.id === ver || o.quote?.id === ver;
  const selected = ver
    ? (orders.find(matches) ?? (outsideOrder && matches(outsideOrder) ? outsideOrder : undefined))
    : undefined;
  const open = selected !== undefined;

  const vistaOptions: SegmentedOption<PortalQueue>[] = PORTAL_QUEUES.map((v) => ({
    value: v,
    label: `${PORTAL_QUEUE_LABEL[v]} · ${base.filter((o) => inPortalQueue(o, v, period)).length}`,
  }));

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const col = (from: 'md' | 'lg') => (open ? 'hidden' : `hidden ${from}:block`);
  const total = filtered
    .filter((o) => o.stage !== 'cancelado' && o.stage !== 'perdida')
    .reduce((sum, o) => sum + o.total, 0);

  const newButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} asChild>
      <Link href={newOrderHref}>
        <Plus className="size-3.5" strokeWidth={1.5} />
        Nuevo pedido
      </Link>
    </Button>
  );

  return (
    <PageContainer>
      <HybridSplit
        onClose={() => setVer(null)}
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <TableToolbar
              title="Mis pedidos"
              action={newButton('default')}
              actionInBar
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar por cliente o folio…',
                ariaLabel: 'Buscar mis pedidos por cliente o folio',
              }}
              controls={
                portalQueueUsesPeriod(vista) ? (
                  <MonthPicker value={range} onChange={setRange} className="h-9" />
                ) : undefined
              }
              views={
                <SegmentedControl
                  variant="glass"
                  className="w-max"
                  aria-label="Vista de mis pedidos"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => setVista(v === 'abiertos' ? null : v, { replace: true })}
                />
              }
              hint={PORTAL_QUEUE_HINT[vista]}
              busy={isPending}
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Pedido</span>
              <span className={cn('h-5 leading-5', col('lg'))}>Fecha</span>
              <span className={cn('h-5 leading-5', col('md'))}>Estado</span>
              <span className={cn('h-5 leading-5', col('lg'))}>Entrega</span>
              <span className="h-5 text-right leading-5">Total</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  needle ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <ClipboardPen size={24} strokeWidth={1.5} />
                  )
                }
                title={needle ? 'Sin pedidos con esa búsqueda' : EMPTY[vista].title}
                description={needle ? 'Prueba con otro nombre o folio.' : EMPTY[vista].description}
                action={
                  needle ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQ(null, { replace: true })}
                    >
                      Limpiar búsqueda
                    </Button>
                  ) : (
                    newButton('outline')
                  )
                }
              />
            ) : (
              filtered.map((o, i) => {
                const isSelected = o.id === selected?.id;
                const closed = o.stage === 'cancelado' || o.stage === 'perdida';
                const pill = portalOrderPill(o);
                const status = compactStatus(o, today);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setVer(o.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn(
                      'w-full',
                      tableRowClass(isSelected, i % 2 === 1),
                      'border-b-0',
                      isSelected && 'bg-bg-overlay',
                      grid,
                    )}
                  >
                    <span className="flex min-h-10 min-w-0 items-center gap-3 py-1">
                      <IconCircle icon={ClipboardPen} tone={pill.tone} />
                      <span className="min-w-0">
                        <span
                          className={cn(
                            'block truncate text-sm font-semibold',
                            closed ? 'text-text-tertiary' : 'text-text-primary',
                          )}
                        >
                          {o.customer.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="tabular-nums">{o.sale?.folio ?? o.quote?.folio}</span>
                          <span className={open ? '' : 'lg:hidden'}> · {formatDate(o.date)}</span>
                        </span>
                        <span
                          className={cn(
                            'block truncate text-xs',
                            status.alert ? 'text-destructive' : 'text-text-secondary',
                            !open && 'md:hidden',
                          )}
                        >
                          {status.text}
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary text-sm tabular-nums', col('lg'))}>
                      {formatDate(o.date)}
                    </span>
                    <span className={col('md')}>
                      <Pill pill={pill} />
                    </span>
                    <span className={col('lg')}>
                      <Pill pill={deliveryPill(o, today)} />
                    </span>
                    <span
                      className={cn(
                        'text-right text-sm font-semibold tabular-nums',
                        closed ? 'text-text-tertiary line-through' : 'text-text-primary',
                      )}
                    >
                      {formatCurrency(o.total)}
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'pedido' : 'pedidos'}
              </span>
              <span className="tabular-nums">{formatCurrency(total)}</span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <PortalOrderDetail
              key={selected.id}
              order={selected}
              today={today}
              onClose={() => setVer(null)}
            />
          ) : null
        }
      />
    </PageContainer>
  );
}
