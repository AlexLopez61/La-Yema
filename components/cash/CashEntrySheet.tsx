'use client';

/**
 * M6 · Registrar un ingreso o un egreso manual en drawer (`Sheet sm:max-w-md`),
 * pensado para el celular: concepto, categoría (solo las activas y no de
 * sistema; las automáticas las pone el servidor), monto, forma de pago en
 * chips grandes, fecha (hoy por defecto, nunca futura), referencia (ingresos)
 * o proveedor (egresos) y notas. Una sola primaria; los errores del servidor
 * caen en su campo o en `ActionErrorAlert`.
 */

import * as React from 'react';
import { Controller, useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  CHIP_ACTIVE,
  CHIP_CLASS,
  CHIP_IDLE,
  CONTROL_CLASS,
  Field,
  FormCard,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { registerExpenseAction, registerIncomeAction } from '@/lib/cash/actions';
import type { CashCategoryOption, CashEntryKind } from '@/lib/cash/model';
import { expenseSchema, incomeSchema } from '@/lib/cash/schemas';
import { MONEY_METHOD_LABEL, MONEY_METHODS, type MoneyMethod } from '@/lib/finance/money';
import { formatCurrency, todayIsoEnMexico } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const FORM_ID = 'cash-entry-form';

/** Radix Select no admite `value=""`: centinela para «Sin proveedor». */
const NO_SUPPLIER = '__none__';

type FormValues = {
  concept: string;
  categoryId: string;
  amount: string;
  method: MoneyMethod | '';
  date: string;
  reference: string;
  supplierId: string;
  notes: string;
};

const METHOD_PHRASE: Record<MoneyMethod, string> = {
  efectivo: 'en efectivo',
  transferencia: 'por transferencia',
  tarjeta: 'con tarjeta',
};

const COPY: Record<
  CashEntryKind,
  { title: string; description: string; submit: string; busy: string; done: string }
> = {
  income: {
    title: 'Registrar ingreso',
    description: 'Dinero que entra fuera de una venta. Se suma a la caja y a los reportes.',
    submit: 'Registrar ingreso',
    busy: 'Registrando…',
    done: 'Ingreso registrado',
  },
  expense: {
    title: 'Registrar egreso',
    description: 'Dinero que sale fuera de una compra. Se resta de la caja y de la utilidad.',
    submit: 'Registrar egreso',
    busy: 'Registrando…',
    done: 'Egreso registrado',
  },
};

export type CashEntrySupplier = { id: string; name: string };

export function CashEntrySheet({
  open,
  kind,
  categories,
  suppliers,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  kind: CashEntryKind;
  categories: CashCategoryOption[];
  /** Solo egresos; vacío oculta el campo. */
  suppliers: CashEntrySupplier[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const copy = COPY[kind];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">{copy.title}</SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>

        {open && (
          <EntryForm
            key={kind}
            kind={kind}
            categories={categories}
            suppliers={suppliers}
            onPending={setPending}
            onSaved={() => {
              onSaved();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? copy.busy : copy.submit}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function EntryForm({
  kind,
  categories,
  suppliers,
  onPending,
  onSaved,
}: {
  kind: CashEntryKind;
  categories: CashCategoryOption[];
  suppliers: CashEntrySupplier[];
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}) {
  const isIncome = kind === 'income';
  const copy = COPY[kind];
  const today = todayIsoEnMexico();
  const options = categories.filter((c) => c.isActive && !c.isSystem);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(
      isIncome ? incomeSchema : expenseSchema,
    ) as unknown as Resolver<FormValues>,
    defaultValues: {
      concept: '',
      categoryId: '',
      amount: '',
      method: '',
      date: today,
      reference: '',
      supplierId: '',
      notes: '',
    },
  });

  async function submit(values: FormValues) {
    onPending(true);
    setAlert({ status: 'success' });
    const base = {
      date: values.date,
      concept: values.concept,
      categoryId: values.categoryId,
      amount: values.amount,
      method: values.method as MoneyMethod,
      notes: values.notes,
    };
    const res = isIncome
      ? await registerIncomeAction({ ...base, reference: values.reference })
      : await registerExpenseAction({ ...base, supplierId: values.supplierId || null });
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(
      `${copy.done} · ${formatCurrency(Number(values.amount))} ${METHOD_PHRASE[values.method as MoneyMethod]}`,
    );
    onSaved();
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={handleSubmit(submit)}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard>
        <Field label="Concepto" required error={errors.concept?.message}>
          <Input
            {...register('concept')}
            placeholder={isIncome ? 'Ej. Venta de cartones vacíos' : 'Ej. Gasolina de la camioneta'}
            maxLength={120}
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            aria-invalid={Boolean(errors.concept)}
            autoFocus
          />
        </Field>

        <Field
          label="Categoría"
          required
          error={errors.categoryId?.message}
          hint={
            options.length === 0
              ? 'No hay categorías disponibles: agrégalas en Configuración › Catálogos.'
              : undefined
          }
        >
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  className={cn(SELECT_CLASS, 'bg-bg-base')}
                  aria-label="Categoría"
                  aria-invalid={Boolean(errors.categoryId)}
                >
                  <SelectValue placeholder="Elige una categoría" />
                </SelectTrigger>
                <SelectContent>
                  {options.map((c) => (
                    <SelectItem key={c.id} value={c.id} textValue={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>

        <Field label="Monto" required error={errors.amount?.message}>
          <Input
            {...register('amount')}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            placeholder="0.00"
            className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
            aria-invalid={Boolean(errors.amount)}
          />
        </Field>

        <Field label="Forma de pago" required error={errors.method?.message}>
          <Controller
            control={control}
            name="method"
            render={({ field }) => (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Forma de pago">
                {MONEY_METHODS.map((m) => {
                  const active = field.value === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => field.onChange(m)}
                      className={cn(CHIP_CLASS, active ? CHIP_ACTIVE : CHIP_IDLE)}
                    >
                      {MONEY_METHOD_LABEL[m]}
                    </button>
                  );
                })}
              </div>
            )}
          />
        </Field>

        <Field
          label="Fecha"
          htmlFor="cash-entry-date"
          hint="Sin fecha se registra hoy. No puede ser futura."
          error={errors.date?.message}
        >
          <Controller
            control={control}
            name="date"
            render={({ field }) => (
              <DatePicker
                id="cash-entry-date"
                ref={field.ref}
                value={field.value ?? ''}
                onChange={field.onChange}
                onBlur={field.onBlur}
                max={today}
                clearable
                placeholder="Hoy"
                className={cn(CONTROL_CLASS, 'bg-bg-base')}
                aria-invalid={Boolean(errors.date)}
              />
            )}
          />
        </Field>

        {isIncome ? (
          <Field
            label="Referencia"
            hint="Opcional: número de transferencia, folio del depósito…"
            error={errors.reference?.message}
          >
            <Input
              {...register('reference')}
              placeholder="Ej. Transferencia 4521"
              maxLength={80}
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.reference)}
            />
          </Field>
        ) : (
          suppliers.length > 0 && (
            <Field label="Proveedor" hint="Opcional" error={errors.supplierId?.message}>
              <Controller
                control={control}
                name="supplierId"
                render={({ field }) => (
                  <Select
                    value={field.value || NO_SUPPLIER}
                    onValueChange={(v) => field.onChange(v === NO_SUPPLIER ? '' : v)}
                  >
                    <SelectTrigger
                      className={cn(SELECT_CLASS, 'bg-bg-base')}
                      aria-label="Proveedor"
                      aria-invalid={Boolean(errors.supplierId)}
                    >
                      <SelectValue placeholder="Sin proveedor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_SUPPLIER} textValue="Sin proveedor">
                        Sin proveedor
                      </SelectItem>
                      {suppliers.map((s) => (
                        <SelectItem key={s.id} value={s.id} textValue={s.name}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          )
        )}

        <Field label="Notas" hint="Opcional" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder={
              isIncome
                ? 'Ej. Pagó el vecino por los cartones'
                : 'Ej. Ticket en la carpeta de septiembre'
            }
            maxLength={300}
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
            aria-invalid={Boolean(errors.notes)}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
