'use client';

import * as React from 'react';
import { format, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import { CalendarIcon } from 'lucide-react';

import { cn } from '@/lib/utils';
import { formatDate, todayIsoEnMexico } from '@/lib/i18n/formatters';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

type DatePickerProps = {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Para react-hook-form (`Controller`): marca el campo como tocado. */
  onBlur?: () => void;
  /** Para react-hook-form (`field.ref`): el foco del primer error llega al disparador. */
  ref?: React.Ref<HTMLButtonElement>;
  min?: string;
  max?: string;
  disabled?: boolean;
  placeholder?: string;
  required?: boolean;
  /** Fecha opcional: el pie del calendario ofrece «Quitar fecha». */
  clearable?: boolean;
  className?: string;
  align?: 'start' | 'center' | 'end';
  /**
   * Restringe los días del mes seleccionables (e.g. [1, 5, 10, 15, 20, 25]
   * para días de cobro de pagarés). Si se pasa, solo esos días son clickeables.
   */
  allowedDaysOfMonth?: readonly number[];
  ['aria-label']?: string;
  ['aria-invalid']?: boolean;
  ['aria-describedby']?: string;
};

function parseIsoDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  const date = new Date(y, m - 1, d);
  return isValid(date) ? date : undefined;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// «Sept», «Oct»: el dropdown del calendario en español y en sentence case,
// sin depender del idioma del navegador.
function formatMonthDropdown(date: Date): string {
  const label = format(date, 'LLL', { locale: es });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function DatePicker({
  id,
  name,
  value: controlledValue,
  defaultValue,
  onChange,
  onBlur,
  ref,
  min,
  max,
  disabled,
  placeholder = 'Selecciona fecha',
  required,
  clearable,
  className,
  align = 'start',
  allowedDaysOfMonth,
  ...aria
}: DatePickerProps) {
  const isControlled = controlledValue !== undefined;
  const [internalValue, setInternalValue] = React.useState<string>(defaultValue ?? '');
  const [open, setOpen] = React.useState(false);
  const contentId = React.useId();

  const value = isControlled ? (controlledValue ?? '') : internalValue;
  const selected = parseIsoDate(value);
  const minDate = parseIsoDate(min);
  const maxDate = parseIsoDate(max);

  function isBlocked(date: Date): boolean {
    if (minDate && date < minDate) return true;
    if (maxDate && date > maxDate) return true;
    if (allowedDaysOfMonth && !allowedDaysOfMonth.includes(date.getDate())) return true;
    return false;
  }

  // «Hoy» del negocio (America/Mexico_City), no el del reloj del navegador.
  const today = parseIsoDate(todayIsoEnMexico());
  const canPickToday = today !== undefined && !isBlocked(today);
  const canClear = Boolean(clearable && selected);

  function commit(next: string) {
    if (!isControlled) setInternalValue(next);
    onChange?.(next);
  }

  // El foco entra al calendario al abrir: el campo cuenta como tocado al
  // cerrarlo, no antes (si no, el modo onBlur validaría a medio elegir).
  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) onBlur?.();
  }

  function handleSelect(date: Date | undefined) {
    // Volver a tocar el día elegido no lo borra: quitar la fecha es explícito.
    if (date) commit(toIsoDate(date));
    handleOpenChange(false);
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={value} required={required} />}
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            ref={ref}
            id={id}
            type="button"
            // combobox, como el SelectTrigger de Radix: admite aria-invalid (un button no).
            role="combobox"
            aria-expanded={open}
            aria-controls={contentId}
            data-slot="date-picker"
            disabled={disabled}
            aria-label={aria['aria-label']}
            aria-invalid={aria['aria-invalid']}
            aria-describedby={aria['aria-describedby']}
            className={cn(
              // Mismo cuerpo que Input / SelectTrigger: borde, shadow-xs y texto base en móvil.
              'flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border border-input bg-transparent px-3 text-left text-base whitespace-nowrap shadow-xs transition-[color,box-shadow] duration-150 outline-none md:text-sm',
              'focus-visible:border-ring/50 focus-visible:shadow-focus data-[state=open]:border-ring/50 data-[state=open]:shadow-focus',
              'disabled:cursor-not-allowed disabled:opacity-50',
              'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
              className,
            )}
          >
            <CalendarIcon
              className="size-4 shrink-0 text-muted-foreground"
              strokeWidth={1.5}
              aria-hidden
            />
            {selected ? (
              <span className="truncate tabular-nums">{formatDate(selected)}</span>
            ) : (
              <span className="truncate text-text-disabled">{placeholder}</span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent id={contentId} align={align} className="w-auto overflow-hidden p-0">
          <Calendar
            mode="single"
            locale={es}
            selected={selected}
            defaultMonth={selected ?? maxDate ?? minDate}
            onSelect={handleSelect}
            disabled={minDate || maxDate || allowedDaysOfMonth ? isBlocked : undefined}
            captionLayout="dropdown"
            formatters={{ formatMonthDropdown }}
            // Rango amplio del dropdown de año; `disabled` sigue aplicando min/max.
            startMonth={minDate ?? new Date(2020, 0, 1)}
            endMonth={maxDate ?? new Date(2050, 11, 31)}
            autoFocus
          />
          {(canPickToday || canClear) && (
            <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
              {canPickToday ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => handleSelect(today)}>
                  Hoy
                </Button>
              ) : (
                <span />
              )}
              {canClear && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => {
                    commit('');
                    handleOpenChange(false);
                  }}
                >
                  Quitar fecha
                </Button>
              )}
            </div>
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}

export { parseIsoDate, toIsoDate };
