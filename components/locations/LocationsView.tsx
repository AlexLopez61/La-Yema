'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { LocateFixed, MapPin, MapPinned, Maximize, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageContainer } from '@/components/patterns/PageContainer';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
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
import { saveCustomerLocationAction } from '@/lib/locations/actions';
import { saveCatalogItemAction } from '@/lib/catalogs/actions';
import {
  parseMapCoordinates,
  pointToMapsUrl,
  zoneColor,
  type Coordinates,
  type LocationCustomer,
  type LocationZone,
} from '@/lib/locations/model';
import { cn } from '@/lib/utils';

const CustomerMap = dynamic(() => import('./CustomerMap'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="grid h-[420px] place-items-center bg-bg-overlay text-sm text-text-tertiary sm:h-[520px]"
    >
      Cargando mapa…
    </div>
  ),
});
type LocationFilter = 'all' | 'located' | 'missing';
type Draft = {
  address: string;
  zoneId: string | null;
  point: Coordinates | null;
  pointTouched: boolean;
};

export function LocationsView({
  initialCustomers,
  initialZones,
  canEdit,
  canCreateZone,
}: {
  initialCustomers: LocationCustomer[];
  initialZones: LocationZone[];
  canEdit: boolean;
  canCreateZone: boolean;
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
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const selected = customers.find((customer) => customer.id === selectedId);
  const savedMapHref =
    selected?.mapsUrl && /^https?:\/\//i.test(selected.mapsUrl) ? selected.mapsUrl : null;
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [pendingSelection, setPendingSelection] = React.useState<string | null>(null);
  const [discard, setDiscard] = React.useState(false);
  const [input, setInput] = React.useState('');
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const savingRef = React.useRef(false);
  const [locating, setLocating] = React.useState(false);
  const locationRequest = React.useRef(0);
  const [fitRequest, setFitRequest] = React.useState(0);
  const [newZone, setNewZone] = React.useState(false);
  const [zoneName, setZoneName] = React.useState('');
  const [zoneError, setZoneError] = React.useState('');
  const [zoneSaving, setZoneSaving] = React.useState(false);

  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const filtered = React.useMemo(() => {
    const needle = normalize(query.trim());
    return customers.filter(
      (customer) =>
        (zoneFilter === 'all' ||
          (zoneFilter === 'none' ? !customer.zoneId : customer.zoneId === zoneFilter)) &&
        (locationFilter === 'all' ||
          (locationFilter === 'located'
            ? customer.coordinates !== null
            : customer.coordinates === null)) &&
        (!needle ||
          normalize(
            `${customer.name} ${customer.businessName ?? ''} ${customer.folio} ${customer.phone ?? ''} ${customer.address ?? ''}`,
          ).includes(needle)),
    );
  }, [customers, query, zoneFilter, locationFilter]);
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
  const located = customers.filter((customer) => customer.coordinates).length;
  const mappedCount = filtered.filter((customer) => customer.coordinates).length;

  function resetEditor() {
    locationRequest.current += 1;
    setLocating(false);
    setDraft(null);
    setInput('');
    setError('');
  }
  function selectCustomer(id: string) {
    if (saving || id === selectedId) return;
    if (draft) {
      setPendingSelection(id);
      setDiscard(true);
      return;
    }
    setSelectedId(id);
    setError('');
  }
  function startEditing() {
    if (!selected) return;
    setDraft({
      address: selected.address ?? '',
      zoneId: selected.zoneId,
      point: selected.coordinates,
      pointTouched: false,
    });
    setInput('');
    setError('');
  }
  const pickPoint = React.useCallback((point: Coordinates) => {
    if (savingRef.current) return;
    locationRequest.current += 1;
    setLocating(false);
    setDraft((current) => (current ? { ...current, point, pointTouched: true } : current));
    setError('');
  }, []);
  function importPoint() {
    const point = parseMapCoordinates(input);
    if (!point) {
      setError(
        'No encontramos un punto exacto en ese texto. Pega coordenadas como 19.4326, -99.1332 o marca la ubicación en el mapa. Los enlaces cortos deben abrirse primero en Google Maps.',
      );
      return;
    }
    pickPoint(point);
    setInput('');
  }
  function useMyLocation() {
    if (!navigator.geolocation) {
      setError(
        'Tu navegador no permite consultar tu ubicación. Puedes marcar el punto en el mapa.',
      );
      return;
    }
    const request = ++locationRequest.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (request !== locationRequest.current) return;
        setLocating(false);
        pickPoint({ lat: position.coords.latitude, lng: position.coords.longitude });
      },
      () => {
        if (request !== locationRequest.current) return;
        setLocating(false);
        setError(
          'No pudimos obtener tu ubicación. Permite el acceso o selecciona el punto en el mapa.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }
  async function saveLocation(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !draft || savingRef.current) return;
    if (input.trim()) {
      setError('Pulsa “Usar punto” para aplicar el enlace o las coordenadas antes de guardar.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await saveCustomerLocationAction({
        customerId: selected.id,
        address: draft.address,
        zoneId: draft.zoneId,
        ...(draft.pointTouched ? { coordinates: draft.point } : {}),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCustomers((current) =>
        current.map((customer) =>
          customer.id === selected.id ? { ...customer, ...result.data } : customer,
        ),
      );
      resetEditor();
      toast.success('Ubicación y colonia guardadas');
      router.refresh();
    } catch {
      setError('No se pudo guardar. Inténtalo de nuevo.');
    } finally {
      savingRef.current = false;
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Ubicaciones</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Ubica a los clientes que te han comprado y organízalos por colonia o zona.
          </p>
        </div>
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
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Clientes con compras', value: customers.length },
          { label: 'Ubicados en el mapa', value: located },
          { label: 'Por ubicar', value: customers.length - located },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl bg-bg-surface p-4">
            <p className="text-xs text-text-tertiary">{item.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{item.value}</p>
          </div>
        ))}
      </div>
      <div className="space-y-4 rounded-3xl bg-bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              aria-hidden
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary"
            />
            <Input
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
          <div className="flex flex-wrap gap-1" role="group" aria-label="Estado de ubicación">
            {(
              [
                { value: 'all', label: 'Todos' },
                { value: 'located', label: 'Ubicados' },
                { value: 'missing', label: 'Por ubicar' },
              ] as const
            ).map((option) => (
              <Button
                key={option.value}
                size="sm"
                variant={locationFilter === option.value ? 'secondary' : 'ghost'}
                aria-pressed={locationFilter === option.value}
                disabled={draft !== null}
                onClick={() => {
                  setLocationFilter(option.value);
                  setSelectedId(null);
                }}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
        {customers.length === 0 ? (
          <EmptyState
            icon={<MapPinned className="size-6" />}
            title="Todavía no hay clientes con compras"
            description="Cuando registres una venta, el cliente aparecerá aquí para ubicarlo y asignarle una colonia."
          />
        ) : (
          <div className="grid items-start gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
            <div className="order-2 space-y-3 xl:order-1">
              <div className="flex items-center justify-between text-xs text-text-tertiary">
                <span>
                  {filtered.length} clientes · {mappedCount} en el mapa
                </span>
                {(query || zoneFilter !== 'all' || locationFilter !== 'all') && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={draft !== null}
                    onClick={() => {
                      setQuery('');
                      setZoneFilter('all');
                      setLocationFilter('all');
                      setSelectedId(null);
                    }}
                  >
                    Limpiar
                  </Button>
                )}
              </div>
              <div className="max-h-[560px] space-y-3 overflow-y-auto">
                {groups.map((group) => (
                  <section key={group.id}>
                    <h2 className="sticky top-0 z-10 flex items-center gap-2 bg-bg-surface px-2 py-2 text-xs font-medium text-text-secondary">
                      <span
                        className="size-2 rounded-full"
                        style={{
                          backgroundColor: zoneColor(group.id === 'none' ? null : group.id),
                        }}
                      />
                      {group.name}
                      <span className="ml-auto tabular-nums">{group.members.length}</span>
                    </h2>
                    <div className="space-y-1">
                      {group.members.map((customer) => (
                        <button
                          key={customer.id}
                          type="button"
                          disabled={saving}
                          aria-pressed={customer.id === selectedId}
                          onClick={() => selectCustomer(customer.id)}
                          className={cn(
                            'w-full rounded-xl p-3 text-left transition-colors hover:bg-bg-overlay focus-visible:shadow-focus focus-visible:outline-none',
                            customer.id === selectedId && 'bg-bg-overlay',
                          )}
                        >
                          <span className="block truncate text-sm font-medium">
                            {customer.name}
                          </span>
                          <span className="mt-1 block truncate text-xs text-text-tertiary">
                            {customer.businessName || customer.address || customer.folio}
                          </span>
                          <span
                            className={cn(
                              'mt-1 flex items-center gap-1 text-xs',
                              customer.coordinates ? 'text-text-secondary' : 'text-warning-text',
                            )}
                          >
                            <MapPin aria-hidden className="size-3" />
                            {customer.coordinates ? 'Ubicación registrada' : 'Por ubicar'}
                            {!customer.isActive && ' · Inactivo'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                {!groups.length && (
                  <p className="p-4 text-sm text-text-secondary">
                    No hay clientes con esos filtros.
                  </p>
                )}
              </div>
            </div>
            <div className="order-1 min-w-0 space-y-4 xl:order-2">
              <div className="overflow-hidden rounded-2xl border border-border-subtle">
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <p className="text-xs text-text-secondary">
                    {draft ? `Ubicando a ${selected?.name}` : 'Selecciona un cliente o un marcador'}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setFitRequest((value) => value + 1)}
                  >
                    <Maximize className="size-3.5" />
                    Ver todos
                  </Button>
                </div>
                <CustomerMap
                  customers={filtered}
                  selectedId={selectedId}
                  draft={draft?.point ?? null}
                  editing={draft !== null && !saving}
                  fitRequest={fitRequest}
                  onSelect={selectCustomer}
                  onPick={pickPoint}
                />
              </div>
              {selected ? (
                <div className="rounded-2xl border border-border-subtle p-4">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-medium">{selected.name}</h2>
                      <p className="text-xs text-text-tertiary">
                        {selected.folio}
                        {selected.phone && ` · ${selected.phone}`}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Cerrar detalle de ubicación"
                      disabled={saving}
                      onClick={() => {
                        if (draft) {
                          setPendingSelection(null);
                          setDiscard(true);
                        } else setSelectedId(null);
                      }}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                  {draft ? (
                    <form onSubmit={saveLocation} className="space-y-4">
                      <fieldset disabled={saving} className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <label className="space-y-1.5 text-xs text-text-secondary">
                            <span>Dirección</span>
                            <Input
                              value={draft.address}
                              maxLength={200}
                              onChange={(event) =>
                                setDraft({ ...draft, address: event.target.value })
                              }
                              placeholder="Calle, número y colonia"
                            />
                          </label>
                          <div className="space-y-1.5">
                            <label htmlFor="location-zone" className="text-xs text-text-secondary">
                              Colonia / zona
                            </label>
                            <Select
                              value={draft.zoneId ?? 'none'}
                              onValueChange={(value) =>
                                setDraft({ ...draft, zoneId: value === 'none' ? null : value })
                              }
                            >
                              <SelectTrigger id="location-zone" className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Sin asignar</SelectItem>
                                {zones
                                  .filter((zone) => zone.isActive || zone.id === draft.zoneId)
                                  .map((zone) => (
                                    <SelectItem key={zone.id} value={zone.id}>
                                      {zone.name}
                                      {!zone.isActive && ' (inactiva)'}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="location-input" className="text-xs text-text-secondary">
                            Enlace de Google Maps o coordenadas
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <Input
                              id="location-input"
                              className="min-w-40 flex-1"
                              value={input}
                              onChange={(event) => setInput(event.target.value)}
                              placeholder="19.4326, -99.1332"
                            />
                            <Button type="button" variant="outline" onClick={importPoint}>
                              Usar punto
                            </Button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={locating}
                            onClick={useMyLocation}
                          >
                            <LocateFixed className="size-3.5" />
                            {locating ? 'Obteniendo ubicación…' : 'Usar mi ubicación'}
                          </Button>
                          <span className="text-xs text-text-tertiary">
                            Úsala cuando estés en el domicilio del cliente.
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-overlay p-3">
                          <p className="text-xs tabular-nums">
                            {draft.point
                              ? `Punto: ${draft.point.lat.toFixed(6)}, ${draft.point.lng.toFixed(6)}`
                              : 'Sin punto exacto. Puedes guardar la colonia y ubicarlo después.'}
                          </p>
                          {(draft.point || (selected.mapsUrl && !draft.pointTouched)) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setDraft({ ...draft, point: null, pointTouched: true })
                              }
                            >
                              Quitar ubicación
                            </Button>
                          )}
                        </div>
                        {selected.mapsUrl && !selected.coordinates && !draft.pointTouched && (
                          <p className="text-xs text-text-secondary">
                            El enlace actual no contiene coordenadas reconocibles. Márcalo en el
                            mapa para mostrar a este cliente; si solo cambias su colonia,
                            conservaremos el enlace.
                          </p>
                        )}
                      </fieldset>
                      {error && (
                        <p role="alert" className="text-sm text-destructive">
                          {error}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={saving}
                          onClick={() => {
                            setPendingSelection(selectedId);
                            setDiscard(true);
                          }}
                        >
                          Cancelar
                        </Button>
                        <Button type="submit" disabled={saving || locating}>
                          {saving ? 'Guardando…' : 'Guardar ubicación'}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-3">
                      <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-text-tertiary">Dirección</dt>
                          <dd>{selected.address || 'Sin dirección registrada'}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-text-tertiary">Colonia / zona</dt>
                          <dd>
                            {zones.find((zone) => zone.id === selected.zoneId)?.name ??
                              'Sin asignar'}
                          </dd>
                        </div>
                      </dl>
                      <div className="flex flex-wrap gap-2">
                        {canEdit && (
                          <Button size="sm" onClick={startEditing}>
                            <MapPin className="size-3.5" />
                            {selected.coordinates ? 'Editar ubicación' : 'Registrar ubicación'}
                          </Button>
                        )}
                        {(selected.coordinates || savedMapHref) && (
                          <Button variant="outline" size="sm" asChild>
                            <a
                              href={
                                selected.coordinates
                                  ? pointToMapsUrl(selected.coordinates)
                                  : savedMapHref!
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              {selected.coordinates
                                ? 'Abrir en Google Maps'
                                : 'Abrir enlace guardado'}
                            </a>
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/clientes?ver=${selected.id}` as Route}>Ver cliente</Link>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-text-secondary">
                  Selecciona un cliente para registrar su punto en el mapa y asignarle una colonia.
                  Los colores agrupan a los clientes por colonia o zona.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
      <ConfirmActionModal
        open={discard}
        title="¿Descartar los cambios de ubicación?"
        description="Los cambios que aún no guardaste se perderán."
        confirmLabel="Descartar cambios"
        onOpenChange={setDiscard}
        onConfirm={() => {
          resetEditor();
          setSelectedId(pendingSelection);
          setDiscard(false);
        }}
      />
      <NajaModal
        open={newZone}
        onOpenChange={(open) => {
          if (!zoneSaving) setNewZone(open);
        }}
        title="Nueva colonia / zona"
        description="Se agregará al catálogo de zonas y podrás asignarla a tus clientes."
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
            <p role="alert" className="text-sm text-destructive">
              {zoneError}
            </p>
          )}
        </form>
      </NajaModal>
    </PageContainer>
  );
}
