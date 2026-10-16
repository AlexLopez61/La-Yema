'use client';

/**
 * Clientes · M2 lista + ficha en panel (`?ver=`) con `HybridSplit`. El
 * encabezado de la tabla es el `TableToolbar` compartido: buscador con F,
 * filtros de tipo y zona en el popover, Activos · Inactivos · Todos y la
 * primaria «Nuevo cliente» solo con `clientes.crear`.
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
import type { CatalogItem } from '@/lib/catalogs/catalogs';
import { setCustomerActiveAction } from '@/lib/customers/actions';
import type { CustomerRow } from '@/lib/customers/queries';
import { formatCurrency } from '@/lib/i18n/formatters';
import type { CustomerPrice, PresentationOption } from '@/lib/pricing/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_150px_112px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';

export function CustomersView({
  customers,
  customerTypes,
  zones,
  prices,
  presentations,
}: {
  customers: CustomerRow[];
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  /** Precios propios de todos los clientes (vacío sin `precios.ver`). */
  prices: CustomerPrice[];
  /** Presentaciones activas (vacío sin `precios.ver`). */
  presentations: PresentationOption[];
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

  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [tipo, setTipo] = useShallowSearchParam('tipo');
  const [zona, setZona] = useShallowSearchParam('zona');
  const [q, setQ] = useShallowSearchParam('q');
  const vista = parseActiveVista(vistaParam);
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

  const needle = query.trim().toLowerCase();
  const base = customers.filter((c) => {
    if (tipo && c.customerTypeId !== tipo) return false;
    if (zona && c.zoneId !== zona) return false;
    if (needle) {
      const hay =
        `${c.name} ${c.contactName ?? ''} ${c.phone ?? ''} ${c.folio} ${c.email ?? ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  const counts = {
    activos: base.filter((c) => c.isActive).length,
    inactivos: base.filter((c) => !c.isActive).length,
    todos: base.length,
  };
  const filtered = base.filter((c) => matchesActiveVista(vista, c.isActive));

  const selected = ver ? customers.find((c) => c.id === ver) : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || tipo || zona || vista !== 'activos');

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
  ];

  function clearFilters() {
    setQ(null, { replace: true, clear: ['tipo', 'zona', 'vista'] });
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

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondary = open ? 'hidden' : 'hidden lg:block';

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
                </>
              }
              applied={applied}
              views={
                <ActiveFilter
                  vista={vista}
                  counts={counts}
                  onChange={(v) => setVistaParam(v === 'activos' ? null : v)}
                />
              }
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Cliente</span>
              <span className={cn('h-5 leading-5', secondary)}>Tipo</span>
              <span className={cn('h-5 leading-5', secondary)}>Zona</span>
              <span className={cn('h-5 text-right leading-5', secondary)}>Crédito</span>
              <span className="h-5 leading-5">Estado</span>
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
                title={hasFilters ? 'Sin clientes con esos filtros' : 'Todavía no hay clientes'}
                description={
                  hasFilters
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
                        <span className="text-text-primary block truncate text-sm font-semibold">
                          {c.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="tabular-nums">{c.folio}</span>
                          {c.contactName && ` · ${c.contactName}`}
                          {c.phone && ` · ${c.phone}`}
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondary)}>
                      {c.customerTypeName}
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondary)}>
                      {c.zoneName ?? '—'}
                    </span>
                    <span
                      className={cn('text-text-primary text-right text-sm tabular-nums', secondary)}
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
                    <span>
                      <ActiveStatusDot active={c.isActive} />
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'cliente' : 'clientes'}
              </span>
              <span>{counts.activos} activos</span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <CustomerDetailPanel
              customer={selected}
              prices={prices.filter((p) => p.customerId === selected.id)}
              presentations={presentations}
              canSeePrices={canSeePrices}
              canEditPrices={canEditPrices && presentations.length > 0}
              canQuote={canQuote}
              canSell={canSell}
              canSeeSales={canSeeSales}
              canSeeQuotes={canSeeQuotes}
              canSeeReceivables={canSeeReceivables}
              onEditPrices={() =>
                setPriceSheet({ open: true, customer: { id: selected.id, name: selected.name } })
              }
              canEdit={canEdit}
              canDeactivate={canDeactivate}
              zones={zones.filter((z) => z.isActive).map((z) => ({ id: z.id, name: z.name }))}
              onAddressesChanged={() => router.refresh()}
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
