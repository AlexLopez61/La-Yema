'use client';

/**
 * Entrega de una venta, igual en la captura y en el paso de pedido: se la
 * lleva o a domicilio con el DÍA de la entrega y la dirección de la libreta
 * del cliente (`AddressPicker`). Quién la entrega se asigna en Entregas › Por
 * asignar (Alex 04/11/2026) o, al generar el pedido y con
 * `entregas.despachar`, aquí mismo si ya se sabe (`assign`, Alex 10/11/2026).
 * Todo sale de la bodega al vender; la camioneta solo reparte lo vendido. En
 * una cotización es opcional; al volverla pedido es obligatoria.
 */

import * as React from 'react';

import {
  AddressPicker,
  type DeliveryAddressValue,
  type InitialDeliveryAddress,
} from '@/components/customers/AddressPicker';
import { AssignDriverField } from '@/components/deliveries/AssignDriverField';
import type { AssignChoices } from '@/lib/deliveries/model';
import { PayModeOption } from '@/components/sales/SalePayment';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/SettingsCard';
import { DatePicker } from '@/components/ui/date-picker';
import { formatWeekdayDate } from '@/lib/i18n/formatters';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import { cn } from '@/lib/utils';

export type DeliveryDraft = {
  kind: 'mostrador' | 'domicilio' | '';
  /** YYYY-MM-DD; vacío = todavía no se elige. */
  date: string;
  address: DeliveryAddressValue | null;
};

export type DeliveryErrors = Partial<
  Record<'deliveryKind' | 'deliveryDate' | 'deliveryAddress', string>
>;

/**
 * Problemas de la entrega. `required` (al volverla pedido) exige elegir cómo
 * se entrega y, a domicilio, el día y la dirección.
 */
export function deliveryProblems(
  d: DeliveryDraft,
  today: string,
  required: boolean,
): DeliveryErrors {
  const next: DeliveryErrors = {};
  if (required && !d.kind) next.deliveryKind = 'Elige si se la lleva o se entrega a domicilio';
  if (d.kind !== 'domicilio') return next;
  if (required && !d.date) next.deliveryDate = 'Elige qué día se entrega';
  else if (d.date && d.date < today) next.deliveryDate = 'La entrega no puede ser antes de hoy';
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

/** Dirección de la entrega con los nombres de campo de una venta (sin camioneta: por asignar). */
export function saleDeliveryInput(d: DeliveryDraft) {
  if (d.kind !== 'domicilio') return { deliveryKind: 'mostrador' as const };
  return {
    deliveryKind: 'domicilio' as const,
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

function plusDays(iso: string, days: number): string {
  return toIsoDate(addDays(parseIsoDate(iso), days));
}

/** Quién lo entrega, al generar el pedido (solo con `entregas.despachar`). */
export type DeliveryAssign = {
  /** null = cargando o no se pudo (`failed`). */
  choices: AssignChoices | null;
  failed: boolean;
  /** Id de la camioneta; vacío = lo asigna la oficina después. */
  value: string;
  onChange: (vehicleId: string) => void;
  error?: string;
};

export function DeliveryFields({
  draft,
  onChange,
  errors,
  required,
  canDeliver,
  today,
  customerId,
  zones,
  canEditAddresses,
  initialAddress,
  assign,
}: {
  draft: DeliveryDraft;
  /** Cambia la entrega y limpia el error de ese campo. */
  onChange: (patch: Partial<DeliveryDraft>, clear: keyof DeliveryErrors) => void;
  errors: DeliveryErrors;
  required: boolean;
  /** Hay camionetas activas: se puede entregar a domicilio. */
  canDeliver: boolean;
  today: string;
  customerId: string;
  zones: { id: string; name: string }[];
  canEditAddresses: boolean;
  /** Dirección que ya traía el documento, solo para su cliente. */
  initialAddress?: { customerId: string; address: InitialDeliveryAddress } | null;
  /** Elegir ya quién lo entrega (paso de pedido, `entregas.despachar`). */
  assign?: DeliveryAssign;
}) {
  const dateId = React.useId();
  const tomorrow = plusDays(today, 1);
  // «Otro día» abre el calendario; una fecha que no es hoy ni mañana llega así.
  const [otherDay, setOtherDay] = React.useState(
    () => Boolean(draft.date) && draft.date !== today && draft.date !== tomorrow,
  );
  const choice = otherDay
    ? 'otro'
    : draft.date === today
      ? 'hoy'
      : draft.date === tomorrow
        ? 'manana'
        : '';
  const dayOptions = [
    { value: 'hoy', label: 'Hoy', onSelect: () => pickDay(today) },
    { value: 'manana', label: 'Mañana', onSelect: () => pickDay(tomorrow) },
    {
      value: 'otro',
      label: 'Otro día',
      onSelect: () => {
        setOtherDay(true);
        if (draft.date === today || draft.date === tomorrow) {
          onChange({ date: plusDays(today, 2) }, 'deliveryDate');
        }
      },
    },
  ];

  function pickDay(date: string) {
    setOtherDay(false);
    onChange({ date }, 'deliveryDate');
  }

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
          {canDeliver && (
            <PayModeOption
              active={draft.kind === 'domicilio'}
              invalid={Boolean(errors.deliveryKind)}
              title="A domicilio"
              description={
                assign
                  ? 'El día que elijas; el repartidor, aquí o después en Entregas.'
                  : 'El día que elijas; el repartidor lo asigna la oficina en Entregas.'
              }
              onSelect={() => onChange({ kind: 'domicilio' }, 'deliveryKind')}
            />
          )}
        </div>
        {!canDeliver && (
          <p className="text-soft-foreground mt-1.5 text-xs">
            Para entregar a domicilio, da de alta una camioneta en Entregas › Vehículos.
          </p>
        )}
      </Field>
      {draft.kind === 'domicilio' && (
        <>
          <Field
            label="¿Qué día se entrega?"
            htmlFor={otherDay ? dateId : undefined}
            required={required}
            error={errors.deliveryDate}
            hint={
              draft.date && !errors.deliveryDate
                ? formatWeekdayDate(draft.date).replace(/^./, (c) => c.toUpperCase())
                : undefined
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex flex-wrap gap-2"
                role="radiogroup"
                aria-label="Qué día se entrega"
                aria-invalid={Boolean(errors.deliveryDate)}
              >
                {dayOptions.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={choice === o.value}
                    onClick={o.onSelect}
                    className={cn(
                      'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none',
                      choice === o.value ? CHIP_ACTIVE : CHIP_IDLE,
                      errors.deliveryDate && choice !== o.value && 'border-destructive/50',
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {otherDay && (
                <DatePicker
                  id={dateId}
                  value={draft.date}
                  min={today}
                  onChange={(next) => onChange({ date: next }, 'deliveryDate')}
                  aria-invalid={Boolean(errors.deliveryDate)}
                  className="w-44"
                />
              )}
            </div>
          </Field>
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
            <p className="text-soft-foreground text-sm">
              Elige primero al cliente para ver sus direcciones.
            </p>
          )}
          {assign && (
            <AssignDriverField
              choices={assign.choices}
              failed={assign.failed}
              day={draft.date}
              value={assign.value}
              onChange={assign.onChange}
              error={assign.error}
            />
          )}
        </>
      )}
    </>
  );
}
