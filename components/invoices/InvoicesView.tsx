'use client';

/**
 * Facturas · M2 lista + ficha en panel (`?ver=`), con `facturas.ver`. La app
 * no timbra (decisión de Alex del 06/11/2026): lleva el control de qué
 * pedidos piden factura y guarda la factura que se hizo fuera.
 *
 * Arriba tres KPI clicables (por facturar, por corregir y lo facturado en el
 * periodo); el encabezado de la tabla es el `TableToolbar` compartido con
 * buscador F, el mes (M12) y las vistas `?vista=`:
 *   · Por facturar: los pedidos vigentes que piden factura y no la tienen,
 *     agrupados por cliente (una factura es de un solo cliente), los más
 *     viejos primero. Con `facturas.registrar` se eligen uno o varios del
 *     mismo cliente y «Registrar factura · N» es la única primaria. La ficha
 *     es la del pedido con los datos fiscales para copiar.
 *   · Por corregir: facturas vigentes cuyo pedido se canceló o cambió de
 *     total (de cualquier fecha).
 *   · Facturadas y Canceladas: las del periodo, por la fecha de la factura.
 */

import * as React from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CircleAlert, FileCheck2, ReceiptText, SearchX } from 'lucide-react';

import { CancelInvoiceModal, type CancelTarget } from '@/components/invoices/CancelInvoiceModal';
import { InvoiceDetailPanel } from '@/components/invoices/InvoiceDetailPanel';
import {
  RegisterInvoiceModal,
  type RegisterTarget,
} from '@/components/invoices/RegisterInvoiceModal';
import { taxLine } from '@/components/invoices/TaxSummary';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { SaleDetailPanel } from '@/components/sales/SaleDetailPanel';
import { IconCircle, KpiTile } from '@/components/shared/DetailCard';
import { HybridSplit, TABLE_HEAD_CLASS, TableFooter } from '@/components/shared/DetailPanel';
import { MonthPicker } from '@/components/shared/MonthPicker';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { joinWords, taxDataMissing, type InvoiceRow } from '@/lib/invoices/model';
import { normalizeText } from '@/lib/locations/model';
import type { SaleRow } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

type Vista = 'pendientes' | 'corregir' | 'facturadas' | 'canceladas';

const VISTAS: Vista[] = ['pendientes', 'corregir', 'facturadas', 'canceladas'];

const ROW_CLASS =
  'border-border relative grid min-h-14 w-full cursor-pointer items-center gap-x-4 border-b px-4 text-left outline-none transition-colors duration-150 last:border-0 focus-visible:shadow-focus motion-reduce:transition-none';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function daysSince(date: string, today: string): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

export function InvoicesView({
  pending,
  invoices,
  outsideInvoice,
  today,
  filters,
}: {
  /** Pedidos por facturar (todos, de cualquier fecha). */
  pending: SaleRow[];
  /** Facturas del periodo más las que no cuadran (de cualquier fecha). */
  invoices: InvoiceRow[];
  /** La factura de `?ver=` cuando cae fuera del periodo. */
  outsideInvoice: InvoiceRow | null;
  today: string;
  filters: { range: DateRangeValue; isDefaultRange: boolean };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const permissions = usePermissions();
  const canRegister = permissions.has('facturas.registrar');

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [q, setQ] = useShallowSearchParam('q');
  const vista: Vista = VISTAS.includes(vistaParam as Vista) ? (vistaParam as Vista) : 'pendientes';
  const query = normalizeText(q ?? '').trim();

  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [registering, setRegistering] = React.useState<RegisterTarget | null>(null);
  const [cancelling, setCancelling] = React.useState<CancelTarget | null>(null);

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
    router.replace((qs ? `${pathname}?${qs}` : pathname) as Route);
  }

  // --- Lo que hay ------------------------------------------------------------
  const inPeriod = (i: InvoiceRow) =>
    i.issuedOn >= filters.range.from && i.issuedOn <= filters.range.to;
  const attention = invoices.filter((i) => i.attention !== null);
  const issued = invoices.filter((i) => i.status === 'vigente' && inPeriod(i));
  const cancelled = invoices.filter((i) => i.status === 'cancelada' && inPeriod(i));
  const pendingTotal = pending.reduce((sum, s) => sum + s.total, 0);
  const issuedTotal = issued.reduce((sum, i) => sum + i.total, 0);

  const matchesSale = (s: SaleRow) =>
    !query ||
    normalizeText(
      [s.folio, s.customer.name, s.customer.contactName, s.customer.tax.taxName, s.customer.tax.rfc]
        .filter(Boolean)
        .join(' '),
    ).includes(query);
  const matchesInvoice = (i: InvoiceRow) =>
    !query ||
    normalizeText(
      [
        i.label,
        i.fiscalUuid,
        i.customer.name,
        i.receiverName,
        i.receiverRfc,
        ...i.sales.map((s) => s.folio),
      ]
        .filter(Boolean)
        .join(' '),
    ).includes(query);

  const shownSales = pending.filter(matchesSale);
  const shownInvoices = (
    vista === 'corregir' ? attention : vista === 'canceladas' ? cancelled : issued
  ).filter(matchesInvoice);

  // Por facturar, agrupado por cliente; primero el que tiene el pedido más viejo.
  const groups = [
    ...shownSales
      .reduce((map, s) => {
        const list = map.get(s.customer.id) ?? [];
        list.push(s);
        map.set(s.customer.id, list);
        return map;
      }, new Map<string, SaleRow[]>())
      .values(),
  ].sort((a, b) => a[0]!.date.localeCompare(b[0]!.date));

  // La selección solo guarda lo que sigue en la vista.
  const shownIds = new Set(shownSales.map((s) => s.id));
  const pickedSales = shownSales.filter((s) => picked.has(s.id) && shownIds.has(s.id));
  const pickedCustomers = new Set(pickedSales.map((s) => s.customer.id));

  function toggle(ids: string[], on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function registerFor(sales: SaleRow[]) {
    const first = sales[0];
    if (!first) return;
    setRegistering({
      customer: { id: first.customer.id, name: first.customer.name, tax: first.customer.tax },
      sales: sales.map((s) => ({
        id: s.id,
        folio: s.folio,
        date: s.date,
        total: s.total,
        balance: s.balance,
        payments: s.payments,
      })),
    });
  }

  /** Recién registrada: se abre su ficha en «Facturadas». */
  function showInvoice({ invoiceId }: { invoiceId: string }) {
    setPicked(new Set());
    setVer(invoiceId);
    setVistaParam('facturadas');
  }

  function cancelFor(invoice: InvoiceRow) {
    setCancelling({
      id: invoice.id,
      label: invoice.label,
      customerName: invoice.customer.name,
      folios: invoice.sales.map((s) => s.folio),
      suggestedReason:
        invoice.attention === 'venta_cancelada'
          ? '03'
          : invoice.attention === 'total_cambio'
            ? '01'
            : undefined,
    });
  }

  // --- La ficha ----------------------------------------------------------------
  const selectedSale =
    vista === 'pendientes' && ver ? pending.find((s) => s.id === ver) : undefined;
  const selectedInvoice =
    !selectedSale && ver
      ? (invoices.find((i) => i.id === ver) ??
        (outsideInvoice?.id === ver ? outsideInvoice : undefined))
      : undefined;
  const open = Boolean(selectedSale || selectedInvoice);
  // Una factura abierta por enlace (desde la ficha del pedido) se ve en su vista.
  React.useEffect(() => {
    if (!selectedInvoice || vista !== 'pendientes') return;
    const target: Vista =
      selectedInvoice.attention !== null
        ? 'corregir'
        : selectedInvoice.status === 'cancelada'
          ? 'canceladas'
          : 'facturadas';
    setVistaParam(target, { replace: true });
  }, [selectedInvoice, vista, setVistaParam]);

  const vistaOptions: SegmentedOption<Vista>[] = [
    { value: 'pendientes', label: `Por facturar · ${pending.length}` },
    {
      value: 'corregir',
      label: `Por corregir · ${attention.length}`,
      tone: 'danger',
      tintInactive: attention.length > 0,
    },
    { value: 'facturadas', label: `Facturadas · ${issued.length}` },
    { value: 'canceladas', label: `Canceladas · ${cancelled.length}` },
  ];

  const hasFilters = Boolean(query);
  const oldest = pending[0]?.date ?? null;

  const action =
    vista === 'pendientes' &&
    canRegister &&
    pickedSales.length > 0 &&
    pickedCustomers.size === 1 ? (
      <Button size="sm" onClick={() => registerFor(pickedSales)}>
        <ReceiptText className="size-3.5" strokeWidth={1.5} />
        Registrar factura · {pickedSales.length}
      </Button>
    ) : undefined;

  const hint =
    vista === 'pendientes'
      ? pickedCustomers.size > 1
        ? `Elegiste pedidos de ${pickedCustomers.size} clientes: una factura es de un solo cliente.`
        : canRegister
          ? 'Haz la factura donde ya la haces y regístrala aquí con su XML. Elige varios pedidos del mismo cliente para una sola factura.'
          : 'Los pedidos que piden factura y todavía no la tienen.'
      : vista === 'corregir'
        ? 'Facturas cuyo pedido se canceló o cambió de total después de facturarlo: cancélalas en el SAT y regístralo aquí.'
        : undefined;

  const showMonth = vista === 'facturadas' || vista === 'canceladas';

  return (
    <PageContainer>
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiTile
          label="Por facturar"
          icon={ReceiptText}
          value={formatCurrency(pendingTotal)}
          detail={
            pending.length === 0
              ? 'Nada pendiente'
              : `${plural(pending.length, 'pedido', 'pedidos')}${oldest ? ` · el más viejo del ${formatDate(oldest)}` : ''}`
          }
          onClick={() => setVistaParam(null)}
          active={vista === 'pendientes'}
        />
        <KpiTile
          label="Por corregir"
          icon={CircleAlert}
          value={attention.length}
          valueClassName={attention.length > 0 ? 'text-destructive' : undefined}
          detail={
            attention.length === 0
              ? 'Todo cuadra con sus pedidos'
              : plural(attention.length, 'factura ya no cuadra', 'facturas ya no cuadran')
          }
          onClick={() => setVistaParam('corregir')}
          active={vista === 'corregir'}
        />
        <KpiTile
          label={filters.isDefaultRange ? 'Facturado este mes' : 'Facturado en el periodo'}
          icon={FileCheck2}
          value={formatCurrency(issuedTotal)}
          detail={`${plural(issued.length, 'factura', 'facturas')}${cancelled.length > 0 ? ` · ${plural(cancelled.length, 'cancelada', 'canceladas')}` : ''}`}
          onClick={() => setVistaParam('facturadas')}
          active={vista === 'facturadas'}
        />
      </div>

      <HybridSplit
        onClose={() => setVer(null)}
        open={open}
        panelKey={selectedSale?.id ?? selectedInvoice?.id ?? null}
        list={
          <>
            <TableToolbar
              title="Facturas"
              action={action}
              search={{
                value: q ?? '',
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Cliente, RFC, folio o folio fiscal…',
                ariaLabel: 'Buscar facturas',
              }}
              controls={
                showMonth ? (
                  <MonthPicker value={filters.range} onChange={setRange} className="h-9" />
                ) : undefined
              }
              views={
                <SegmentedControl
                  variant="glass"
                  aria-label="Vista"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => {
                    setPicked(new Set());
                    setVistaParam(v === 'pendientes' ? null : v);
                  }}
                />
              }
              hint={hint}
            />

            {vista === 'pendientes' ? (
              <PendingList
                groups={groups}
                today={today}
                open={open}
                canRegister={canRegister}
                picked={picked}
                selectedId={selectedSale?.id ?? null}
                hasFilters={hasFilters}
                onToggle={toggle}
                onOpen={(id) => setVer(id)}
                onClear={() => setQ(null, { replace: true })}
              />
            ) : (
              <InvoiceList
                invoices={shownInvoices}
                vista={vista}
                open={open}
                selectedId={selectedInvoice?.id ?? null}
                hasFilters={hasFilters}
                onOpen={(id) => setVer(id)}
                onClear={() => setQ(null, { replace: true })}
              />
            )}

            {vista === 'pendientes' && shownSales.length > 0 && (
              <TableFooter>
                <span>
                  {plural(shownSales.length, 'pedido', 'pedidos')}
                  {pickedSales.length > 0 && ` · ${pickedSales.length} elegidos`}
                </span>
                <span className="tabular-nums">
                  {formatCurrency(shownSales.reduce((sum, s) => sum + s.total, 0))} por facturar
                </span>
              </TableFooter>
            )}
            {vista !== 'pendientes' && shownInvoices.length > 0 && (
              <TableFooter>
                <span>{plural(shownInvoices.length, 'factura', 'facturas')}</span>
                <span className="tabular-nums">
                  {formatCurrency(shownInvoices.reduce((sum, i) => sum + i.total, 0))}
                </span>
              </TableFooter>
            )}
          </>
        }
        panel={
          selectedSale ? (
            <SaleDetailPanel
              sale={selectedSale}
              today={today}
              canPay={false}
              canEdit={false}
              canCancel={false}
              invoicePrimary
              onInvoiceRegistered={showInvoice}
              onClose={() => setVer(null)}
              onPay={() => undefined}
              onCancel={() => undefined}
            />
          ) : selectedInvoice ? (
            <InvoiceDetailPanel
              invoice={selectedInvoice}
              canRegister={canRegister}
              onClose={() => setVer(null)}
              onCancel={() => cancelFor(selectedInvoice)}
            />
          ) : null
        }
      />

      <RegisterInvoiceModal
        target={registering}
        onOpenChange={(o) => {
          if (!o) setRegistering(null);
        }}
        onDone={showInvoice}
      />
      <CancelInvoiceModal
        target={cancelling}
        onOpenChange={(o) => {
          if (!o) setCancelling(null);
        }}
      />
    </PageContainer>
  );
}

function PendingList({
  groups,
  today,
  open,
  canRegister,
  picked,
  selectedId,
  hasFilters,
  onToggle,
  onOpen,
  onClear,
}: {
  groups: SaleRow[][];
  today: string;
  open: boolean;
  canRegister: boolean;
  picked: Set<string>;
  selectedId: string | null;
  hasFilters: boolean;
  onToggle: (ids: string[], on: boolean) => void;
  onOpen: (id: string) => void;
  onClear: () => void;
}) {
  if (groups.length === 0) {
    return (
      <EmptyState
        className="min-h-[320px]"
        icon={
          hasFilters ? (
            <SearchX size={24} strokeWidth={1.5} />
          ) : (
            <ReceiptText size={24} strokeWidth={1.5} />
          )
        }
        title={hasFilters ? 'Nada con esa búsqueda' : 'Nada por facturar'}
        description={
          hasFilters
            ? 'Prueba con otro cliente, RFC o folio.'
            : 'Los pedidos llegan aquí cuando se confirman con «Requiere factura», que se marca en la cotización o en el pedido.'
        }
        action={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={onClear}>
              Limpiar búsqueda
            </Button>
          ) : undefined
        }
      />
    );
  }
  const grid = open
    ? 'grid-cols-[minmax(0,1fr)_104px]'
    : 'grid-cols-[minmax(0,1fr)_104px] md:grid-cols-[minmax(0,1fr)_minmax(140px,0.8fr)_120px]';
  return (
    <>
      <div className={cn(TABLE_HEAD_CLASS, grid, canRegister && 'pl-12')}>
        <span className="h-5 leading-5">Pedido</span>
        <span className={cn('h-5 leading-5', open ? 'hidden' : 'hidden md:block')}>Cobro</span>
        <span className="h-5 text-right leading-5">Total</span>
      </div>
      {groups.map((sales) => {
        const customer = sales[0]!.customer;
        const ids = sales.map((s) => s.id);
        const allPicked = ids.every((id) => picked.has(id));
        const somePicked = !allPicked && ids.some((id) => picked.has(id));
        const missing = taxDataMissing(customer.tax);
        const total = sales.reduce((sum, s) => sum + s.total, 0);
        return (
          <section key={customer.id} aria-label={customer.name}>
            <header className="bg-recessed border-border flex items-center gap-3 border-b px-4 py-2">
              {canRegister && (
                <Checkbox
                  checked={allPicked ? true : somePicked ? 'indeterminate' : false}
                  onCheckedChange={(v) => onToggle(ids, v === true)}
                  aria-label={`Elegir los pedidos de ${customer.name}`}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-foreground truncate text-sm font-semibold">{customer.name}</p>
                <p
                  className={cn(
                    'truncate text-xs',
                    missing.length > 0 ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {missing.length > 0 ? `Falta: ${joinWords(missing)}` : taxLine(customer.tax)}
                </p>
              </div>
              <p className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {plural(sales.length, 'pedido', 'pedidos')} · {formatCurrency(total)}
              </p>
            </header>
            <ul>
              {sales.map((s, i) => {
                const selected = s.id === selectedId;
                const checked = picked.has(s.id);
                const days = daysSince(s.date, today);
                // La factura de un mes se hace en ese mes.
                const lastMonth = s.date.slice(0, 7) < today.slice(0, 7);
                return (
                  <li key={s.id} className="relative flex items-stretch">
                    {canRegister && (
                      <span
                        className={cn(
                          'border-border flex items-center border-b pl-4',
                          i === sales.length - 1 && 'border-b-0',
                          checked || selected ? 'bg-muted' : '',
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => onToggle([s.id], v === true)}
                          aria-label={`Elegir ${s.folio}`}
                        />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpen(s.id)}
                      aria-current={selected ? 'true' : undefined}
                      className={cn(
                        ROW_CLASS,
                        grid,
                        selected || checked ? 'bg-muted' : 'hover:bg-row-hover',
                        i === sales.length - 1 && 'border-b-0',
                      )}
                    >
                      {selected && <SelectedStripe />}
                      <span className="min-w-0 py-2">
                        <span className="text-foreground block truncate text-sm font-semibold tabular-nums">
                          {s.folio}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs">
                          <span className="tabular-nums">Del {formatDate(s.date)}</span>
                          {lastMonth ? (
                            <span className="text-destructive"> · del mes pasado</span>
                          ) : (
                            days > 0 && ` · hace ${plural(days, 'día', 'días')}`
                          )}
                          <span className={open ? '' : 'md:hidden'}>
                            {' '}
                            · {s.balance > 0 ? `debe ${formatCurrency(s.balance)}` : 'pagado'}
                          </span>
                        </span>
                      </span>
                      <span
                        className={cn(
                          'text-soft-foreground text-sm',
                          open ? 'hidden' : 'hidden md:block',
                        )}
                      >
                        {s.balance > 0 ? (
                          <>
                            Por cobrar{' '}
                            <span className="tabular-nums">{formatCurrency(s.balance)}</span>
                          </>
                        ) : (
                          'Pagado'
                        )}
                      </span>
                      <span className="text-foreground text-right text-sm font-semibold tabular-nums">
                        {formatCurrency(s.total)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function InvoiceList({
  invoices,
  vista,
  open,
  selectedId,
  hasFilters,
  onOpen,
  onClear,
}: {
  invoices: InvoiceRow[];
  vista: Exclude<Vista, 'pendientes'>;
  open: boolean;
  selectedId: string | null;
  hasFilters: boolean;
  onOpen: (id: string) => void;
  onClear: () => void;
}) {
  if (invoices.length === 0) {
    return (
      <EmptyState
        className="min-h-[320px]"
        icon={
          hasFilters ? (
            <SearchX size={24} strokeWidth={1.5} />
          ) : (
            <ReceiptText size={24} strokeWidth={1.5} />
          )
        }
        title={
          hasFilters
            ? 'Nada con esa búsqueda'
            : vista === 'corregir'
              ? 'Todo cuadra'
              : vista === 'canceladas'
                ? 'Sin facturas canceladas en este periodo'
                : 'Sin facturas en este periodo'
        }
        description={
          hasFilters
            ? 'Prueba con otro cliente, RFC o folio.'
            : vista === 'corregir'
              ? 'Si un pedido facturado se cancela o cambia de total, su factura aparece aquí.'
              : 'Cambia el mes o registra una desde «Por facturar».'
        }
        action={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={onClear}>
              Limpiar búsqueda
            </Button>
          ) : undefined
        }
      />
    );
  }
  const grid = open
    ? 'grid-cols-[minmax(0,1fr)_112px]'
    : 'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1fr)_minmax(150px,0.8fr)_112px]';
  return (
    <>
      <div className={cn(TABLE_HEAD_CLASS, grid)}>
        <span className="h-5 leading-5">Factura</span>
        <span className={cn('h-5 leading-5', open ? 'hidden' : 'hidden md:block')}>Pedidos</span>
        <span className="h-5 text-right leading-5">Total</span>
      </div>
      {invoices.map((inv, i) => {
        const selected = inv.id === selectedId;
        const tone = inv.status === 'cancelada' ? 'neutral' : inv.attention ? 'danger' : 'success';
        const folios = inv.sales.map((s) => s.folio);
        return (
          <button
            key={inv.id}
            type="button"
            onClick={() => onOpen(inv.id)}
            aria-current={selected ? 'true' : undefined}
            className={cn(
              ROW_CLASS,
              grid,
              selected ? 'bg-muted' : cn('hover:bg-row-hover', i % 2 === 1 && 'bg-recessed'),
            )}
          >
            {selected && <SelectedStripe />}
            <span className="flex min-w-0 items-center gap-3 py-2">
              <IconCircle icon={ReceiptText} tone={tone} />
              <span className="min-w-0">
                <span className="text-foreground block truncate text-sm font-semibold">
                  {inv.customer.name}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  <span className="tabular-nums">{inv.label}</span> · del {formatDate(inv.issuedOn)}
                  {inv.attention === 'venta_cancelada' && (
                    <span className="text-destructive"> · pedido cancelado</span>
                  )}
                  {inv.attention === 'total_cambio' && (
                    <span className="text-destructive"> · el pedido cambió</span>
                  )}
                  <span className={open ? '' : 'md:hidden'}> · {joinWords(folios)}</span>
                </span>
              </span>
            </span>
            <span
              className={cn(
                'text-soft-foreground truncate text-sm tabular-nums',
                open ? 'hidden' : 'hidden md:block',
              )}
            >
              {joinWords(folios)}
            </span>
            <span
              className={cn(
                'text-right text-sm font-semibold tabular-nums',
                inv.status === 'cancelada'
                  ? 'text-muted-foreground line-through'
                  : 'text-foreground',
              )}
            >
              {formatCurrency(inv.total)}
            </span>
          </button>
        );
      })}
    </>
  );
}
