'use client';

/**
 * M6 · Registrar abono en drawer (`Sheet sm:max-w-md`), pensado para usarse
 * en el celular: saldo a la vista, monto prellenado con el saldo completo,
 * forma de pago en chips grandes y una sola primaria. No admite pagar de más
 * (lo valida también `register_payment`).
 */

import * as React from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import type { ActionResult } from '@/lib/actionResult';
import {
  CHIP_ACTIVE,
  CHIP_CLASS,
  CHIP_IDLE,
  CONTROL_CLASS,
  Field,
  FormCard,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { MONEY_METHOD_LABEL, MONEY_METHODS, type MoneyMethod } from '@/lib/finance/money';
import { formatCurrency } from '@/lib/i18n/formatters';
import { registerPaymentAction } from '@/lib/sales/actions';
import type { PaymentTarget } from '@/lib/sales/model';
import { paymentSchema, type PaymentInput } from '@/lib/sales/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'payment-form';

type FormValues = { amount: string; method: MoneyMethod | ''; notes: string };

/** Acción que registra el cobro; por defecto el abono de Cuentas por cobrar. */
type SubmitPayment = (input: PaymentInput) => Promise<ActionResult<{ balance: number }>>;

export function PaymentSheet({
  open,
  target,
  onOpenChange,
  onSaved,
  title = 'Registrar abono',
  submitLabel = 'Registrar abono',
  submit = registerPaymentAction,
}: {
  open: boolean;
  target: PaymentTarget | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  /** Entregas lo usa para cobrar en la ruta (`collectDeliveryPaymentAction`). */
  title?: string;
  submitLabel?: string;
  submit?: SubmitPayment;
}) {
  const [pending, setPending] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">{title}</SheetTitle>
          <SheetDescription>
            {target ? `${target.customerName} · venta ${target.folio}` : ''}
          </SheetDescription>
        </SheetHeader>

        {open && target && (
          <PaymentForm
            key={target.saleId}
            target={target}
            submitPayment={submit}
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
            {pending ? 'Registrando…' : submitLabel}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function PaymentForm({
  target,
  submitPayment,
  onPending,
  onSaved,
}: {
  target: PaymentTarget;
  submitPayment: SubmitPayment;
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(paymentSchema.omit({ saleId: true })) as unknown as Resolver<FormValues>,
    defaultValues: { amount: String(target.balance), method: '', notes: '' },
  });

  const amount = Number(useWatch({ control, name: 'amount' }));
  const valid = Number.isFinite(amount) && amount > 0;
  const remaining = Math.round((target.balance - (valid ? amount : 0)) * 100) / 100;

  async function submit(values: FormValues) {
    if (Number(values.amount) > target.balance) {
      setError('amount', {
        message: `El abono no puede ser mayor que el saldo (${formatCurrency(target.balance)}).`,
      });
      return;
    }
    onPending(true);
    setAlert({ status: 'success' });
    const res = await submitPayment({
      saleId: target.saleId,
      amount: values.amount,
      method: values.method as MoneyMethod,
      notes: values.notes,
    });
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `Abono de ${formatCurrency(Number(values.amount))} registrado · saldo ${formatCurrency(res.data.balance)}`
        : `Abono de ${formatCurrency(Number(values.amount))} registrado · venta ${target.folio} pagada`,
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
        <dl className="border-border-subtle divide-border-subtle divide-y rounded-lg border text-sm">
          <Row label="Total de la venta" value={formatCurrency(target.total)} />
          <Row label="Ya pagado" value={formatCurrency(target.paidAmount)} />
          <Row label="Saldo" value={formatCurrency(target.balance)} strong />
        </dl>

        <Field label="Monto del abono" required error={errors.amount?.message}>
          <Input
            {...register('amount')}
            type="number"
            inputMode="decimal"
            min={0}
            max={target.balance}
            step="0.01"
            className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
            aria-invalid={Boolean(errors.amount)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setValue('amount', String(target.balance), { shouldValidate: true })}
              className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm text-sm underline-offset-2 outline-none hover:underline"
            >
              Todo el saldo
            </button>
            <span
              className={cn(
                'text-sm tabular-nums',
                remaining < 0 ? 'text-danger-text' : 'text-text-tertiary',
              )}
            >
              {remaining < 0
                ? `Se pasa por ${formatCurrency(-remaining)}`
                : remaining === 0
                  ? 'Liquida la venta'
                  : `Quedará un saldo de ${formatCurrency(remaining)}`}
            </span>
          </div>
        </Field>

        <Field label="¿Cómo se recibió?" required error={errors.method?.message}>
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

        <Field label="Notas" hint="Opcional: referencia de la transferencia, quién pagó…">
          <Textarea
            {...register('notes')}
            placeholder="Ej. Transferencia con referencia 4521"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <dt className="text-text-secondary">{label}</dt>
      <dd
        className={cn(
          'text-text-primary tabular-nums',
          strong ? 'text-base font-semibold' : 'font-semibold',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
