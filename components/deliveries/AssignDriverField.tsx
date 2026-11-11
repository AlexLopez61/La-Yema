'use client';

/**
 * Quién entrega un pedido a domicilio. Lo usan el buzón de Entregas (asignar
 * o cambiar repartidor) y el paso de pedido (Alex 10/11/2026: «si ya sé quién
 * lo reparte, quiero asignarlo al crear la orden»). Cada camioneta sale con su
 * conductor de ESE día, las paradas que ya lleva y, si su ruta de ese día ya
 * terminó, deshabilitada. Solo para quien tiene `entregas.despachar`.
 */

import * as React from 'react';

import { VehicleAvatar } from '@/components/deliveries/parts';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/SettingsCard';
import { Skeleton } from '@/components/ui/skeleton';
import {
  driverChoiceDetail,
  driverChoicesOn,
  type AssignChoices,
  type DriverChoice,
} from '@/lib/deliveries/model';
import { cn } from '@/lib/utils';

/** Una opción de la lista: radio + foto + quién + detalle. */
export function ChoiceCard({
  active,
  disabled = false,
  onSelect,
  lead,
  title,
  description,
}: {
  active: boolean;
  disabled?: boolean;
  onSelect: () => void;
  lead?: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'focus-visible:border-ring/50 focus-visible:shadow-focus flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-150 outline-none',
        active ? CHIP_ACTIVE : CHIP_IDLE,
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-full border',
          active ? 'border-foreground' : 'border-border-strong',
        )}
      >
        {active && <span className="bg-foreground size-2 rounded-full" />}
      </span>
      {lead}
      <span className="min-w-0">
        <span className="text-foreground block truncate text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground block truncate text-xs">{description}</span>
      </span>
    </button>
  );
}

/** Una camioneta como opción, con su conductor de ese día. */
export function DriverChoiceCard({
  choice,
  active,
  onSelect,
}: {
  choice: DriverChoice;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <ChoiceCard
      active={active}
      disabled={choice.finished}
      onSelect={onSelect}
      lead={<VehicleAvatar vehicle={choice.vehicle} size="sm" />}
      title={choice.driver ?? choice.vehicle.name}
      description={driverChoiceDetail(choice)}
    />
  );
}

/**
 * Las camionetas para elegir repartidor, pedidas una sola vez cuando hacen
 * falta (no con la página): el paso de pedido las pide al elegir «A domicilio».
 * Van por una ruta GET (`/api/deliveries/assign-choices`) para no formarse
 * detrás de las Server Actions del paso (las direcciones, «Generar pedido»).
 */
export function useAssignChoices(enabled: boolean): {
  choices: AssignChoices | null;
  failed: boolean;
} {
  const [result, setResult] = React.useState<{ choices: AssignChoices | null; failed: boolean }>({
    choices: null,
    failed: false,
  });
  const requested = React.useRef(false);
  React.useEffect(() => {
    if (!enabled || requested.current) return;
    requested.current = true;
    fetch('/api/deliveries/assign-choices', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<AssignChoices>) : null))
      .then(
        (choices) =>
          setResult(choices ? { choices, failed: false } : { choices: null, failed: true }),
        () => setResult({ choices: null, failed: true }),
      );
  }, [enabled]);
  return result;
}

/** Segunda línea del aviso de «Pedido generado»: a quién quedó asignado. */
export function assignedToast(
  assigned: { vehicle: string | null; driver: string | null } | undefined,
): { description: string } | undefined {
  const who = assigned?.driver ?? assigned?.vehicle;
  if (!assigned || !who) return undefined;
  const vehicle = assigned.driver && assigned.vehicle ? ` · ${assigned.vehicle}` : '';
  return { description: `Lo entrega ${who}${vehicle}` };
}

/** La camioneta elegida ya no recibe paradas ese día: su ruta terminó. */
export function assignProblem(
  choices: AssignChoices | null,
  day: string,
  vehicleId: string,
): string | undefined {
  if (!choices || !vehicleId || !day) return undefined;
  const chosen = driverChoicesOn(choices, day).find((c) => c.vehicle.id === vehicleId);
  if (!chosen?.finished) return undefined;
  return `La ruta de ${chosen.driver ?? chosen.vehicle.name} ya terminó ese día: elige a otro o déjalo para después.`;
}

/** «¿Quién lo entrega?» del paso de pedido; vacío = lo asigna la oficina después. */
export function AssignDriverField({
  choices,
  failed,
  day,
  value,
  onChange,
  error,
}: {
  /** null = todavía cargando (o no se pudo). */
  choices: AssignChoices | null;
  failed: boolean;
  /** YYYY-MM-DD de la entrega; vacío = todavía no se elige. */
  day: string;
  /** Id de la camioneta; vacío = después. */
  value: string;
  onChange: (vehicleId: string) => void;
  error?: string;
}) {
  const options = choices ? driverChoicesOn(choices, day || null) : [];
  return (
    <Field label="¿Quién lo entrega?" error={error}>
      {!choices ? (
        failed ? (
          <p className="text-soft-foreground text-sm">
            No se pudieron cargar las camionetas: el pedido queda en Entregas › Por asignar.
          </p>
        ) : (
          <div className="grid gap-2" aria-busy>
            <Skeleton className="h-[52px] rounded-lg" />
            <Skeleton className="h-[52px] rounded-lg" />
          </div>
        )
      ) : (
        <div
          className="grid gap-2"
          role="radiogroup"
          aria-label="Quién lo entrega"
          aria-invalid={Boolean(error)}
        >
          <ChoiceCard
            active={!value}
            onSelect={() => onChange('')}
            title="Lo asigno después"
            description="Queda en Entregas › Por asignar"
          />
          {options.map((o) => (
            <DriverChoiceCard
              key={o.vehicle.id}
              choice={o}
              active={value === o.vehicle.id}
              onSelect={() => onChange(o.vehicle.id)}
            />
          ))}
        </div>
      )}
    </Field>
  );
}
