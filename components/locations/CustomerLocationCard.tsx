'use client';

/**
 * La tarjeta que vive SOBRE el mapa: ficha del cliente elegido y, al ubicarlo,
 * su editor. Está encima del mapa a propósito —no debajo— para no perder de
 * vista el punto que se está moviendo (M5, mesa de trabajo).
 */

import { ExternalLink, MapPin, Navigation, Pencil, Plus, ReceiptText, User, X } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import * as React from 'react';

import { PointPicker, type PointSuggestion } from '@/components/locations/PointPicker';
import { StatusPill } from '@/components/shared/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import {
  directionsUrl,
  pointToMapsUrl,
  sourceLabel,
  type Coordinates,
  type CustomerMetrics,
  type LocationAddress,
  type LocationCustomer,
  type LocationSource,
  type LocationZone,
} from '@/lib/locations/model';
import { cn } from '@/lib/utils';

export type LocationDraft = {
  addressId?: string;
  label: string;
  address: string;
  references: string;
  zoneId: string | null;
  isDefault: boolean;
  point: Coordinates | null;
  source: LocationSource;
};

export function CustomerLocationCard({
  customer,
  zones,
  metrics,
  suggestion,
  selectedAddressId,
  draft,
  saving,
  error,
  canEdit,
  canSell,
  canSeeMoney,
  fieldErrors,
  onSelectAddress,
  onStartEditing,
  onDraftChange,
  onNewZone,
  onCancel,
  onSubmit,
  onClose,
}: {
  customer: LocationCustomer;
  zones: LocationZone[];
  metrics: CustomerMetrics | null;
  suggestion: PointSuggestion | null;
  selectedAddressId: string | null;
  draft: LocationDraft | null;
  saving: boolean;
  error: string;
  canEdit: boolean;
  canSell: boolean;
  canSeeMoney: boolean;
  fieldErrors: Record<string, string>;
  onSelectAddress: (addressId: string) => void;
  onStartEditing: (addressId: string | null) => void;
  onDraftChange: (draft: LocationDraft) => void;
  onNewZone: () => void;
  onCancel: () => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const zoneName = (id: string | null) => zones.find((zone) => zone.id === id)?.name ?? null;
  const selected =
    customer.addresses.find((address) => address.id === selectedAddressId) ??
    customer.addresses[0] ??
    null;

  return (
    <div className="bg-card animate-in fade-in-0 slide-in-from-bottom-1 max-h-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-4 shadow-lg duration-300">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{customer.name}</h2>
          <p className="text-muted-foreground truncate text-xs">
            {customer.folio}
            {customer.contactName && ` · ${customer.contactName}`}
            {customer.phone && ` · ${customer.phone}`}
            {!customer.isActive && ' · Inactivo'}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Cerrar"
          disabled={saving}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>

      {canSeeMoney && metrics && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="text-muted-foreground">
            Este mes{' '}
            <span className="text-foreground font-semibold tabular-nums">
              {formatCurrency(metrics.amount)}
            </span>
          </span>
          {metrics.lastDate && (
            <span className="text-muted-foreground">
              Última venta <span className="text-foreground">{formatDate(metrics.lastDate)}</span>
            </span>
          )}
          {metrics.overdue > 0 && (
            <span className="text-destructive font-semibold tabular-nums">
              Vencido {formatCurrency(metrics.overdue)}
            </span>
          )}
        </div>
      )}

      {draft ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
          className="space-y-3"
        >
          <fieldset disabled={saving} className="space-y-3">
            <PointPicker
              point={draft.point}
              source={draft.source}
              suggestion={suggestion}
              onPoint={(point, source) => onDraftChange({ ...draft, point, source })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="location-label" className="text-muted-foreground text-xs">
                  Nombre de la dirección
                </Label>
                <Input
                  id="location-label"
                  value={draft.label}
                  maxLength={60}
                  aria-invalid={Boolean(fieldErrors.label)}
                  onChange={(event) => onDraftChange({ ...draft, label: event.target.value })}
                  placeholder="Tienda, Bodega, Casa"
                />
                {fieldErrors.label && (
                  <p role="alert" className="text-destructive text-xs">
                    {fieldErrors.label}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="location-zone" className="text-muted-foreground text-xs">
                  Colonia / zona
                </Label>
                <div className="flex gap-2">
                  <Select
                    value={draft.zoneId ?? 'none'}
                    onValueChange={(value) =>
                      onDraftChange({ ...draft, zoneId: value === 'none' ? null : value })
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
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Nueva colonia o zona"
                    onClick={onNewZone}
                  >
                    <Plus className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="location-address" className="text-muted-foreground text-xs">
                Dirección
              </Label>
              <Input
                id="location-address"
                value={draft.address}
                maxLength={200}
                aria-invalid={Boolean(fieldErrors.address)}
                onChange={(event) => onDraftChange({ ...draft, address: event.target.value })}
                placeholder="Calle, número y colonia"
              />
              {fieldErrors.address && (
                <p role="alert" className="text-destructive text-xs">
                  {fieldErrors.address}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="location-references" className="text-muted-foreground text-xs">
                Referencias
              </Label>
              <Input
                id="location-references"
                value={draft.references}
                maxLength={200}
                onChange={(event) => onDraftChange({ ...draft, references: event.target.value })}
                placeholder="Portón negro, junto a la farmacia"
              />
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar ubicación'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <ul className="space-y-1">
            {customer.addresses.map((address) => (
              <li key={address.id}>
                <AddressRow
                  address={address}
                  zoneName={zoneName(address.zoneId)}
                  active={address.id === selected?.id}
                  canEdit={canEdit}
                  onSelect={() => onSelectAddress(address.id)}
                  onEdit={() => onStartEditing(address.id)}
                />
              </li>
            ))}
            {!customer.addresses.length && (
              <li className="text-muted-foreground text-sm">
                Este cliente no tiene ninguna dirección registrada.
              </li>
            )}
          </ul>
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <Button size="sm" onClick={() => onStartEditing(selected?.id ?? null)}>
                <MapPin aria-hidden className="size-3.5" />
                {selected?.point ? 'Editar ubicación' : 'Ubicar en el mapa'}
              </Button>
            )}
            {canEdit && customer.addresses.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => onStartEditing(null)}>
                <Plus aria-hidden className="size-3.5" />
                Otra dirección
              </Button>
            )}
            {selected?.point && (
              <Button size="sm" variant="outline" asChild>
                <a href={directionsUrl(selected.point)} target="_blank" rel="noreferrer">
                  <Navigation aria-hidden className="size-3.5" />
                  Navegar
                </a>
              </Button>
            )}
            {canSell && (
              <Button size="sm" variant="ghost" asChild>
                <Link href={`/ventas/nueva?cliente=${customer.id}` as Route}>
                  <ReceiptText aria-hidden className="size-3.5" />
                  Nuevo pedido
                </Link>
              </Button>
            )}
            <Button size="sm" variant="ghost" asChild>
              <Link href={`/clientes?ver=${customer.id}` as Route}>
                <User aria-hidden className="size-3.5" />
                Ver cliente
              </Link>
            </Button>
            {canSeeMoney && (
              <Button size="sm" variant="ghost" asChild>
                <Link href={`/pedidos?cliente=${customer.id}` as Route}>Ver pedidos</Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AddressRow({
  address,
  zoneName,
  active,
  canEdit,
  onSelect,
  onEdit,
}: {
  address: LocationAddress;
  zoneName: string | null;
  active: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-xl p-2 transition-colors',
        active ? 'bg-muted' : 'hover:bg-muted/60',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className="focus-visible:shadow-focus min-w-0 flex-1 cursor-pointer rounded-lg text-left outline-none"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{address.label}</span>
          {address.isDefault && address.label.toLowerCase() !== 'principal' && (
            <span className="text-muted-foreground text-xs">principal</span>
          )}
          {address.point ? (
            <StatusPill tone={address.source === 'entrega' ? 'info' : 'success'}>
              {address.source === 'entrega' ? 'Verificada' : 'Ubicada'}
            </StatusPill>
          ) : (
            <StatusPill tone="warning">Por ubicar</StatusPill>
          )}
        </span>
        <span className="text-muted-foreground mt-0.5 block truncate text-xs">
          {[address.address, zoneName].filter(Boolean).join(' · ') || 'Sin dirección escrita'}
        </span>
        {address.point && (
          <span className="text-muted-foreground mt-0.5 block text-xs">
            {sourceLabel(address.source)}
            {address.locatedAt && ` · ${formatDate(address.locatedAt)}`}
          </span>
        )}
      </button>
      <div className="flex shrink-0 items-center gap-0.5">
        {address.point && (
          <Button variant="ghost" size="icon-sm" aria-label="Abrir en Google Maps" asChild>
            <a href={pointToMapsUrl(address.point)} target="_blank" rel="noreferrer">
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
        )}
        {canEdit && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Editar la ubicación de ${address.label}`}
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}
