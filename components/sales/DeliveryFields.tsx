'use client';

/**
 * Entrega de una venta, igual en la nota y en «Confirmar venta»: se la lleva
 * o a domicilio con camioneta, fecha y dirección de la libreta del cliente
 * (`AddressPicker`). Todo sale de la bodega al vender; la camioneta solo
 * reparte lo vendido. En una cotización es opcional; al confirmar la venta es
 * obligatoria.
 */

import * as React from 'react';

import {
  AddressPicker,
  type DeliveryAddressValue,
  type InitialDeliveryAddress,
} from '@/components/customers/AddressPicker';
import { PayModeOption } from '@/components/sales/SalePayment';
import { Field } from '@/components/shared/SettingsCard';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { WarehouseRow } from '@/lib/inventory/model';

export type DeliveryDraft = {
  kind: 'mostrador' | 'domicilio' | '';
  vehicleId: string;
  /** YYYY-MM-DD. */
  date: string;
  address: DeliveryAddressValue | null;
};

export type DeliveryErrors = Partial<
  Record<'deliveryKind' | 'vehicleId' | 'deliveryDate' | 'deliveryAddress', string>
>;

/**
 * Problemas de la entrega. `required` (al confirmar la venta) exige elegir
 * cómo se entrega y, a domicilio, camioneta, fecha y dirección.
 */
export function deliveryProblems(
  d: DeliveryDraft,
  today: string,
  required: boolean,
): DeliveryErrors {
  const next: DeliveryErrors = {};
  if (required && !d.kind) next.deliveryKind = 'Elige si se la lleva o se entrega a domicilio';
  if (d.kind !== 'domicilio') return next;
  if (required && !d.vehicleId) next.vehicleId = 'Elige la camioneta';
  if ((required && !d.date) || (d.date && d.date < today)) {
    next.deliveryDate = 'La entrega no puede ser antes de hoy';
  }
  const a = d.address;
  if (!a) {
    if (required) next.deliveryAddress = 'Elige la dirección de entrega';
  } else if (a.kind === 'new') {
    const written = Boolean(a.address.trim() || a.location.trim());
    if (required && !written) {
      next.deliveryAddress = 'Escribe la dirección o pega el link de Maps';
    } else if (written && a.saveLabel !== null && !a.saveLabel.trim()) {
      next.deliveryAddress =
        'Ponle nombre (Tienda, Bodega…) para guardarla, o desmarca «Guardar en el cliente»';
    }
  }
  return next;
}

/** Dirección de la entrega con los nombres de campo de una venta. */
export function saleDeliveryInput(d: DeliveryDraft) {
  if (d.kind !== 'domicilio') return { deliveryKind: 'mostrador' as const };
  return {
    deliveryKind: 'domicilio' as const,
    vehicleId: d.vehicleId,
    deliveryDate: d.date,
    ...(d.address?.kind === 'saved'
      ? { deliveryAddressId: d.address.address.id }
      : d.address
        ? {
            deliveryAddress: d.address.address,
            deliveryReferences: d.address.references,
            deliveryLocation: d.address.location,
            deliveryZoneId: d.address.zoneId || undefined,
            saveAddressLabel: d.address.saveLabel ?? undefined,
          }
        : {}),
  };
}

/** Dirección de la entrega con los nombres de campo de una cotización (la nota). */
export function quoteDeliveryInput(d: DeliveryDraft) {
  if (!d.kind) return {};
  if (d.kind === 'mostrador') return { deliveryKind: 'mostrador' as const };
  return {
    deliveryKind: 'domicilio' as const,
    vehicleId: d.vehicleId,
    deliveryDate: d.date,
    ...(d.address?.kind === 'saved'
      ? { deliveryAddressId: d.address.address.id }
      : d.address
        ? {
            address: d.address.address,
            deliveryReferences: d.address.references,
            location: d.address.location,
            deliveryZoneId: d.address.zoneId || undefined,
            saveAddressLabel: d.address.saveLabel ?? undefined,
          }
        : {}),
  };
}

export function DeliveryFields({
  draft,
  onChange,
  errors,
  required,
  vehicles,
  today,
  customerId,
  zones,
  canEditAddresses,
  initialAddress,
}: {
  draft: DeliveryDraft;
  /** Cambia la entrega y limpia el error de ese campo. */
  onChange: (patch: Partial<DeliveryDraft>, clear: keyof DeliveryErrors) => void;
  errors: DeliveryErrors;
  required: boolean;
  /** Camionetas activas. */
  vehicles: WarehouseRow[];
  today: string;
  customerId: string;
  zones: { id: string; name: string }[];
  canEditAddresses: boolean;
  /** Dirección que ya traía el documento, solo para su cliente. */
  initialAddress?: { customerId: string; address: InitialDeliveryAddress } | null;
}) {
  const dateId = React.useId();
  return (
    <>
      <Field label="¿Cómo se entrega?" required={required} error={errors.deliveryKind}>
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Cómo se entrega"
          aria-invalid={Boolean(errors.deliveryKind)}
        >
          <PayModeOption
            active={draft.kind === 'mostrador'}
            invalid={Boolean(errors.deliveryKind)}
            title="Se la lleva"
            description="Queda entregada al confirmar la venta."
            onSelect={() => onChange({ kind: 'mostrador' }, 'deliveryKind')}
          />
          {vehicles.length > 0 && (
            <PayModeOption
              active={draft.kind === 'domicilio'}
              invalid={Boolean(errors.deliveryKind)}
              title="A domicilio"
              description="Va en la hoja de carga de una camioneta."
              onSelect={() => onChange({ kind: 'domicilio' }, 'deliveryKind')}
            />
          )}
        </div>
        {vehicles.length === 0 && (
          <p className="text-text-secondary mt-1.5 text-xs">
            Para entregar a domicilio, da de alta una camioneta en Entregas › Vehículos.
          </p>
        )}
      </Field>
      {draft.kind === 'domicilio' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Camioneta" required={required} error={errors.vehicleId}>
              <Select
                value={draft.vehicleId}
                onValueChange={(v) => onChange({ vehicleId: v }, 'vehicleId')}
              >
                <SelectTrigger
                  className="w-full"
                  aria-label="Camioneta"
                  aria-invalid={Boolean(errors.vehicleId)}
                >
                  <SelectValue placeholder="Elige la camioneta" />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label="Fecha de entrega"
              htmlFor={dateId}
              required={required}
              error={errors.deliveryDate}
            >
              <DatePicker
                id={dateId}
                value={draft.date}
                min={today}
                onChange={(next) => onChange({ date: next }, 'deliveryDate')}
                aria-invalid={Boolean(errors.deliveryDate)}
              />
            </Field>
          </div>
          {customerId ? (
            <AddressPicker
              key={customerId}
              customerId={customerId}
              zones={zones}
              value={draft.address}
              error={errors.deliveryAddress}
              canEdit={canEditAddresses}
              initial={initialAddress?.customerId === customerId ? initialAddress.address : null}
              onChange={(v) => onChange({ address: v }, 'deliveryAddress')}
            />
          ) : (
            <p className="text-text-secondary text-sm">
              Elige primero al cliente para ver sus direcciones.
            </p>
          )}
        </>
      )}
    </>
  );
}
