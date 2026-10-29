'use client';

/**
 * Clientes · M2 lista + ficha en panel (`?ver=`) con `HybridSplit`. El
 * encabezado de la tabla es el `TableToolbar` compartido: buscador con F,
 * filtros de tipo, zona y estado en el popover y la primaria «Nuevo cliente»
 * solo con `clientes.crear`.
 *
 * Con `ventas.ver` (llegan `metrics`) la lista responde lo que importa de un
 * cliente: Última compra · Este mes · Debe, con lo vencido en Achiote, y las
 * vistas de trabajo Todos · Con saldo · Atrasados · Dejaron de comprar
 * (`?vista=`), cada una en el orden que sirve; activos e inactivos pasan al
 * filtro Estado (`?estado=`). Sin ese permiso no se dibuja nada de dinero y
 * las vistas son Activos · Inactivos · Todos, como antes.
 */

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileSpreadsheet, Plus, SearchX, UserRoundX, Users } from 'lucide-react';
import { toast } from 'sonner';

import { CustomerDetailPanel } from '@/components/customers/CustomerDetailPanel';
import { CustomerFormSheet } from '@/components/customers/CustomerFormSheet';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { CustomerPricesSheet } from '@/components/pricing/CustomerPricesSheet';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  ActiveFilter,
  matchesActiveVista,
  parseActiveVista,
} from '@/components/shared/ActiveFilter';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import {
  HybridSplit,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { CatalogItem } from '@/lib/catalogs/catalogs';
import { setCustomerActiveAction } from '@/lib/customers/actions';
import {
  agoLabel,
  compareForView,
  CUSTOMER_VIEW_HINT,
  CUSTOMER_VIEW_LABEL,
  CUSTOMER_VIEWS,
  isCustomerView,
  matchesCustomerView,
  metricsOf,
  type CustomerMetrics,
  type CustomerView,
} from '@/lib/customers/model';
import { formatPhone, phoneDigits, searchable } from '@/lib/customers/phone';
import type { CustomerRow } from '@/lib/customers/queries';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { CustomerPrice, PresentationOption } from '@/lib/pricing/model';
import { cn } from '@/lib/utils';

// Con dinero: Cliente · Última compra · Este mes · Debe (en celular, Cliente · Debe).
const GRID_MONEY =
  'grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_150px]';
const GRID_MONEY_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';
// Sin permiso de ventas: Cliente · Zona · Crédito.
const GRID_PLAIN = 'grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_150px]';
const GRID_PLAIN_COMPACT = 'grid-cols-[minmax(0,1fr)]';

export function CustomersView({
  customers,
  customerTypes,
  zones,
  prices,
  presentations,
  metrics,
  today,
}: {
  customers: CustomerRow[];
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  /** Precios propios de todos los clientes (vacío sin `precios.ver`). */
  prices: CustomerPrice[];
  /** Presentaciones activas (vacío sin `precios.ver`). */
  presentations: PresentationOption[];
  /** Compras del mes, última compra y saldo por cliente; null sin `ventas.ver`. */
  metrics: Record<string, CustomerMetrics> | null;
  /** Hoy en México (YYYY-MM-DD), para «hace N días» y «dejaron de comprar». */
  today: string;
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const canCreate = permissions.has('clientes.crear');
  const canEdit = permissions.has('clientes.editar');
  const canDeactivate = permissions.has('clientes.desactivar');
  const canSeePrices = permissions.has('precios.ver');
  const canEditPrices = permissions.has('precios.editar');
  const canQuote = permissions.has('cotizaciones.crear');
  const canSell = permissions.has('ventas.crear');
  const canSeeSales = permissions.has('ventas.ver');
  const canSeeQuotes = permissions.has('cotizaciones.ver');
  const canSeeReceivables = permissions.has('cobranza.ver');
  const canRegisterPayment = permissions.has('cobranza.registrar_abono');
  const money = metrics !== null;

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [estadoParam, setEstadoParam] = useShallowSearchParam('estado');
  const [tipo, setTipo] = useShallowSearchParam('tipo');
  const [zona, setZona] = useShallowSearchParam('zona');
  const [q, setQ] = useShallowSearchParam('q');
  const estado = parseActiveVista(estadoParam);
  const view: CustomerView | null = money && isCustomerView(vistaParam) ? vistaParam : null;
  const query = q ?? '';

  // `?nuevo=1` (acceso rápido de Inicio) abre el alta directamente.
  const [nuevo, setNuevo] = useShallowSearchParam('nuevo');
  const [sheet, setSheet] = React.useState<{ open: boolean; customer: CustomerRow | null }>({
    open: nuevo === '1' && canCreate,
    customer: null,
  });
  const [priceSheet, setPriceSheet] = React.useState<{
    open: boolean;
    customer: { id: string; name: string } | null;
  }>({ open: false, customer: null });
  const [deactivateTarget, setDeactivateTarget] = React.useState<CustomerRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Búsqueda sin acentos; el teléfono también por sus dígitos.
  const needle = searchable(query.trim());
  const needleDigits = phoneDigits(query);
  const base = customers.filter((c) => {
    if (tipo && c.customerTypeId !== tipo) return false;
    if (zona && c.zoneId !== zona) return false;
    if (needle) {
      const hay = searchable(
        `${c.name} ${c.contactName ?? ''} ${c.phone ?? ''} ${c.folio} ${c.email ?? ''}`,
      );
      const phoneHit = needleDigits.length >= 3 && phoneDigits(c.phone).includes(needleDigits);
      if (!hay.includes(needle) && !phoneHit) return false;
    }
    return true;
  });
  const activeCounts = {
    activos: base.filter((c) => c.isActive).length,
    inactivos: base.filter((c) => !c.isActive).length,
    todos: base.length,
  };
  const byEstado = base.filter((c) => matchesActiveVista(estado, c.isActive));
  const m = (c: CustomerRow) => metricsOf(metrics, c.id);
  const viewCounts = Object.fromEntries(
    CUSTOMER_VIEWS.map((v) => [
      v,
      byEstado.filter((c) => matchesCustomerView(v, m(c), today)).length,
    ]),
  ) as Record<CustomerView, number>;
  const filtered = view
    ? byEstado
        .filter((c) => matchesCustomerView(view, m(c), today))
        .sort((a, b) => compareForView(view, m(a), m(b)))
    : byEstado;
  const owed = filtered.reduce((sum, c) => sum + m(c).balance, 0);
  const overdue = filtered.reduce((sum, c) => sum + m(c).overdue, 0);

  const selected = ver ? customers.find((c) => c.id === ver) : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || tipo || zona || estado !== 'activos' || view);

  const typeOptions: FilterOption[] = customerTypes.map((t) => ({ value: t.id, label: t.name }));
  const zoneOptions: FilterOption[] = zones.map((z) => ({ value: z.id, label: z.name }));

  const applied = [
    {
      key: 'tipo',
      label: 'Tipo',
      text: typeOptions.find((o) => o.value === tipo)?.label,
      clear: () => setTipo(null),
    },
    {
      key: 'zona',
      label: 'Zona',
      text: zoneOptions.find((o) => o.value === zona)?.label,
      clear: () => setZona(null),
    },
    // Con las vistas de dinero, activos e inactivos viven en Filtros.
    ...(money
      ? [
          {
            key: 'estado',
            label: 'Estado',
            text: estado === 'activos' ? null : estado === 'inactivos' ? 'Inactivos' : 'Todos',
            clear: () => setEstadoParam(null),
          },
        ]
      : []),
  ];

  function clearFilters() {
    setQ(null, { replace: true, clear: ['tipo', 'zona', 'vista', 'estado'] });
  }

  async function setActive(customer: CustomerRow, active: boolean) {
    setBusyId(customer.id);
    const res = await setCustomerActiveAction(customer.id, active);
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(active ? `${customer.name} reactivado` : `${customer.name} desactivado`);
    router.refresh();
    return true;
  }

  const grid = money
    ? open
      ? GRID_MONEY_COMPACT
      : GRID_MONEY
    : open
      ? GRID_PLAIN_COMPACT
      : GRID_PLAIN;
  // Columnas que solo caben con la ficha cerrada y desde `lg`.
  const wide = open ? 'hidden' : 'hidden lg:block';

  const views = money ? (
    <SegmentedControl
      variant="glass"
      className="w-max"
      aria-label="Vista"
      options={[
        { value: 'todos', label: `Todos · ${byEstado.length}` },
        ...CUSTOMER_VIEWS.map((v) => ({
          value: v,
          label: `${CUSTOMER_VIEW_LABEL[v]} · ${viewCounts[v]}`,
        })),
      ]}
      value={view ?? 'todos'}
      onChange={(v) => setVistaParam(v === 'todos' ? null : v)}
    />
  ) : (
    <ActiveFilter
      vista={estado}
      counts={activeCounts}
      onChange={(v) => setEstadoParam(v === 'activos' ? null : v)}
    />
  );

  return (
    <PageContainer>
      {/* Lista + ficha (M2) */}
      <HybridSplit
        onClose={() => setVer(null)}
        open={open}
        panelKey={selected?.id ?? null}
        wide
        list={
          <>
            <TableToolbar
              title="Clientes"
              actionInBar
              action={
                canCreate ? (
                  <SplitActionButton
                    primary={
                      <button
                        type="button"
                        className={SPLIT_ACTION_CLASS}
                        onClick={() => setSheet({ open: true, customer: null })}
                      >
                        <Plus className="size-3.5" strokeWidth={1.5} />
                        Nuevo cliente
                      </button>
                    }
                    menu={[
                      <DropdownMenuItem key="import" asChild>
                        <Link href="/clientes/importar">
                          <FileSpreadsheet />
                          Importar de Excel
                        </Link>
                      </DropdownMenuItem>,
                    ]}
                  />
                ) : undefined
              }
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar por negocio, encargado, teléfono o folio…',
                ariaLabel: 'Buscar clientes',
              }}
              filtersTitle="Filtros de clientes"
              filters={
                <>
                  <FilterSelect
                    label="Tipo"
                    allLabel="Todos"
                    options={typeOptions}
                    value={tipo ?? undefined}
                    onChange={(v) => setTipo(v ?? null)}
                  />
                  <FilterSelect
                    label="Zona"
                    allLabel="Todas"
                    options={zoneOptions}
                    value={zona ?? undefined}
                    onChange={(v) => setZona(v ?? null)}
                  />
                  {money && (
                    <FilterSelect
                      label="Estado"
                      allLabel={`Todos · ${activeCounts.todos}`}
                      options={[
                        { value: 'activos', label: `Activos · ${activeCounts.activos}` },
                        { value: 'inactivos', label: `Inactivos · ${activeCounts.inactivos}` },
                      ]}
                      value={estado === 'todos' ? undefined : estado}
                      onChange={(v) =>
                        setEstadoParam(v === undefined ? 'todos' : v === 'activos' ? null : v)
                      }
                    />
                  )}
                </>
              }
              applied={applied}
              views={views}
              hint={view ? CUSTOMER_VIEW_HINT[view] : undefined}
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Cliente</span>
              {money ? (
                <>
                  <span className={cn('h-5 leading-5', wide)}>Última compra</span>
                  <span className={cn('h-5 leading-5', wide)}>Este mes</span>
                  <span className="h-5 text-right leading-5">Debe</span>
                </>
              ) : (
                <>
                  <span className={cn('h-5 leading-5', wide)}>Zona</span>
                  <span className={cn('h-5 text-right leading-5', wide)}>Crédito</span>
                </>
              )}
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <Users size={24} strokeWidth={1.5} />
                  )
                }
                title={
                  view === 'saldo'
                    ? 'Nadie te debe'
                    : view === 'atrasados'
                      ? 'Nadie está atrasado'
                      : view === 'sin-compra'
                        ? 'Todos siguen comprando'
                        : hasFilters
                          ? 'Sin clientes con esos filtros'
                          : 'Todavía no hay clientes'
                }
                description={
                  view
                    ? 'Con los filtros de ahora no hay clientes en esta vista.'
                    : hasFilters
                      ? 'Prueba con otra búsqueda o limpia los filtros.'
                      : 'Registra tu primer cliente para empezar a vender y cotizar.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : canCreate ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSheet({ open: true, customer: null })}
                    >
                      <Plus className="size-3.5" strokeWidth={1.5} />
                      Nuevo cliente
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map((c, i) => {
                const isSelected = c.id === selected?.id;
                const cm = m(c);
                const phone = formatPhone(c.phone);
                // Con la ficha abierta o en celular, el renglón dice lo del dinero.
                const detailSub = [c.folio, c.contactName, phone, money ? c.zoneName : null]
                  .filter(Boolean)
                  .join(' · ');
                const shortSub = money
                  ? cm.lastDate
                    ? `compró el ${formatDate(cm.lastDate).slice(0, 5)} · ${agoLabel(cm.lastDate, today)}`
                    : 'sin compras'
                  : [c.folio, phone].filter(Boolean).join(' · ');
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setVer(c.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                  >
                    {isSelected && <SelectedStripe />}
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <Avatar name={c.name} src={c.imageUrl ?? undefined} size={32} square />
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="text-text-primary truncate text-sm font-semibold">
                            {c.name}
                          </span>
                          {!c.isActive && <ActiveStatusDot active={false} className="shrink-0" />}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs tabular-nums">
                          <span className={open ? 'hidden' : 'hidden lg:inline'}>{detailSub}</span>
                          <span className={open ? 'inline' : 'lg:hidden'}>{shortSub}</span>
                        </span>
                      </span>
                    </span>
                    {money ? (
                      <>
                        <span className={cn('min-w-0', wide)}>
                          {cm.lastDate ? (
                            <>
                              <span className="text-text-primary block text-sm tabular-nums">
                                {formatDate(cm.lastDate)}
                              </span>
                              <span className="text-text-tertiary block text-xs">
                                {agoLabel(cm.lastDate, today)}
                              </span>
                            </>
                          ) : (
                            <span className="text-text-tertiary text-sm">Sin compras</span>
                          )}
                        </span>
                        <span className={cn('min-w-0', wide)}>
                          {cm.amount > 0 ? (
                            <>
                              <span className="text-text-primary block text-sm tabular-nums">
                                {formatCurrency(cm.amount)}
                              </span>
                              <span className="text-text-tertiary block text-xs">
                                {cm.salesCount} {cm.salesCount === 1 ? 'pedido' : 'pedidos'}
                              </span>
                            </>
                          ) : (
                            <span className="text-text-tertiary text-sm">—</span>
                          )}
                        </span>
                        <span className="min-w-0 text-right">
                          <span
                            className={cn(
                              'block text-sm tabular-nums',
                              cm.balance > 0
                                ? 'text-text-primary font-semibold'
                                : 'text-text-tertiary',
                            )}
                          >
                            {cm.balance > 0 ? formatCurrency(cm.balance) : '—'}
                          </span>
                          <span
                            className={cn(
                              'block truncate text-xs tabular-nums',
                              cm.overdue > 0 ? 'text-destructive' : 'text-text-tertiary',
                            )}
                          >
                            {/* De contado y sin deuda no dice nada: es lo común. */}
                            {cm.overdue > 0
                              ? `${formatCurrency(cm.overdue)} vencido`
                              : c.creditLimit > 0
                                ? `crédito ${formatCurrency(c.creditLimit)}`
                                : null}
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className={cn('text-text-secondary truncate text-sm', wide)}>
                          {c.zoneName ?? '—'}
                        </span>
                        <span
                          className={cn('text-text-primary text-right text-sm tabular-nums', wide)}
                        >
                          {c.creditLimit > 0 ? (
                            <>
                              {formatCurrency(c.creditLimit)}
                              <span className="text-text-tertiary ml-1 text-xs">
                                · {c.creditDays} d
                              </span>
                            </>
                          ) : (
                            <span className="text-text-tertiary">Sin crédito</span>
                          )}
                        </span>
                      </>
                    )}
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'cliente' : 'clientes'}
              </span>
              {money && owed > 0 ? (
                <span className="tabular-nums">
                  {formatCurrency(owed)} por cobrar
                  {overdue > 0 && ` · ${formatCurrency(overdue)} vencido`}
                </span>
              ) : (
                <span>{activeCounts.activos} activos</span>
              )}
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <CustomerDetailPanel
              customer={selected}
              metrics={metrics ? metricsOf(metrics, selected.id) : null}
              today={today}
              prices={prices.filter((p) => p.customerId === selected.id)}
              presentations={presentations}
              canSeePrices={canSeePrices}
              canEditPrices={canEditPrices && presentations.length > 0}
              canQuote={canQuote}
              canSell={canSell}
              canSeeSales={canSeeSales}
              canSeeQuotes={canSeeQuotes}
              canSeeReceivables={canSeeReceivables}
              canRegisterPayment={canRegisterPayment}
              onEditPrices={() =>
                setPriceSheet({ open: true, customer: { id: selected.id, name: selected.name } })
              }
              canEdit={canEdit}
              canDeactivate={canDeactivate}
              zones={zones.filter((z) => z.isActive).map((z) => ({ id: z.id, name: z.name }))}
              onAddressesChanged={() => router.refresh()}
              onMoneyChanged={() => router.refresh()}
              busy={busyId === selected.id}
              onClose={() => setVer(null)}
              onEdit={() => setSheet({ open: true, customer: selected })}
              onDeactivate={() => setDeactivateTarget(selected)}
              onReactivate={() => void setActive(selected, true)}
            />
          ) : null
        }
      />

      <CustomerFormSheet
        open={sheet.open}
        customer={sheet.customer}
        customerTypes={customerTypes.filter(
          (t) => t.isActive || t.id === sheet.customer?.customerTypeId,
        )}
        zones={zones.filter((z) => z.isActive || z.id === sheet.customer?.zoneId)}
        onOpenChange={(o) => {
          setSheet((s) => ({ ...s, open: o }));
          if (!o && nuevo) setNuevo(null, { replace: true });
        }}
        onSaved={(id) => {
          router.refresh();
          setVer(id);
        }}
      />

      <CustomerPricesSheet
        open={priceSheet.open}
        customer={priceSheet.customer}
        presentations={presentations}
        prices={prices}
        customers={customers}
        onOpenChange={(o) => setPriceSheet((p) => ({ ...p, open: o }))}
        onSaved={() => router.refresh()}
      />

      <ConfirmActionModal
        open={deactivateTarget !== null}
        icon={UserRoundX}
        title={
          deactivateTarget ? `¿Desactivar a ${deactivateTarget.name}?` : '¿Desactivar cliente?'
        }
        description="Dejará de aparecer en ventas y cotizaciones nuevas. Su historial se conserva y puedes reactivarlo cuando quieras."
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        busy={deactivateTarget !== null && busyId === deactivateTarget.id}
        onOpenChange={(o) => {
          if (!o) setDeactivateTarget(null);
        }}
        onConfirm={async () => {
          if (!deactivateTarget) return;
          const done = await setActive(deactivateTarget, false);
          if (done) setDeactivateTarget(null);
        }}
      />
    </PageContainer>
  );
}
