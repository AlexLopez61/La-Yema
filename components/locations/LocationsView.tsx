'use client';

/**
 * Ubicaciones — mesa de trabajo del mapa (M5), hermana del Tablero de Entregas.
 *
 * El mapa es la superficie, no un recuadro: la lista de clientes a la izquierda,
 * el mapa alto a la derecha y la ficha o el editor en una tarjeta ENCIMA del
 * mapa, para no perder de vista el punto que se mueve. En celular el mapa va
 * primero y la lista debajo.
 *
 * Una chincheta por dirección ubicada (libreta de la 0013). El color dice el
 * estado —tinta ubicada, Achiote con vencido—: la zona se filtra y agrupa en la
 * lista, así la Yema se queda para la primaria y el foco (§4.2).
 */

import { MapPinned, Maximize, Plus, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

import {
  CustomerLocationCard,
  type LocationDraft,
} from '@/components/locations/CustomerLocationCard';
import type { PointSuggestion } from '@/components/locations/PointPicker';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import {
  ActiveFilter,
  matchesActiveVista,
  type ActiveVista,
} from '@/components/shared/ActiveFilter';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { KpiTile } from '@/components/shared/DetailCard';
import { StatusPill } from '@/components/shared/StatusPill';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { saveCatalogItemAction } from '@/lib/catalogs/actions';
import { formatCurrency } from '@/lib/i18n/formatters';
import { saveAddressPointAction } from '@/lib/locations/actions';
import {
  customerZoneIds,
  defaultAddress,
  isLocated,
  matchesQuery,
  samePoint,
  type Coordinates,
  type CustomerMetrics,
  type DeliveryPoint,
  type LocationCustomer,
  type LocationZone,
} from '@/lib/locations/model';
import { cn } from '@/lib/utils';

import type { MapPin } from './CustomerMap';

const CustomerMap = dynamic(() => import('./CustomerMap'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="bg-muted text-muted-foreground grid size-full place-items-center text-sm"
    >
      Cargando mapa…
    </div>
  ),
});

/**
 * El estado de ubicación se filtra desde los KPI, que ya traen el conteo; un
 * segmentado con las mismas tres opciones diría lo mismo dos veces.
 */
type LocationFilter = 'all' | 'located' | 'missing' | 'suggested';

export function LocationsView({
  initialCustomers,
  initialZones,
  metrics,
  deliveryPoints,
  canEdit,
  canCreateZone,
  canSell,
  canSeeMoney,
}: {
  initialCustomers: LocationCustomer[];
  initialZones: LocationZone[];
  metrics: Record<string, CustomerMetrics>;
  deliveryPoints: DeliveryPoint[];
  canEdit: boolean;
  canCreateZone: boolean;
  canSell: boolean;
  canSeeMoney: boolean;
}) {
  const router = useRouter();
  const [customers, setCustomers] = React.useState(initialCustomers);
  const [zones, setZones] = React.useState(initialZones);
  const [previous, setPrevious] = React.useState({ initialCustomers, initialZones });
  if (previous.initialCustomers !== initialCustomers || previous.initialZones !== initialZones) {
    setPrevious({ initialCustomers, initialZones });
    setCustomers(initialCustomers);
    setZones(initialZones);
  }

  const [query, setQuery] = React.useState('');
  const [zoneFilter, setZoneFilter] = React.useState('all');
  const [locationFilter, setLocationFilter] = React.useState<LocationFilter>('all');
  const [vista, setVista] = React.useState<ActiveVista>('activos');
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef);

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [addressId, setAddressId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<LocationDraft | null>(null);
  const [pending, setPending] = React.useState<string | null>(null);
  const [discard, setDiscard] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [fitTick, setFitTick] = React.useState(0);
  const [focusTick, setFocusTick] = React.useState(0);
  const [newZone, setNewZone] = React.useState(false);
  const [zoneName, setZoneName] = React.useState('');
  const [zoneError, setZoneError] = React.useState('');
  const [zoneSaving, setZoneSaving] = React.useState(false);

  const selected = customers.find((customer) => customer.id === selectedId) ?? null;

  /** GPS de entregas que todavía no es la ubicación de ninguna dirección. */
  const suggestions = React.useMemo(() => {
    const byCustomer = new Map<string, DeliveryPoint[]>();
    for (const item of deliveryPoints) {
      const customer = customers.find((c) => c.id === item.customerId);
      if (!customer) continue;
      const already = customer.addresses.some((a) => samePoint(a.point, item.point));
      if (already) continue;
      byCustomer.set(item.customerId, [...(byCustomer.get(item.customerId) ?? []), item]);
    }
    return byCustomer;
  }, [deliveryPoints, customers]);

  const counts = React.useMemo(() => {
    const active = customers.filter((c) => matchesActiveVista(vista, c.isActive));
    return {
      total: active.length,
      located: active.filter(isLocated).length,
      missing: active.filter((c) => !isLocated(c)).length,
      suggested: active.filter((c) => suggestions.has(c.id)).length,
      activos: customers.filter((c) => c.isActive).length,
      inactivos: customers.filter((c) => !c.isActive).length,
      todos: customers.length,
    };
  }, [customers, vista, suggestions]);

  const filtered = React.useMemo(() => {
    const needle = query.trim();
    const list = customers.filter((customer) => {
      if (!matchesActiveVista(vista, customer.isActive)) return false;
      if (zoneFilter !== 'all') {
        const ids = customerZoneIds(customer);
        const matchesZone = zoneFilter === 'none' ? ids.includes(null) : ids.includes(zoneFilter);
        if (!matchesZone) return false;
      }
      if (locationFilter === 'located' && !isLocated(customer)) return false;
      if (locationFilter === 'missing' && isLocated(customer)) return false;
      if (locationFilter === 'suggested' && !suggestions.has(customer.id)) return false;
      return matchesQuery(customer, needle);
    });
    // Lo que estás viendo no se te desaparece por un filtro (p. ej. al adoptar
    // el GPS de una entrega, ese cliente deja de tener sugerencia).
    if (selectedId && !list.some((customer) => customer.id === selectedId)) {
      const current = customers.find((customer) => customer.id === selectedId);
      if (current) return [...list, current].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }
    return list;
  }, [customers, query, zoneFilter, locationFilter, vista, suggestions, selectedId]);

  const pins = React.useMemo<MapPin[]>(
    () =>
      filtered.flatMap((customer) =>
        customer.addresses
          .filter((address) => address.point !== null)
          .map((address) => ({
            id: address.id,
            customerId: customer.id,
            point: address.point!,
            title: customer.name,
            subtitle: address.label,
            overdue: (metrics[customer.id]?.overdue ?? 0) > 0,
          })),
      ),
    [filtered, metrics],
  );

  const groups = React.useMemo(() => {
    const grouped = new Map<string, LocationCustomer[]>();
    for (const customer of filtered) {
      const id = customer.zoneId ?? 'none';
      grouped.set(id, [...(grouped.get(id) ?? []), customer]);
    }
    return [...grouped]
      .map(([id, members]) => ({
        id,
        members,
        name: zones.find((zone) => zone.id === id)?.name ?? 'Sin colonia / zona',
      }))
      .sort((a, b) =>
        a.id === 'none' ? 1 : b.id === 'none' ? -1 : a.name.localeCompare(b.name, 'es'),
      );
  }, [filtered, zones]);

  const filtersOn =
    Boolean(query) || zoneFilter !== 'all' || locationFilter !== 'all' || vista !== 'activos';

  function resetEditor() {
    setDraft(null);
    setError('');
    setFieldErrors({});
  }

  function selectCustomer(id: string, address?: string) {
    if (saving) return;
    if (draft) {
      setPending(id);
      setDiscard(true);
      return;
    }
    setSelectedId(id);
    setAddressId(address ?? null);
    setError('');
    setFocusTick((tick) => tick + 1);
  }

  function startEditing(target: string | null) {
    if (!selected) return;
    const address = target ? selected.addresses.find((a) => a.id === target) : null;
    setAddressId(address?.id ?? null);
    setDraft({
      addressId: address?.id,
      label: address?.label ?? (selected.addresses.length ? '' : 'Principal'),
      address: address?.address ?? '',
      references: address?.references ?? '',
      zoneId: address?.zoneId ?? selected.zoneId ?? null,
      isDefault: address?.isDefault ?? selected.addresses.length === 0,
      point: address?.point ?? null,
      source: address?.source ?? 'mapa',
    });
    setError('');
    setFieldErrors({});
  }

  const pickPoint = React.useCallback((point: Coordinates) => {
    setDraft((current) => (current ? { ...current, point, source: 'mapa' } : current));
    setError('');
  }, []);

  const suggestion: PointSuggestion | null = React.useMemo(() => {
    if (!selected) return null;
    const list = suggestions.get(selected.id);
    if (!list?.length) return null;
    const match = draft?.addressId
      ? (list.find((item) => item.addressId === draft.addressId) ?? list[0]!)
      : list[0]!;
    return { point: match.point, at: match.at, folio: match.folio };
  }, [selected, suggestions, draft]);

  const adoptSuggestion = React.useCallback(() => {
    if (!suggestion) return;
    setDraft((current) =>
      current ? { ...current, point: suggestion.point, source: 'entrega' } : current,
    );
  }, [suggestion]);

  async function save() {
    if (!selected || !draft || saving) return;
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const result = await saveAddressPointAction({
        customerId: selected.id,
        addressId: draft.addressId,
        label: draft.label,
        address: draft.address,
        references: draft.references,
        zoneId: draft.zoneId,
        isDefault: draft.isDefault,
        point: draft.point,
        source: draft.source,
      });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      const saved = result.data;
      setCustomers((current) =>
        current.map((customer) => {
          if (customer.id !== selected.id) return customer;
          const next = {
            id: saved.id,
            label: draft.label.trim(),
            address: draft.address.trim() || null,
            references: draft.references.trim() || null,
            location: saved.location,
            zoneId: saved.zoneId,
            isDefault: saved.isDefault,
            point: saved.point,
            source: saved.source,
            locatedAt: saved.point ? new Date().toISOString() : null,
          };
          const addresses = customer.addresses.some((a) => a.id === saved.id)
            ? customer.addresses.map((a) => (a.id === saved.id ? next : a))
            : [...customer.addresses, next];
          return {
            ...customer,
            zoneId: saved.isDefault ? saved.zoneId : customer.zoneId,
            addresses: addresses.map((a) =>
              saved.isDefault && a.id !== saved.id ? { ...a, isDefault: false } : a,
            ),
          };
        }),
      );
      setAddressId(saved.id);
      resetEditor();
      if (saved.point) setFocusTick((tick) => tick + 1);
      toast.success(saved.point ? 'Ubicación guardada' : 'Dirección guardada sin ubicación');
      router.refresh();
    } catch {
      setError('No se pudo guardar. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  async function createZone(event: React.FormEvent) {
    event.preventDefault();
    if (zoneSaving) return;
    setZoneSaving(true);
    setZoneError('');
    try {
      const result = await saveCatalogItemAction({ kind: 'zones', name: zoneName });
      if (!result.ok) {
        setZoneError(result.error);
        return;
      }
      setZones((current) =>
        [...current, { id: result.data.id, name: zoneName.trim(), isActive: true }].sort((a, b) =>
          a.name.localeCompare(b.name, 'es'),
        ),
      );
      setDraft((current) => (current ? { ...current, zoneId: result.data.id } : current));
      setNewZone(false);
      setZoneName('');
      toast.success('Colonia / zona creada');
    } catch {
      setZoneError('No se pudo crear la colonia. Inténtalo de nuevo.');
    } finally {
      setZoneSaving(false);
    }
  }

  return (
    <PageContainer>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search
            aria-hidden
            className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            ref={searchRef}
            aria-label="Buscar clientes"
            placeholder="Buscar cliente, teléfono o dirección…"
            value={query}
            disabled={draft !== null}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedId(null);
            }}
            className="pl-9"
          />
        </div>
        <Select
          value={zoneFilter}
          disabled={draft !== null}
          onValueChange={(value) => {
            setZoneFilter(value);
            setSelectedId(null);
          }}
        >
          <SelectTrigger className="w-full sm:w-52" aria-label="Filtrar por colonia o zona">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las colonias / zonas</SelectItem>
            <SelectItem value="none">Sin colonia / zona</SelectItem>
            {zones.map((zone) => (
              <SelectItem key={zone.id} value={zone.id}>
                {zone.name}
                {!zone.isActive && ' (inactiva)'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ActiveFilter
          vista={vista}
          counts={{ activos: counts.activos, inactivos: counts.inactivos, todos: counts.todos }}
          onChange={(value) => {
            setVista(value);
            setSelectedId(null);
          }}
        />
        {canCreateZone && (
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => {
              setNewZone(true);
              setZoneError('');
            }}
          >
            <Plus className="size-4" />
            Nueva colonia / zona
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          label="Clientes"
          value={counts.total}
          detail={`${filtered.length} con los filtros`}
          active={locationFilter === 'all'}
          onClick={() => setLocationFilter('all')}
        />
        <KpiTile
          label="Ubicados"
          value={counts.located}
          detail={`${pins.length} chinchetas en el mapa`}
          active={locationFilter === 'located'}
          onClick={() => setLocationFilter('located')}
        />
        <KpiTile
          label="Por ubicar"
          value={counts.missing}
          detail={counts.missing ? 'Pídeles su ubicación' : 'Todos ubicados'}
          active={locationFilter === 'missing'}
          onClick={() => setLocationFilter('missing')}
        />
        <KpiTile
          label="Con GPS de entrega"
          value={counts.suggested}
          detail={counts.suggested ? 'Sin adoptar todavía' : 'Nada por adoptar'}
          active={locationFilter === 'suggested'}
          onClick={() => setLocationFilter(locationFilter === 'suggested' ? 'all' : 'suggested')}
        />
      </div>

      {customers.length === 0 ? (
        <EmptyState
          icon={<MapPinned className="size-6" />}
          title="Todavía no hay clientes"
          description="Cuando registres un cliente aparecerá aquí para ubicarlo en el mapa y asignarle una colonia."
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(300px,360px)_minmax(0,1fr)]">
          <div className="bg-card order-2 rounded-2xl p-3 lg:order-1">
            <div className="text-muted-foreground flex items-center justify-between px-1 pb-2 text-xs">
              <span>
                {filtered.length} {filtered.length === 1 ? 'cliente' : 'clientes'}
              </span>
              {filtersOn && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={draft !== null}
                  onClick={() => {
                    setQuery('');
                    setZoneFilter('all');
                    setLocationFilter('all');
                    setVista('activos');
                    setSelectedId(null);
                  }}
                >
                  Limpiar
                </Button>
              )}
            </div>
            <div className="max-h-[min(70vh,640px)] space-y-3 overflow-y-auto">
              {groups.map((group) => (
                <section key={group.id}>
                  <h2 className="text-soft-foreground bg-card sticky top-0 z-10 flex items-center gap-2 px-2 py-2 text-xs font-semibold">
                    {group.name}
                    <span className="text-muted-foreground ml-auto tabular-nums">
                      {group.members.filter(isLocated).length}/{group.members.length} ubicados
                    </span>
                  </h2>
                  <div className="space-y-0.5">
                    {group.members.map((customer) => {
                      const money = canSeeMoney ? metrics[customer.id] : undefined;
                      const located = isLocated(customer);
                      return (
                        <button
                          key={customer.id}
                          type="button"
                          disabled={saving}
                          aria-pressed={customer.id === selectedId}
                          onClick={() => selectCustomer(customer.id)}
                          className={cn(
                            'hover:bg-row-hover focus-visible:shadow-focus w-full cursor-pointer rounded-xl p-2.5 text-left outline-none transition-colors duration-150',
                            customer.id === selectedId && 'bg-muted',
                          )}
                        >
                          <span className="flex items-start justify-between gap-2">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">
                                {customer.name}
                              </span>
                              <span className="text-muted-foreground mt-0.5 block truncate text-xs">
                                {customer.contactName ||
                                  defaultAddress(customer)?.address ||
                                  customer.folio}
                              </span>
                            </span>
                            {money && money.amount > 0 && (
                              <span className="text-soft-foreground shrink-0 text-xs tabular-nums">
                                {formatCurrency(money.amount)}
                              </span>
                            )}
                          </span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {located ? (
                              <StatusPill tone="success">
                                {customer.addresses.filter((a) => a.point).length > 1
                                  ? `${customer.addresses.filter((a) => a.point).length} ubicaciones`
                                  : 'Ubicado'}
                              </StatusPill>
                            ) : (
                              <StatusPill tone="warning">Por ubicar</StatusPill>
                            )}
                            {suggestions.has(customer.id) && (
                              <StatusPill tone="info">GPS de entrega</StatusPill>
                            )}
                            {money && money.overdue > 0 && (
                              <span className="text-destructive text-xs font-semibold tabular-nums">
                                Vencido {formatCurrency(money.overdue)}
                              </span>
                            )}
                            {!customer.isActive && (
                              <span className="text-muted-foreground text-xs">Inactivo</span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
              {!groups.length && (
                <p className="text-muted-foreground p-4 text-sm">
                  No hay clientes con esos filtros.
                </p>
              )}
            </div>
          </div>

          <div className="bg-card order-1 overflow-hidden rounded-2xl lg:sticky lg:top-4 lg:order-2">
            <CustomerMap
              className={cn(
                // En escritorio el mapa cabe entero en la pantalla (toolbar + KPIs
                // ocupan ~17rem), así la tarjeta flotante nunca queda bajo el pliegue.
                'w-full lg:h-[calc(100vh-17rem)] lg:min-h-[460px]',
                selected ? 'h-[72vh] min-h-[420px]' : 'h-[52vh] min-h-[360px]',
              )}
              pins={pins}
              selectedCustomerId={selectedId}
              draft={draft?.point ?? null}
              editing={draft !== null}
              suggestion={draft ? (suggestion?.point ?? null) : null}
              fitKey={`${zoneFilter}|${locationFilter}|${vista}|${query.trim()}|${fitTick}`}
              focusTick={focusTick}
              focusAddressId={addressId}
              onSelect={selectCustomer}
              onPick={pickPoint}
              onAdoptSuggestion={adoptSuggestion}
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-start justify-between gap-2 py-2 pr-2 pl-12">
                <p className="bg-card/90 text-muted-foreground pointer-events-auto rounded-lg px-2.5 py-1.5 text-xs shadow-xs">
                  {draft
                    ? 'Toca el mapa o arrastra el punto'
                    : `${pins.length} ${pins.length === 1 ? 'chincheta' : 'chinchetas'}`}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="pointer-events-auto"
                  onClick={() => setFitTick((value) => value + 1)}
                >
                  <Maximize className="size-3.5" />
                  Ver todos
                </Button>
              </div>
              {selected && (
                <div className="absolute inset-x-2 bottom-2 z-[500] max-h-[78%] lg:max-w-md">
                  <CustomerLocationCard
                    customer={selected}
                    zones={zones}
                    metrics={canSeeMoney ? (metrics[selected.id] ?? null) : null}
                    suggestion={suggestion}
                    selectedAddressId={addressId}
                    draft={draft}
                    saving={saving}
                    error={error}
                    canEdit={canEdit}
                    canSell={canSell}
                    canSeeMoney={canSeeMoney}
                    fieldErrors={fieldErrors}
                    onSelectAddress={(id) => {
                      setAddressId(id);
                      const point = selected.addresses.find((a) => a.id === id)?.point;
                      if (point) setFocusTick((tick) => tick + 1);
                    }}
                    onStartEditing={startEditing}
                    onDraftChange={setDraft}
                    onNewZone={() => {
                      setNewZone(true);
                      setZoneError('');
                    }}
                    onCancel={() => {
                      setPending(selectedId);
                      setDiscard(true);
                    }}
                    onSubmit={save}
                    onClose={() => {
                      if (draft) {
                        setPending(null);
                        setDiscard(true);
                        return;
                      }
                      setSelectedId(null);
                    }}
                  />
                </div>
              )}
            </CustomerMap>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={discard}
        title="¿Descartar los cambios de ubicación?"
        description="Lo que no guardaste se perderá."
        confirmLabel="Descartar cambios"
        onOpenChange={setDiscard}
        onConfirm={() => {
          resetEditor();
          setSelectedId(pending);
          setDiscard(false);
        }}
      />

      <NajaModal
        open={newZone}
        onOpenChange={(open) => {
          if (!zoneSaving) setNewZone(open);
        }}
        title="Nueva colonia / zona"
        description="Se agrega al catálogo de zonas y puedes asignarla a tus clientes."
        size="sm"
        footer={
          <>
            <Button variant="outline" disabled={zoneSaving} onClick={() => setNewZone(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-location-zone" disabled={zoneSaving}>
              {zoneSaving ? 'Guardando…' : 'Crear colonia / zona'}
            </Button>
          </>
        }
      >
        <form id="new-location-zone" onSubmit={createZone} className="space-y-3">
          <label className="block space-y-2 text-sm">
            <span>Nombre</span>
            <Input
              value={zoneName}
              onChange={(event) => setZoneName(event.target.value)}
              minLength={2}
              maxLength={60}
              required
              placeholder="Ej. Colonia Centro"
              disabled={zoneSaving}
            />
          </label>
          {zoneError && (
            <p role="alert" className="text-destructive text-sm">
              {zoneError}
            </p>
          )}
        </form>
      </NajaModal>
    </PageContainer>
  );
}
