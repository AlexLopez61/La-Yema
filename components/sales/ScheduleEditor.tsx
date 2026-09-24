'use client';

/**
 * Editor del plan de pagos: una fila por fecha. Los montos se capturan en
 * todas menos la última, que siempre es «el resto», así el plan cuadra con lo
 * que se reparte sin hacer cuentas. Atajos para repartir en una fecha, dos
 * quincenas o cuatro semanas. Lo usan la nota de venta y «Reprogramar».
 */

import { Plus, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { roundMoney } from '@/lib/finance/money';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { ScheduleDraftRow } from '@/lib/sales/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import { cn } from '@/lib/utils';

const MAX_ROWS = 36;

export function plusDays(iso: string, days: number): string {
  return toIsoDate(addDays(parseIsoDate(iso), days));
}

/** Reparte `amount` en `dates` con centavos exactos (el último absorbe el redondeo). */
export function splitSchedule(amount: number, dates: string[]): ScheduleDraftRow[] {
  const each = Math.floor((amount / dates.length) * 100) / 100;
  return dates.map((dueDate, i) => ({
    dueDate,
    amount:
      i === dates.length - 1
        ? String(roundMoney(amount - each * (dates.length - 1)))
        : String(each),
  }));
}

/** Monto real de cada fila: la última es lo que falta para llegar a `amount`. */
export function resolveSchedule(
  rows: ScheduleDraftRow[],
  amount: number,
): { dueDate: string; amount: number }[] {
  const fixed = rows
    .slice(0, -1)
    .map((r) => ({ dueDate: r.dueDate, amount: Number(r.amount) || 0 }));
  const used = roundMoney(fixed.reduce((sum, r) => sum + r.amount, 0));
  const last = rows[rows.length - 1];
  return last ? [...fixed, { dueDate: last.dueDate, amount: roundMoney(amount - used) }] : fixed;
}

/** Primer problema del plan, o null si está listo para enviarse. */
export function scheduleProblem(
  rows: ScheduleDraftRow[],
  amount: number,
  minDate: string,
): string | null {
  if (rows.length === 0) return 'Agrega al menos una fecha';
  const resolved = resolveSchedule(rows, amount);
  if (resolved.some((r) => !r.dueDate)) return 'Elige la fecha de cada pago';
  if (resolved.some((r) => r.dueDate < minDate)) {
    return `Las fechas no pueden ser antes del ${formatDate(minDate)}`;
  }
  if (resolved.slice(0, -1).some((r) => r.amount <= 0)) return 'Cada pago necesita un monto';
  if ((resolved[resolved.length - 1]?.amount ?? 0) <= 0) {
    return 'Los primeros pagos ya cubren todo: quita una fecha o baja un monto';
  }
  return null;
}

export function ScheduleEditor({
  rows,
  amount,
  startDate,
  creditDays,
  error,
  onChange,
}: {
  rows: ScheduleDraftRow[];
  /** Lo que se reparte en las fechas. */
  amount: number;
  /** Fecha de la venta: base de los atajos y fecha mínima. */
  startDate: string;
  /** Días de crédito del cliente: el primer atajo y el aviso de plazo. */
  creditDays: number;
  error?: string;
  onChange: (rows: ScheduleDraftRow[]) => void;
}) {
  const resolved = resolveSchedule(rows, amount);
  const lastDate = resolved.reduce((max, r) => (r.dueDate > max ? r.dueDate : max), '');
  const limitDate = plusDays(startDate, creditDays);
  const beyondTerms = lastDate !== '' && lastDate > limitDate;

  const presets: { label: string; days: number[] }[] = [
    {
      label: creditDays > 0 ? `Una fecha · ${creditDays} días` : 'Una fecha',
      days: [creditDays > 0 ? creditDays : 7],
    },
    { label: '2 quincenas', days: [15, 30] },
    { label: '4 semanas', days: [7, 14, 21, 28] },
  ];

  function update(index: number, patch: Partial<ScheduleDraftRow>) {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function add() {
    const last = rows[rows.length - 1];
    const base = last?.dueDate || startDate;
    // La que era la última pasa a tener monto propio: la mitad de lo que le tocaba.
    const lastAmount = resolved[resolved.length - 1]?.amount ?? amount;
    const half = Math.floor((lastAmount / 2) * 100) / 100;
    const next = rows.map((r, i) =>
      i === rows.length - 1 ? { ...r, amount: half > 0 ? String(half) : '' } : r,
    );
    onChange([...next, { dueDate: plusDays(base, 7), amount: '' }]);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" aria-label="Atajos para repartir">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() =>
              onChange(
                splitSchedule(
                  amount,
                  p.days.map((d) => plusDays(startDate, d)),
                ),
              )
            }
            className={cn(
              'focus-visible:border-ring/50 focus-visible:shadow-focus h-8 cursor-pointer rounded-md border px-2.5 text-xs transition-colors duration-150 outline-none',
              CHIP_IDLE,
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <ol className="divide-y rounded-lg border">
        {rows.map((row, index) => {
          const isLast = index === rows.length - 1;
          const value = resolved[index]?.amount ?? 0;
          return (
            <li
              key={index}
              className="grid grid-cols-[20px_minmax(0,1fr)_32px] items-center gap-2 px-3 py-2 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_32px]"
            >
              <span className="text-text-tertiary text-xs tabular-nums">{index + 1}.</span>
              <DatePicker
                value={row.dueDate}
                min={startDate}
                onChange={(next) => update(index, { dueDate: next })}
                aria-label={`Fecha del pago ${index + 1}`}
                aria-invalid={Boolean(error) && (!row.dueDate || row.dueDate < startDate)}
              />
              {isLast ? (
                <p
                  className={cn(
                    'col-start-2 row-start-2 flex h-9 items-center justify-end text-sm font-medium tabular-nums sm:col-start-3 sm:row-start-1',
                    value <= 0 ? 'text-destructive' : 'text-foreground',
                  )}
                  aria-label={`Monto del pago ${index + 1}`}
                >
                  {rows.length > 1 && (
                    <span className="text-text-tertiary mr-2 text-xs font-normal">resto</span>
                  )}
                  {formatCurrency(value)}
                </p>
              ) : (
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  placeholder="0.00"
                  value={row.amount}
                  onChange={(e) => update(index, { amount: e.target.value })}
                  aria-label={`Monto del pago ${index + 1}`}
                  aria-invalid={Boolean(error) && !(Number(row.amount) > 0)}
                  className="col-start-2 row-start-2 text-right tabular-nums sm:col-start-3 sm:row-start-1"
                />
              )}
              {rows.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Quitar el pago ${index + 1}`}
                  onClick={() => onChange(rows.filter((_, i) => i !== index))}
                  className="text-muted-foreground hover:text-foreground col-start-3 row-start-1 sm:col-start-4"
                >
                  <Trash2 className="size-4" strokeWidth={1.5} />
                </Button>
              ) : (
                <span className="col-start-3 row-start-1 sm:col-start-4" />
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {rows.length < MAX_ROWS ? (
          <Button type="button" variant="outline" size="sm" onClick={add}>
            <Plus className="size-3.5" strokeWidth={1.5} />
            Agregar fecha
          </Button>
        ) : (
          <span />
        )}
        <span className="text-text-secondary text-xs tabular-nums">
          {rows.length} {rows.length === 1 ? 'pago' : 'pagos'} · {formatCurrency(amount)}
        </span>
      </div>

      {error ? (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      ) : beyondTerms ? (
        <p className="text-warning-text text-xs">
          La última fecha pasa de los {creditDays} días de crédito del cliente (
          {formatDate(limitDate)}).
        </p>
      ) : null}
    </div>
  );
}
