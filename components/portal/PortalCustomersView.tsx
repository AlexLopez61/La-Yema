'use client';

/**
 * Portal de vendedores · Clientes (M2 lista + ficha en panel, `?ver=`). Todos
 * los clientes activos: el vendedor los busca por negocio, encargado, teléfono
 * o folio, ve quién debe y quién va atrasado, y abre la ficha para levantarle
 * un pedido. Vistas Todos · Con saldo · Atrasados y la zona en el popover.
 * `?nuevo=1` abre el alta rápida (`portal.clientes`).
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, SearchX, Store } from 'lucide-react';

import { QuickCustomerModal } from '@/components/customers/QuickCustomerModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PortalCustomerDetail } from '@/components/portal/PortalCustomerDetail';
import {
  HybridSplit,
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
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { customerMatches, looksLikePhone } from '@/lib/customers/phone';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { createPortalCustomerAction } from '@/lib/portal/actions';
import type { PortalCustomer } from '@/lib/portal/model';
import { cn } from '@/lib/utils';

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_120px_128px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';

type Vista = 'todos' | 'saldo' | 'atraso';
const VISTAS: Vista[] = ['todos', 'saldo', 'atraso'];
const VISTA_LABEL: Record<Vista, string> = {
  todos: 'Todos',
  saldo: 'Con saldo',
  atraso: 'Atrasados',
};
const VISTA_HINT: Record<Vista, string> = {
  todos: 'Todos los clientes activos. Toca uno para ver su saldo, sus pedidos y levantarle otro.',
  saldo: 'Clientes que deben algo, al corriente o no.',
  atraso: 'Clientes con pagos vencidos: la oficina puede no confirmarles crédito.',
};

function inVista(c: PortalCustomer, vista: Vista): boolean {
  if (vista === 'saldo') return c.balance > 0;
  if (vista === 'atraso') return c.overdue > 0;
  return true;
}

export function PortalCustomersView({
  customers,
  zones,
  customerTypes,
  canCreate,
  today,
}: {
  customers: PortalCustomer[];
  /** Para el alta rápida (solo con `portal.clientes`). */
  zones: { id: string; name: string }[];
  customerTypes: { id: string; name: string }[];
  canCreate: boolean;
  today: string;
}) {
  const router = useRouter();
  const [ver, setVer] = useShallowSearchParam('ver');
  const [q, setQ] = useShallowSearchParam('q');
  const [zona, setZona] = useShallowSearchParam('zona');
  const [vistaParam, setVista] = useShallowSearchParam('vista');
  const [nuevo, setNuevo] = useShallowSearchParam('nuevo');
  const vista: Vista = VISTAS.includes(vistaParam as Vista) ? (vistaParam as Vista) : 'todos';
  const query = q ?? '';
  const quickOpen = canCreate && customerTypes.length > 0 && nuevo === '1';

  const base = customers.filter((c) => customerMatches(query, c) && (!zona || c.zone?.id === zona));
  const filtered = base
    .filter((c) => inVista(c, vista))
    .sort((a, b) => (vista === 'atraso' ? b.overdue - a.overdue : 0));
  const selected = ver ? customers.find((c) => c.id === ver) : undefined;
  const open = selected !== undefined;

  const vistaOptions: SegmentedOption<Vista>[] = VISTAS.map((v) => ({
    value: v,
    label: `${VISTA_LABEL[v]} · ${base.filter((c) => inVista(c, v)).length}`,
  }));
  const zoneOptions: FilterOption[] = [
    ...new Map(customers.flatMap((c) => (c.zone ? [[c.zone.id, c.zone.name] as const] : []))),
  ]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  const applied = [
    {
      key: 'zona',
      label: 'Zona',
      text: zoneOptions.find((o) => o.value === zona)?.label,
      clear: () => setZona(null, { replace: true }),
    },
  ].filter((f) => f.text);
  const hasFilters = Boolean(query.trim() || zona);

  function openQuick() {
    setNuevo('1', { replace: true });
  }

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondary = open ? 'hidden' : 'hidden lg:block';
  const totalBalance = filtered.reduce((sum, c) => sum + c.balance, 0);

  const newButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} onClick={openQuick}>
      <Plus className="size-3.5" strokeWidth={1.5} />
      Cliente nuevo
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
              title="Clientes"
              actionInBar
              action={canCreate && customerTypes.length > 0 ? newButton('default') : undefined}
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar por negocio, encargado, teléfono o folio…',
                ariaLabel: 'Buscar clientes',
              }}
              filtersTitle="Filtros de clientes"
              filters={
                <FilterSelect
                  label="Zona"
                  allLabel="Todas"
                  options={zoneOptions}
                  value={zona ?? undefined}
                  onChange={(v) => setZona(v ?? null, { replace: true })}
                />
              }
              applied={applied}
              views={
                <SegmentedControl
                  variant="glass"
                  className="w-max"
                  aria-label="Vista de clientes"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => setVista(v === 'todos' ? null : v, { replace: true })}
                />
              }
              hint={VISTA_HINT[vista]}
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Cliente</span>
              <span className={cn('h-5 leading-5', secondary)}>Zona</span>
              <span className={cn('h-5 leading-5', secondary)}>Última compra</span>
              <span className="h-5 text-right leading-5">Saldo</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <Store size={24} strokeWidth={1.5} />
                  )
                }
                title={
                  hasFilters
                    ? 'Sin clientes con esa búsqueda'
                    : vista === 'todos'
                      ? 'Todavía no hay clientes'
                      : vista === 'saldo'
                        ? 'Nadie debe nada'
                        : 'Nadie va atrasado'
                }
                description={
                  hasFilters
                    ? canCreate
                      ? '¿Es un cliente nuevo? Dalo de alta y levántale el pedido.'
                      : 'Prueba con otra búsqueda o pide a la oficina que lo dé de alta.'
                    : undefined
                }
                action={
                  hasFilters && canCreate && customerTypes.length > 0 ? (
                    newButton('outline')
                  ) : hasFilters ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQ(null, { replace: true, clear: ['zona'] })}
                    >
                      Limpiar búsqueda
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
                    <span className="flex min-h-10 min-w-0 items-center gap-3 py-1">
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
                        {(c.pendingOrders > 0 || c.zone) && (
                          <span
                            className={cn(
                              'text-text-secondary block truncate text-xs',
                              !open && 'lg:hidden',
                            )}
                          >
                            {[
                              c.zone?.name,
                              c.pendingOrders > 0 &&
                                (c.pendingOrders === 1
                                  ? 'un pedido por confirmar'
                                  : `${c.pendingOrders} pedidos por confirmar`),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondary)}>
                      {c.zone?.name ?? '—'}
                      {c.pendingOrders > 0 && (
                        <span className="text-text-tertiary block truncate text-xs">
                          {c.pendingOrders === 1
                            ? 'Un pedido por confirmar'
                            : `${c.pendingOrders} pedidos por confirmar`}
                        </span>
                      )}
                    </span>
                    <span className={cn('text-text-secondary text-sm tabular-nums', secondary)}>
                      {c.lastSaleDate ? formatDate(c.lastSaleDate) : '—'}
                    </span>
                    <span className="text-right">
                      {c.balance > 0 ? (
                        <span className="text-text-primary block text-sm font-semibold tabular-nums">
                          {formatCurrency(c.balance)}
                        </span>
                      ) : (
                        <span className="text-text-tertiary block text-sm">Al corriente</span>
                      )}
                      {c.overdue > 0 && (
                        <span className="text-destructive block text-xs tabular-nums">
                          vencido {formatCurrency(c.overdue)}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'cliente' : 'clientes'}
              </span>
              {totalBalance > 0 && (
                <span className="tabular-nums">deben {formatCurrency(totalBalance)}</span>
              )}
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <PortalCustomerDetail
              key={selected.id}
              customer={selected}
              today={today}
              onClose={() => setVer(null)}
            />
          ) : null
        }
      />

      <QuickCustomerModal
        initial={
          quickOpen
            ? looksLikePhone(query)
              ? { name: '', phone: query.trim() }
              : { name: query.trim(), phone: '' }
            : null
        }
        customers={customers}
        customerTypes={customerTypes}
        zones={zones}
        createAction={createPortalCustomerAction}
        submitLabel="Dar de alta"
        description="Lo básico para levantarle el pedido; el crédito lo decide la oficina."
        onOpenChange={(o) => {
          if (!o) setNuevo(null, { replace: true });
        }}
        onCreated={(created) => {
          // El modal ya avisa «… dado de alta».
          setNuevo(null, { replace: true, clear: ['q'] });
          setVer(created.id);
          router.refresh();
        }}
        onUseExisting={(id) => {
          setNuevo(null, { replace: true, clear: ['q'] });
          setVer(id);
        }}
      />
    </PageContainer>
  );
}
