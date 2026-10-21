'use client';

/**
 * Pedidos · M2 lista + ficha en panel (`?ver=`). Una fila por pedido
 * (cotización y su venta) con tres estados independientes, como en los
 * sistemas de pedidos de las distribuidoras: Pedido (cotizado → confirmado →
 * cerrado), Entrega y Cobro. Las pestañas son colas de trabajo: Abiertos ·
 * Por confirmar · Por entregar · Por cobrar (sin periodo: lo pendiente no
 * depende del mes) · Cerrados · Todos (del periodo, con `MonthPicker` en la
 * URL). Búsqueda, cliente y zona filtran en el cliente (`?q&cliente&zona`).
 * Reemplaza a Ventas y Cotizaciones; Entregas y Cuentas por cobrar siguen
 * como mesas de trabajo y abren el mismo pedido.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ClipboardList, Plus, SearchX } from 'lucide-react';
import { toast } from 'sonner';

import { OrderDetail, type OrderDetailActions } from '@/components/orders/OrderDetail';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { ConvertQuoteModal } from '@/components/quotes/ConvertQuoteModal';
import { LostQuoteModal } from '@/components/quotes/LostQuoteModal';
import { PaymentSheet } from '@/components/receivables/PaymentSheet';
import { CancelSaleModal } from '@/components/sales/CancelSaleModal';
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
import { StatusPill } from '@/components/shared/StatusPill';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import {
  deliveryPill,
  inQueue,
  isOrderQueue,
  ORDER_QUEUE_HINT,
  ORDER_QUEUE_LABEL,
  ORDER_QUEUES,
  orderPill,
  paymentPill,
  queueSort,
  queueUsesPeriod,
  type OrderPill,
  type OrderQueue,
  type OrderRow,
} from '@/lib/orders/model';
import { markQuoteSentAction, reopenQuoteAction } from '@/lib/quotes/actions';
import type { QuoteRow } from '@/lib/quotes/model';
import {
  refundModeOf,
  type NoteCustomerCredit,
  type PaymentTarget,
  type SaleRow,
} from '@/lib/sales/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1fr)_124px_112px] lg:grid-cols-[minmax(0,1.3fr)_112px_140px_136px_112px] xl:grid-cols-[minmax(0,1.3fr)_88px_112px_140px_136px_120px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';
const NEW_NOTE: Route = '/ventas/nueva';

const EMPTY: Record<OrderQueue, { title: string; description: string }> = {
  abiertos: {
    title: 'No hay pedidos abiertos',
    description: 'Todo lo cotizado ya se confirmó, se entregó y se cobró.',
  },
  confirmar: {
    title: 'No hay nada por confirmar',
    description:
      'Los pedidos que mandan los vendedores y las cotizaciones sin respuesta aparecen aquí.',
  },
  entregar: {
    title: 'No hay entregas pendientes',
    description: 'Las ventas a domicilio sin entregar aparecen aquí.',
  },
  cobrar: {
    title: 'No hay saldos por cobrar',
    description: 'Las ventas con saldo aparecen aquí, las atrasadas primero.',
  },
  cerrados: {
    title: 'Sin pedidos cerrados en el periodo',
    description: 'Un pedido se cierra cuando está entregado y cobrado.',
  },
  todos: {
    title: 'Sin pedidos en el periodo',
    description: 'Prueba con otro mes.',
  },
};

function Pill({ pill }: { pill: OrderPill | null }) {
  if (!pill) return <span className="text-text-disabled text-sm">—</span>;
  return <StatusPill tone={pill.tone}>{pill.label}</StatusPill>;
}

function folios(o: OrderRow): string {
  return [o.sale?.folio, o.quote?.folio].filter(Boolean).join(' · ');
}

/**
 * Estado en una línea para filas angostas (celular o con la ficha abierta),
 * donde no caben las columnas: la entrega y el cobro de una venta, o el
 * estado de la cotización. En coral si algo va atrasado.
 */
function compactStatus(o: OrderRow, today: string): { text: string; alert: boolean } {
  if (o.stage === 'pedido') {
    return { text: `Pedido de ${o.createdByName ?? 'un vendedor'}`, alert: false };
  }
  if (!o.sale || o.sale.cancelled) return { text: orderPill(o).label, alert: false };
  const pills = [deliveryPill(o, today), paymentPill(o)].filter((p): p is OrderPill => p !== null);
  return {
    text: pills.map((p, i) => (i === 0 ? p.label : p.label.toLowerCase())).join(' · '),
    alert: pills.some((p) => p.tone === 'danger'),
  };
}

export function OrdersView({
  orders,
  outsideOrder,
  warehouses,
  defaultWarehouseId,
  credit,
  zones,
  range,
  today,
}: {
  orders: OrderRow[];
  /** El pedido de `?ver=` cuando no está en la lista (otro periodo). */
  outsideOrder: OrderRow | null;
  /** Almacenes activos, para confirmar una cotización (con `ventas.crear`). */
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  credit: Record<string, NoteCustomerCredit>;
  /** Zonas activas, para una dirección nueva al confirmar. */
  zones: { id: string; name: string }[];
  range: DateRangeValue;
  today: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const permissions = usePermissions();
  const canNewNote = permissions.has('ventas.crear') || permissions.has('cotizaciones.crear');
  const canSell = permissions.has('ventas.crear') && warehouses.length > 0;
  const [isPending, startTransition] = React.useTransition();

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVista] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const [clienteParam, setCliente] = useShallowSearchParam('cliente');
  const [zonaParam, setZona] = useShallowSearchParam('zona');
  const vista: OrderQueue = isOrderQueue(vistaParam) ? vistaParam : 'abiertos';
  const query = q ?? '';

  const [payTarget, setPayTarget] = React.useState<{ open: boolean; target: PaymentTarget | null }>(
    { open: false, target: null },
  );
  const [cancelTarget, setCancelTarget] = React.useState<SaleRow | null>(null);
  const [convertTarget, setConvertTarget] = React.useState<QuoteRow | null>(null);
  const [lostTarget, setLostTarget] = React.useState<QuoteRow | null>(null);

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

  // Filtros del cliente (búsqueda, cliente y zona) antes de las colas.
  const needle = query.trim().toLowerCase();
  const base = orders.filter(
    (o) =>
      (!needle ||
        `${o.customer.name} ${o.customer.contactName ?? ''} ${folios(o)}`
          .toLowerCase()
          .includes(needle)) &&
      (!clienteParam || o.customer.id === clienteParam) &&
      (!zonaParam || o.zone?.id === zonaParam),
  );
  const period = { from: range.from, to: range.to };
  const filtered = base.filter((o) => inQueue(o, vista, period)).sort(queueSort(vista, today));

  const matches = (o: OrderRow) => o.id === ver || o.sale?.id === ver || o.quote?.id === ver;
  const selected = ver
    ? (orders.find(matches) ?? (outsideOrder && matches(outsideOrder) ? outsideOrder : undefined))
    : undefined;
  const open = selected !== undefined;

  const vistaOptions: SegmentedOption<OrderQueue>[] = ORDER_QUEUES.map((v) => ({
    value: v,
    label: `${ORDER_QUEUE_LABEL[v]} · ${base.filter((o) => inQueue(o, v, period)).length}`,
  }));

  const customerOptions: FilterOption[] = [
    ...new Map(
      orders.filter((o) => o.customer.id).map((o) => [o.customer.id!, o.customer.name]),
    ).entries(),
  ]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  const zoneOptions: FilterOption[] = [
    ...new Map(
      orders.flatMap((o) => (o.zone ? [[o.zone.id, o.zone.name] as const] : [])),
    ).entries(),
  ]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  const applied = [
    {
      key: 'cliente',
      label: 'Cliente',
      text: customerOptions.find((o) => o.value === clienteParam)?.label,
      clear: () => setCliente(null, { replace: true }),
    },
    {
      key: 'zona',
      label: 'Zona',
      text: zoneOptions.find((o) => o.value === zonaParam)?.label,
      clear: () => setZona(null, { replace: true }),
    },
  ].filter((f) => f.text);
  const hasFilters = Boolean(needle || applied.length > 0);

  function clearFilters() {
    setQ(null, { replace: true, clear: ['cliente', 'zona'] });
  }

  // --- Acciones de la ficha ------------------------------------------------
  function publicUrl(quote: QuoteRow): string {
    return `${window.location.origin}/c/${quote.publicToken}`;
  }
  async function markSent(quote: QuoteRow) {
    if (quote.status !== 'borrador') return;
    const res = await markQuoteSentAction(quote.id);
    if (res.ok) router.refresh();
  }
  async function copyLink(quote: QuoteRow) {
    try {
      await navigator.clipboard.writeText(publicUrl(quote));
      toast.success('Link de la cotización copiado');
      void markSent(quote);
    } catch {
      toast.error('No se pudo copiar el link');
    }
  }
  async function share(quote: QuoteRow) {
    if (typeof navigator.share !== 'function') {
      await copyLink(quote);
      return;
    }
    try {
      await navigator.share({
        title: `Cotización ${quote.folio}`,
        text: `Cotización ${quote.folio} de LA YEMA por ${formatCurrency(quote.total)}, válida hasta el ${formatDate(quote.validUntil)}.`,
        url: publicUrl(quote),
      });
      void markSent(quote);
    } catch (error) {
      // El usuario cerró la hoja de compartir: no es un error.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copyLink(quote);
    }
  }
  async function reopen(quote: QuoteRow) {
    const res = await reopenQuoteAction(quote.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${quote.folio} reabierta`);
    router.refresh();
  }

  const actions: OrderDetailActions = {
    sale: {
      canPay: permissions.has('cobranza.registrar_abono'),
      canEdit: permissions.has('ventas.modificar'),
      canCancel: permissions.has('ventas.cancelar'),
    },
    quote: {
      canEdit: permissions.has('cotizaciones.editar'),
      canCreate: permissions.has('cotizaciones.crear'),
      canSell,
      canSeeSales: permissions.has('ventas.ver'),
    },
    onPay: (sale) =>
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
      }),
    onCancelSale: setCancelTarget,
    onShare: (quote) => void share(quote),
    onCopyLink: (quote) => void copyLink(quote),
    onConvert: setConvertTarget,
    onMarkLost: setLostTarget,
    onReopen: (quote) => void reopen(quote),
  };

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const col = (from: 'md' | 'lg' | 'xl') => (open ? 'hidden' : `hidden ${from}:block`);
  const activeTotal = filtered
    .filter((o) => o.stage !== 'cancelado' && o.stage !== 'perdida')
    .reduce((sum, o) => sum + o.total, 0);
  const pendingTotal = filtered.reduce((sum, o) => sum + o.balance, 0);

  const newNoteButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} asChild>
      <Link href={NEW_NOTE}>
        <Plus className="size-3.5" strokeWidth={1.5} />
        Nueva nota
      </Link>
    </Button>
  );

  return (
    <PageContainer>
      <HybridSplit
        onClose={() => setVer(null)}
        listClassName="shadow-md"
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <TableToolbar
              title="Pedidos"
              action={canNewNote ? newNoteButton('default') : undefined}
              actionInBar
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar por cliente o folio…',
                ariaLabel: 'Buscar pedidos por cliente o folio',
              }}
              controls={
                queueUsesPeriod(vista) ? (
                  <MonthPicker value={range} onChange={setRange} className="h-9" />
                ) : undefined
              }
              filtersTitle="Filtros de pedidos"
              filtersHint="Aplican a todas las colas."
              filters={
                <>
                  <FilterCombobox
                    label="Cliente"
                    allLabel="Todos"
                    options={customerOptions}
                    value={clienteParam ?? undefined}
                    onChange={(v) => setCliente(v ?? null, { replace: true })}
                    searchPlaceholder="Buscar cliente…"
                  />
                  <FilterSelect
                    label="Zona"
                    allLabel="Todas"
                    options={zoneOptions}
                    value={zonaParam ?? undefined}
                    onChange={(v) => setZona(v ?? null, { replace: true })}
                  />
                </>
              }
              applied={applied}
              views={
                <SegmentedControl
                  variant="glass"
                  className="w-max"
                  aria-label="Cola de pedidos"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => setVista(v === 'abiertos' ? null : v, { replace: true })}
                />
              }
              hint={ORDER_QUEUE_HINT[vista]}
              busy={isPending}
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Pedido</span>
              <span className={cn('h-5 leading-5', col('xl'))}>Fecha</span>
              <span className={cn('h-5 leading-5', col('md'))}>Estado</span>
              <span className={cn('h-5 leading-5', col('lg'))}>Entrega</span>
              <span className={cn('h-5 leading-5', col('lg'))}>Cobro</span>
              <span className="h-5 text-right leading-5">Total</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <ClipboardList size={24} strokeWidth={1.5} />
                  )
                }
                title={hasFilters ? 'Sin pedidos con esos filtros' : EMPTY[vista].title}
                description={
                  hasFilters
                    ? 'Prueba con otra búsqueda o limpia los filtros.'
                    : EMPTY[vista].description
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : canNewNote && vista !== 'cerrados' ? (
                    newNoteButton('outline')
                  ) : undefined
                }
              />
            ) : (
              filtered.map((o, i) => {
                const isSelected = o.id === selected?.id;
                const closed = o.stage === 'cancelado' || o.stage === 'perdida';
                const stagePill = orderPill(o);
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
                      // Cancelada: ya no cuenta. Atenuada y sin color hasta que se abre.
                      o.stage === 'cancelado' && !isSelected && 'opacity-55 grayscale',
                      grid,
                    )}
                  >
                    <span className="flex min-h-10 min-w-0 items-center gap-3 py-1">
                      <IconCircle icon={ClipboardList} tone={stagePill.tone} />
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
                          <span
                            className={cn('tabular-nums', open ? 'hidden' : 'hidden lg:inline')}
                          >
                            {folios(o)}
                          </span>
                          <span className={cn('tabular-nums', !open && 'lg:hidden')}>
                            {o.sale?.folio ?? o.quote?.folio}
                          </span>
                          <span className={open ? 'hidden' : 'hidden lg:inline xl:hidden'}>
                            {' '}
                            · {formatDate(o.date)}
                          </span>
                          {o.stage === 'pedido' && o.createdByName && (
                            <span className={open ? 'hidden' : 'hidden lg:inline'}>
                              {' '}
                              · de {o.createdByName}
                            </span>
                          )}
                        </span>
                        <span
                          className={cn(
                            'block truncate text-xs',
                            status.alert ? 'text-destructive' : 'text-text-secondary',
                            !open && 'lg:hidden',
                          )}
                        >
                          {status.text}
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary text-sm tabular-nums', col('xl'))}>
                      {formatDate(o.date)}
                    </span>
                    <span className={col('md')}>
                      <Pill pill={stagePill} />
                    </span>
                    <span className={col('lg')}>
                      <Pill pill={deliveryPill(o, today)} />
                    </span>
                    <span className={col('lg')}>
                      <Pill pill={paymentPill(o)} />
                    </span>
                    <span className="text-right">
                      <span
                        className={cn(
                          'block text-sm font-semibold tabular-nums',
                          closed ? 'text-text-tertiary line-through' : 'text-text-primary',
                        )}
                      >
                        {formatCurrency(o.total)}
                      </span>
                      {o.balance > 0 && (
                        <span className="text-text-tertiary block text-xs tabular-nums">
                          saldo {formatCurrency(o.balance)}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'pedido' : 'pedidos'}
              </span>
              <span className="tabular-nums">
                {formatCurrency(activeTotal)}
                {pendingTotal > 0 && ` · por cobrar ${formatCurrency(pendingTotal)}`}
              </span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <OrderDetail
              key={selected.id}
              order={selected}
              today={today}
              actions={actions}
              onClose={() => setVer(null)}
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
      <ConvertQuoteModal
        quote={convertTarget}
        warehouses={warehouses}
        defaultWarehouseId={defaultWarehouseId}
        credit={convertTarget ? credit[convertTarget.customer.id] : undefined}
        canExceedCredit={permissions.has('ventas.exceder_credito')}
        zones={zones}
        onOpenChange={(o) => {
          if (!o) setConvertTarget(null);
        }}
      />
      <LostQuoteModal
        quote={
          lostTarget
            ? { id: lostTarget.id, folio: lostTarget.folio, customerName: lostTarget.customer.name }
            : null
        }
        onOpenChange={(o) => {
          if (!o) setLostTarget(null);
        }}
      />
    </PageContainer>
  );
}
