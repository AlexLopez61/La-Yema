'use client';

/**
 * Cotizaciones · M2 lista + ficha en panel (`?ver=`). Lo que se le propone al
 * cliente antes de que diga que sí: se arma con «Nueva cotización», se manda
 * por WhatsApp desde la ficha y, cuando el cliente la acepta (desde su link o
 * por teléfono), se vuelve pedido y sigue en Pedidos. Usa el mismo renglón que
 * Pedidos (vista `orders`): la cotización y el pedido son el mismo documento.
 *
 * Colas: Abiertas · Vencidas (las de los últimos 30 días; sin periodo: piden
 * trabajo) · Aceptadas · Perdidas · Todas (del periodo, con `MonthPicker`).
 * Búsqueda, cliente y zona filtran en el cliente (`?q&cliente&zona`). Una
 * cotización recién creada llega aquí sin enviar, arriba de las abiertas.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FilePlus2, FileText, SearchX } from 'lucide-react';

import { OrderDetail, type OrderDetailActions } from '@/components/orders/OrderDetail';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { useQuoteActions } from '@/components/quotes/useQuoteActions';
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
import { deliveryPill, type OrderPill, type OrderRow } from '@/lib/orders/model';
import {
  inQuoteQueue,
  isQuoteQueue,
  QUOTE_QUEUE_HINT,
  QUOTE_QUEUE_LABEL,
  QUOTE_QUEUES,
  quotePill,
  quoteQueueSort,
  quoteQueueUsesPeriod,
  validityLabel,
  type QuoteQueue,
} from '@/lib/quotes/queues';
import type { NoteCustomerCredit } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1fr)_124px_112px] lg:grid-cols-[minmax(0,1.3fr)_124px_112px_140px_112px] xl:grid-cols-[minmax(0,1.3fr)_88px_124px_112px_140px_120px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';
const NEW_QUOTE: Route = '/cotizaciones/nueva';

const EMPTY: Record<QuoteQueue, { title: string; description: string }> = {
  abiertas: {
    title: 'No hay cotizaciones esperando respuesta',
    description: 'Arma una, mándala por WhatsApp y el cliente la acepta desde su link.',
  },
  vencidas: {
    title: 'Ninguna venció en los últimos 30 días',
    description: 'Las que pasan su vigencia sin respuesta aparecen aquí para renovarlas.',
  },
  aceptadas: {
    title: 'Ninguna aceptada en el periodo',
    description: 'Cuando el cliente dice que sí, la cotización se vuelve pedido.',
  },
  perdidas: {
    title: 'Ninguna perdida en el periodo',
    description: 'Las que el cliente no aceptó aparecen aquí con su motivo.',
  },
  todas: {
    title: 'Sin cotizaciones en el periodo',
    description: 'Prueba con otro mes.',
  },
};

/** Teñida con el color del estado, como en Pedidos: pedido de Alex (28/10/2026). */
function Pill({ pill }: { pill: OrderPill | null }) {
  if (!pill) return <span className="text-text-disabled text-sm">—</span>;
  return (
    <StatusPill tone={pill.tone} tinted>
      {pill.label}
    </StatusPill>
  );
}

/**
 * Estado en una línea para filas angostas (celular o con la ficha abierta),
 * donde no cabe la columna de vigencia: «Enviada · vence 30/10».
 */
function compactStatus(o: OrderRow, today: string): { text: string; alert: boolean } {
  const label = quotePill(o).label;
  const validity = validityLabel(o, today);
  if (!validity) return { text: label, alert: false };
  if (o.stage === 'vencida') return { text: validity.text, alert: false };
  return { text: `${label} · ${validity.text.toLowerCase()}`, alert: validity.alert };
}

export function QuotesView({
  orders,
  outsideOrder,
  warehouses,
  defaultWarehouseId,
  credit,
  zones,
  range,
  today,
}: {
  /** Pedidos que nacieron de una cotización (vista `orders` con `quote_id`). */
  orders: OrderRow[];
  /** La cotización de `?ver=` cuando no está en la lista (otro periodo). */
  outsideOrder: OrderRow | null;
  /** Almacenes activos, para convertirla en pedido (con `ventas.crear`). */
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  credit: Record<string, NoteCustomerCredit>;
  /** Zonas activas, para una dirección nueva al convertirla. */
  zones: { id: string; name: string }[];
  range: DateRangeValue;
  today: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const permissions = usePermissions();
  const canCreate = permissions.has('cotizaciones.crear');
  const canSell = permissions.has('ventas.crear') && warehouses.length > 0;
  const quoteActions = useQuoteActions({ warehouses, defaultWarehouseId, credit, zones });
  const [isPending, startTransition] = React.useTransition();

  const [ver, setVer] = useShallowSearchParam('ver');
  // «Enviar» del aviso de «Cotización creada»: la ficha abre su envío al cargar.
  const [enviar, setEnviar] = useShallowSearchParam('enviar');
  // «Convertir en pedido» de la ficha del portal (Vendedor admin): abre el paso.
  const [convertir, setConvertir] = useShallowSearchParam('convertir');
  const [vistaParam, setVista] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const [clienteParam, setCliente] = useShallowSearchParam('cliente');
  const [zonaParam, setZona] = useShallowSearchParam('zona');
  const vista: QuoteQueue = isQuoteQueue(vistaParam) ? vistaParam : 'abiertas';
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

  // Filtros del cliente (búsqueda, cliente y zona) antes de las colas.
  const needle = query.trim().toLowerCase();
  const base = orders.filter(
    (o) =>
      o.quote &&
      (!needle ||
        `${o.customer.name} ${o.customer.contactName ?? ''} ${o.quote.folio} ${o.sale?.folio ?? ''}`
          .toLowerCase()
          .includes(needle)) &&
      (!clienteParam || o.customer.id === clienteParam) &&
      (!zonaParam || o.zone?.id === zonaParam),
  );
  const period = { from: range.from, to: range.to };
  const filtered = base.filter((o) => inQuoteQueue(o, vista, period)).sort(quoteQueueSort(vista));

  const matches = (o: OrderRow) => o.id === ver || o.quote?.id === ver || o.sale?.id === ver;
  const selected = ver
    ? (orders.find(matches) ?? (outsideOrder && matches(outsideOrder) ? outsideOrder : undefined))
    : undefined;
  const open = selected !== undefined;

  const vistaOptions: SegmentedOption<QuoteQueue>[] = QUOTE_QUEUES.map((v) => ({
    value: v,
    label: `${QUOTE_QUEUE_LABEL[v]} · ${base.filter((o) => inQuoteQueue(o, v, period)).length}`,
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

  const actions: OrderDetailActions = {
    // En Cotizaciones la ficha siempre es la de la cotización: no se cobra ni se cancela aquí.
    sale: { canPay: false, canEdit: false, canCancel: false },
    quote: {
      canEdit: permissions.has('cotizaciones.editar'),
      canCreate,
      canSell,
      canSeeSales: permissions.has('ventas.ver'),
    },
    onPay: () => undefined,
    onCancelSale: () => undefined,
    onSend: quoteActions.onSend,
    onCopyLink: quoteActions.onCopyLink,
    onConvert: quoteActions.onConvert,
    onMarkLost: quoteActions.onMarkLost,
    onReopen: quoteActions.onReopen,
  };

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const col = (from: 'md' | 'lg' | 'xl') => (open ? 'hidden' : `hidden ${from}:block`);
  const quotedTotal = filtered
    .filter((o) => o.stage !== 'perdida')
    .reduce((sum, o) => sum + o.total, 0);

  const newQuoteButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} asChild>
      <Link href={NEW_QUOTE}>
        <FilePlus2 className="size-3.5" strokeWidth={1.5} />
        Nueva cotización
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
              title="Cotizaciones"
              action={canCreate ? newQuoteButton('default') : undefined}
              actionInBar
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar por cliente o folio…',
                ariaLabel: 'Buscar cotizaciones por cliente o folio',
              }}
              controls={
                quoteQueueUsesPeriod(vista) ? (
                  <MonthPicker value={range} onChange={setRange} className="h-9" />
                ) : undefined
              }
              filtersTitle="Filtros de cotizaciones"
              filtersHint="Aplican a todas las vistas."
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
                  aria-label="Vista de cotizaciones"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => setVista(v === 'abiertas' ? null : v, { replace: true })}
                />
              }
              hint={QUOTE_QUEUE_HINT[vista]}
              busy={isPending}
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Cotización</span>
              <span className={cn('h-5 leading-5', col('xl'))}>Fecha</span>
              <span className={cn('h-5 leading-5', col('md'))}>Estado</span>
              <span className={cn('h-5 leading-5', col('lg'))}>Vigencia</span>
              <span className={cn('h-5 leading-5', col('lg'))}>Entrega</span>
              <span className="h-5 text-right leading-5">Total</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <FileText size={24} strokeWidth={1.5} />
                  )
                }
                title={hasFilters ? 'Sin cotizaciones con esos filtros' : EMPTY[vista].title}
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
                  ) : canCreate && vista === 'abiertas' ? (
                    newQuoteButton('outline')
                  ) : undefined
                }
              />
            ) : (
              filtered.map((o, i) => {
                const isSelected = o.id === selected?.id;
                const lost = o.stage === 'perdida';
                const pill = quotePill(o);
                const validity = validityLabel(o, today);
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
                      <IconCircle icon={FileText} tone={pill.tone} />
                      <span className="min-w-0">
                        <span
                          className={cn(
                            'block truncate text-sm font-semibold',
                            lost ? 'text-text-tertiary' : 'text-text-primary',
                          )}
                        >
                          {o.customer.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="tabular-nums">{o.quote?.folio}</span>
                          <span className={open ? 'hidden' : 'hidden lg:inline xl:hidden'}>
                            {' '}
                            · {formatDate(o.date)}
                          </span>
                          {o.createdByName && (
                            <span className={open ? 'hidden' : 'hidden lg:inline'}>
                              {' '}
                              · {o.createdByName}
                            </span>
                          )}
                          {o.requiresInvoice && !lost && <span> · pide factura</span>}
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
                      <Pill pill={pill} />
                    </span>
                    <span
                      className={cn(
                        'text-sm tabular-nums',
                        validity?.alert ? 'text-destructive' : 'text-text-secondary',
                        col('lg'),
                      )}
                    >
                      {validity?.text ?? '—'}
                    </span>
                    <span className={col('lg')}>
                      <Pill pill={deliveryPill({ ...o, sale: null }, today)} />
                    </span>
                    <span className="text-right">
                      <span
                        className={cn(
                          'block text-sm font-semibold tabular-nums',
                          lost ? 'text-text-tertiary line-through' : 'text-text-primary',
                        )}
                      >
                        {formatCurrency(o.total)}
                      </span>
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'cotización' : 'cotizaciones'}
              </span>
              <span className="tabular-nums">{formatCurrency(quotedTotal)} cotizado</span>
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
              view="quote"
              onClose={() => setVer(null)}
              autoSend={enviar === '1'}
              onAutoSend={() => setEnviar(null, { replace: true })}
              autoConvert={convertir === '1'}
              onAutoConvert={() => setConvertir(null, { replace: true })}
            />
          ) : null
        }
      />

      {quoteActions.modals}
    </PageContainer>
  );
}
