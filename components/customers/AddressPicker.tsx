'use client';

/**
 * Dirección de una entrega a domicilio: elige entre las direcciones guardadas
 * del cliente (la principal llega elegida) o escribe otra, que se guarda en el
 * cliente si se le pone nombre. «Editar» corrige la guardada (`AddressModal`).
 * Si el cliente no tiene ninguna, abre directo en «otra dirección» con
 * «Principal» como nombre, para que quede guardada.
 */

import * as React from 'react';
import { MapPin, Pencil } from 'lucide-react';

import { AddressModal } from '@/components/customers/AddressModal';
import { Field } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ActionResult } from '@/lib/actionResult';
import { listCustomerAddressesAction } from '@/lib/customers/addressActions';
import { addressLine, type CustomerAddress } from '@/lib/customers/addresses';

export type DeliveryAddressValue =
  | { kind: 'saved'; address: CustomerAddress }
  | {
      kind: 'new';
      address: string;
      references: string;
      location: string;
      zoneId: string;
      /** null = solo para esta venta. */
      saveLabel: string | null;
    };

const NEW = 'nueva';
const NO_ZONE = 'sin-zona';

export function emptyNewAddress(saveLabel: string | null): DeliveryAddressValue {
  return { kind: 'new', address: '', references: '', location: '', zoneId: '', saveLabel };
}

/** La dirección que ya traía el documento (una cotización guardada). */
export type InitialDeliveryAddress = {
  addressId: string | null;
  address: string | null;
  references: string | null;
  location: string | null;
  zoneId: string | null;
};

export function AddressPicker({
  customerId,
  zones,
  value,
  error,
  canEdit,
  initial = null,
  onChange,
  loadAddresses = listCustomerAddressesAction,
}: {
  customerId: string;
  zones: { id: string; name: string }[];
  value: DeliveryAddressValue | null;
  error?: string;
  /** Puede corregir una dirección guardada (`clientes.editar` o `ventas.crear`). */
  canEdit: boolean;
  /**
   * Se elige al cargar la primera vez: la guardada si sigue activa o, si no,
   * lo escrito. Sin ella, la principal del cliente.
   */
  initial?: InitialDeliveryAddress | null;
  onChange: (value: DeliveryAddressValue) => void;
  /** De dónde salen las direcciones (el portal ya las trae); por omisión, de la tabla. */
  loadAddresses?: (customerId: string) => Promise<ActionResult<CustomerAddress[]>>;
}) {
  const [addresses, setAddresses] = React.useState<CustomerAddress[] | null>(null);
  const [editing, setEditing] = React.useState<CustomerAddress | null>(null);
  const checkboxId = React.useId();
  const [version, setVersion] = React.useState(0);
  const onChangeRef = React.useRef(onChange);
  // Dirección que se elige al recargar (la que se acaba de editar).
  const preferRef = React.useRef<string | undefined>(undefined);
  const initialRef = React.useRef(initial);
  const loadRef = React.useRef(loadAddresses);
  React.useEffect(() => {
    onChangeRef.current = onChange;
    loadRef.current = loadAddresses;
  });

  React.useEffect(() => {
    let cancelled = false;
    void loadRef.current(customerId).then((res) => {
      if (cancelled) return;
      const list = res.ok ? res.data : [];
      setAddresses(list);
      const start = initialRef.current;
      initialRef.current = null;
      if (start) {
        const saved = start.addressId ? list.find((a) => a.id === start.addressId) : undefined;
        if (saved) {
          onChangeRef.current({ kind: 'saved', address: saved });
          return;
        }
        if (start.address || start.location) {
          onChangeRef.current({
            kind: 'new',
            address: start.address ?? '',
            references: start.references ?? '',
            location: start.location ?? '',
            zoneId: start.zoneId ?? '',
            saveLabel: null,
          });
          return;
        }
      }
      const pick =
        list.find((a) => a.id === preferRef.current) ?? list.find((a) => a.isDefault) ?? list[0];
      onChangeRef.current(pick ? { kind: 'saved', address: pick } : emptyNewAddress('Principal'));
    });
    return () => {
      cancelled = true;
    };
  }, [customerId, version]);

  if (addresses === null) {
    return <p className="text-text-tertiary text-sm">Cargando direcciones del cliente…</p>;
  }

  const selected = value?.kind === 'saved' ? value.address : null;

  return (
    <div className="space-y-4">
      {addresses.length > 0 && (
        <Field label="Dirección" required error={value?.kind === 'saved' ? error : undefined}>
          <Select
            value={selected?.id ?? NEW}
            onValueChange={(v) => {
              const found = addresses.find((a) => a.id === v);
              onChange(found ? { kind: 'saved', address: found } : emptyNewAddress(''));
            }}
          >
            <SelectTrigger
              className="h-auto min-h-9 w-full py-1.5"
              aria-label="Dirección de entrega"
            >
              <SelectValue placeholder="Elige la dirección" />
            </SelectTrigger>
            <SelectContent>
              {addresses.map((a) => (
                <SelectItem key={a.id} value={a.id} textValue={a.label}>
                  <span className="min-w-0">
                    <span className="block truncate">
                      {a.label}
                      {a.isDefault && (
                        <span className="text-muted-foreground text-xs"> · principal</span>
                      )}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {addressLine(a)}
                    </span>
                  </span>
                </SelectItem>
              ))}
              <SelectItem value={NEW}>+ Usar otra dirección</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      )}

      {selected && (
        <div className="text-text-secondary flex items-start justify-between gap-3 rounded-md border px-3 py-2.5 text-sm">
          <span className="min-w-0 space-y-0.5">
            <span className="text-text-primary block">
              {selected.address ?? 'Sin calle: solo ubicación en Maps'}
            </span>
            {selected.references && <span className="block text-xs">{selected.references}</span>}
            <span className="flex flex-wrap items-center gap-x-3 text-xs">
              <span>{selected.zone ? `Zona ${selected.zone.name}` : 'Sin zona'}</span>
              {selected.location && (
                <a
                  href={selected.location}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <MapPin className="size-3.5" strokeWidth={1.5} />
                  Abrir en Maps
                </a>
              )}
            </span>
          </span>
          {canEdit && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0"
              onClick={() => setEditing(selected)}
            >
              <Pencil className="size-3.5" strokeWidth={1.5} />
              Editar
            </Button>
          )}
        </div>
      )}

      {value?.kind === 'new' && (
        <div className="space-y-4">
          {addresses.length === 0 && (
            <p className="text-text-secondary text-sm">
              Este cliente todavía no tiene direcciones. La que escribas se guarda como su
              principal.
            </p>
          )}
          <Field
            label={addresses.length > 0 ? 'Otra dirección' : 'Dirección'}
            required
            error={error}
          >
            <Input
              value={value.address}
              onChange={(e) => onChange({ ...value, address: e.target.value })}
              placeholder="Calle, número, colonia"
              aria-label="Dirección de entrega"
              aria-invalid={Boolean(error)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Referencias">
              <Input
                value={value.references}
                onChange={(e) => onChange({ ...value, references: e.target.value })}
                placeholder="Ej. Portón negro, junto a la farmacia"
                aria-label="Referencias"
              />
            </Field>
            <Field label="Zona">
              <Select
                value={value.zoneId || NO_ZONE}
                onValueChange={(v) => onChange({ ...value, zoneId: v === NO_ZONE ? '' : v })}
              >
                <SelectTrigger className="w-full" aria-label="Zona de la entrega">
                  <SelectValue placeholder="Sin zona" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_ZONE}>Sin zona</SelectItem>
                  {zones.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Ubicación (link de Google Maps)">
            <Input
              value={value.location}
              onChange={(e) => onChange({ ...value, location: e.target.value })}
              type="url"
              inputMode="url"
              placeholder="https://maps.app.goo.gl/…"
              aria-label="Link de Google Maps"
            />
          </Field>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id={checkboxId}
                checked={value.saveLabel !== null}
                onCheckedChange={(c) =>
                  onChange({
                    ...value,
                    saveLabel: c === true ? (addresses.length ? '' : 'Principal') : null,
                  })
                }
              />
              <Label htmlFor={checkboxId} className="text-text-secondary text-sm font-normal">
                Guardar en el cliente
              </Label>
            </div>
            {value.saveLabel !== null && (
              <Input
                value={value.saveLabel}
                onChange={(e) => onChange({ ...value, saveLabel: e.target.value })}
                placeholder="Nombre: Tienda, Bodega, Sucursal Norte…"
                aria-label="Nombre de la dirección"
                className="sm:max-w-xs"
              />
            )}
          </div>
        </div>
      )}

      <AddressModal
        open={editing !== null}
        customerId={customerId}
        address={editing}
        zones={zones}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
        onSaved={(saved) => {
          preferRef.current = saved.id;
          setVersion((v) => v + 1);
        }}
      />
    </div>
  );
}
