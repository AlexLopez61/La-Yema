'use client';

/**
 * Selectores de los catálogos del SAT para los datos fiscales del cliente:
 * régimen (filtrado por persona física o moral según el RFC) y uso del CFDI.
 * Controlados; vacío = sin dato. Los usan el drawer de clientes (escala 1.25x
 * del alta) y los modales (`compact`: la escala normal, como sus demás campos).
 */

import * as React from 'react';

import { SELECT_CLASS } from '@/components/shared/FormPrimitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CFDI_USES, regimesFor, TAX_REGIMES } from '@/lib/invoices/sat';
import { cn } from '@/lib/utils';

const NONE = '__none__';

const triggerClass = (compact: boolean) =>
  cn(compact ? 'w-full' : SELECT_CLASS, 'bg-recessed [&>span]:truncate');

export function RegimeSelect({
  id,
  value,
  onChange,
  rfc,
  invalid,
  compact = false,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Con un RFC completo solo se ofrecen los regímenes de su persona. */
  rfc: string;
  invalid?: boolean;
  compact?: boolean;
}) {
  const options = regimesFor(rfc);
  // Un régimen guardado que no es de esa persona sigue en la lista: no se pierde en silencio.
  const kept =
    value && !options.some((r) => r.code === value)
      ? TAX_REGIMES.find((r) => r.code === value)
      : null;
  const list = kept ? [...options, kept] : options;
  return (
    <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? '' : v)}>
      <SelectTrigger
        id={id}
        className={triggerClass(compact)}
        aria-label="Régimen fiscal"
        aria-invalid={invalid}
      >
        <SelectValue placeholder="Elige el régimen" />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        <SelectItem value={NONE}>Sin régimen</SelectItem>
        {list.map((r) => (
          <SelectItem key={r.code} value={r.code}>
            <span className="tabular-nums">{r.code}</span> · {r.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function CfdiUseSelect({
  id,
  value,
  onChange,
  invalid,
  compact = false,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  compact?: boolean;
}) {
  const known = CFDI_USES.some((u) => u.code === value);
  return (
    <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? '' : v)}>
      <SelectTrigger
        id={id}
        className={triggerClass(compact)}
        aria-label="Uso del CFDI"
        aria-invalid={invalid}
      >
        <SelectValue placeholder="Elige el uso" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>Se decide al facturar</SelectItem>
        {CFDI_USES.map((u) => (
          <SelectItem key={u.code} value={u.code}>
            <span className="tabular-nums">{u.code}</span> · {u.label}
          </SelectItem>
        ))}
        {value && !known && <SelectItem value={value}>{value}</SelectItem>}
      </SelectContent>
    </Select>
  );
}
