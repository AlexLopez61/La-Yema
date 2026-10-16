'use client';

/**
 * Pago de una venta que se confirma, igual en la nota y en «Confirmar venta»
 * de una cotización guardada: Ya pagó · Pago pendiente · En fechas, sin nada
 * preseleccionado, y el texto del botón nombra lo que pasa con el dinero para
 * que una venta no se registre como pagada por descuido. Con pagos atrasados
 * y sin `ventas.exceder_credito`, solo se ofrece «Ya pagó».
 *
 * `useSalePayment` guarda el estado, lo valida y arma el pago del payload;
 * `SalePaymentFields` lo pinta.
 */

import * as React from 'react';
import { HandCoins, TriangleAlert } from 'lucide-react';

import {
  plusDays,
  resolveSchedule,
  ScheduleEditor,
  scheduleProblem,
} from '@/components/sales/ScheduleEditor';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/SettingsCard';
import { Input } from '@/components/ui/input';
import {
  MONEY_METHOD_LABEL,
  MONEY_METHODS,
  roundMoney,
  type MoneyMethod,
} from '@/lib/finance/money';
import { formatCurrency } from '@/lib/i18n/formatters';
import type { NoteCustomerCredit, ScheduleDraftRow } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

/** Ya pagó (contado) · pago pendiente (uno, hoy, sin registrar) · en fechas (plan). */
export type SalePayMode = 'contado' | 'pendiente' | 'plazos';

export type SalePaymentErrors = Partial<
  Record<
    'payMode' | 'paymentMethod' | 'initialPayment' | 'initialPaymentMethod' | 'schedule',
    string
  >
>;

/** El pago en el formato de `confirmNoteAction` y `convertQuoteAction`. */
export type SalePaymentInput = {
  paymentMethod: MoneyMethod | 'credito';
  initialPayment: string;
  initialPaymentMethod: MoneyMethod | '';
  pendingPayment: boolean;
  schedule?: { dueDate: string; amount: number }[];
};

export function useSalePayment({
  total,
  today,
  credit,
  canExceedCredit,
}: {
  total: number;
  /** Fecha de la venta (hoy): base del plan y fecha mínima. */
  today: string;
  credit: NoteCustomerCredit | undefined;
  canExceedCredit: boolean;
}) {
  const [payMode, setPayMode] = React.useState<SalePayMode | ''>('');
  const [cashMethod, setCashMethod] = React.useState<MoneyMethod | ''>('');
  const [initialPayment, setInitialPayment] = React.useState('');
  const [initialMethod, setInitialMethod] = React.useState<MoneyMethod | ''>('');
  const [scheduleRows, setScheduleRows] = React.useState<ScheduleDraftRow[]>([]);
  const [errors, setErrors] = React.useState<SalePaymentErrors>({});

  // Con atrasos y sin permiso, solo se le vende de contado (regla 12: no se ofrece lo demás).
  const onlyCash = Boolean(credit && credit.overdue > 0 && !canExceedCredit);
  const onPlan = payMode === 'plazos';
  const initial = onPlan ? Math.max(Number(initialPayment) || 0, 0) : 0;
  const owed =
    payMode === 'contado' || payMode === '' ? 0 : roundMoney(Math.max(total - initial, 0));
  const chargedNow = payMode === 'contado' ? total : initial;
  const creditAvailable = credit ? roundMoney(credit.limit - credit.balance) : 0;
  const overCredit = onPlan && credit !== undefined && owed > creditAvailable;
  const installments = onPlan ? scheduleRows.length + (initial > 0 ? 1 : 0) : 0;
  const label = saleSubmitLabel({ payMode, cashMethod, total, initial, owed, installments });

  function choose(next: SalePayMode) {
    setPayMode(next);
    setErrors({});
    if (next === 'plazos' && scheduleRows.length === 0) {
      setScheduleRows([{ dueDate: plusDays(today, credit?.days || 7), amount: '' }]);
    }
  }

  function clear() {
    setPayMode('');
    setErrors({});
  }

  function clearError(key: keyof SalePaymentErrors) {
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  /** Revisa el pago, pinta los errores y devuelve si está completo. */
  function validate(): boolean {
    const next: SalePaymentErrors = {};
    if (!payMode) next.payMode = 'Elige si ya pagó, si queda pendiente o si paga en fechas';
    else if (onlyCash && payMode !== 'contado') {
      next.payMode = 'Tiene pagos atrasados: por ahora solo se le vende pagando completo';
    }
    if (payMode === 'contado' && !cashMethod) next.paymentMethod = 'Elige cómo se cobra';
    if (onPlan && initial >= total && total > 0) {
      next.initialPayment = 'Si paga todo hoy, elige «Ya pagó»';
    }
    if (onPlan && initial > 0 && !initialMethod) {
      next.initialPaymentMethod = 'Elige cómo se recibió';
    }
    if (onPlan && !next.initialPayment) {
      const problem = scheduleProblem(scheduleRows, owed, today);
      if (problem) next.schedule = problem;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /** Errores que devolvió el servidor (el rechazo por crédito llega en `paymentMethod`). */
  function setServerErrors(fieldErrors: Record<string, string | undefined>) {
    setErrors({
      payMode: fieldErrors.paymentMethod,
      initialPayment: fieldErrors.initialPayment,
      initialPaymentMethod: fieldErrors.initialPaymentMethod,
      schedule: fieldErrors.schedule,
    });
  }

  function toInput(): SalePaymentInput {
    return {
      paymentMethod: payMode === 'contado' ? (cashMethod as MoneyMethod) : 'credito',
      initialPayment: onPlan ? initialPayment : '',
      initialPaymentMethod: onPlan ? initialMethod : '',
      pendingPayment: payMode === 'pendiente',
      schedule: onPlan
        ? [
            ...(initial > 0 ? [{ dueDate: today, amount: initial }] : []),
            ...resolveSchedule(scheduleRows, owed),
          ]
        : undefined,
    };
  }

  return {
    total,
    today,
    credit,
    canExceedCredit,
    payMode,
    choose,
    clear,
    cashMethod,
    setCashMethod,
    initialPayment,
    setInitialPayment,
    initialMethod,
    setInitialMethod,
    scheduleRows,
    setScheduleRows,
    errors,
    clearError,
    setServerErrors,
    onlyCash,
    onPlan,
    initial,
    owed,
    chargedNow,
    creditAvailable,
    overCredit,
    label,
    validate,
    toInput,
  };
}

export type SalePayment = ReturnType<typeof useSalePayment>;

/**
 * Texto del botón de la venta: nombra lo que pasa con el dinero. `short` va
 * en la topbar, `long` en el botón al pie del formulario.
 */
function saleSubmitLabel(v: {
  payMode: SalePayMode | '';
  cashMethod: MoneyMethod | '';
  total: number;
  initial: number;
  owed: number;
  installments: number;
}): { short: string; long: string } {
  if (v.payMode === 'contado') {
    const how = v.cashMethod ? ` en ${MONEY_METHOD_LABEL[v.cashMethod].toLowerCase()}` : '';
    const short = `Cobrar ${formatCurrency(v.total)}`;
    return { short, long: `${short}${how}` };
  }
  if (v.payMode === 'pendiente') {
    return {
      short: 'Dejar pago pendiente',
      long: `Dejar ${formatCurrency(v.total)} por cobrar`,
    };
  }
  if (v.payMode === 'plazos') {
    const pagos = `${v.installments} ${v.installments === 1 ? 'pago' : 'pagos'}`;
    if (v.initial > 0) {
      return {
        short: `Vender en ${pagos}`,
        long: `Recibir ${formatCurrency(v.initial)} y dejar ${formatCurrency(v.owed)} por cobrar`,
      };
    }
    return { short: `Vender en ${pagos}`, long: `Vender en ${pagos} · ${formatCurrency(v.total)}` };
  }
  return { short: 'Confirmar venta', long: 'Confirmar venta' };
}

export function SalePaymentFields({
  payment,
  required = true,
  stacked = false,
}: {
  payment: SalePayment;
  /** En la nota es opcional: sin elegir se guarda como cotización. */
  required?: boolean;
  /** Una opción por fila (en un modal no caben tres a lo ancho). */
  stacked?: boolean;
}) {
  const { credit, errors, onPlan, onlyCash, total } = payment;
  const initialId = React.useId();
  return (
    <>
      <Field label="¿Cómo paga?" required={required} error={errors.payMode}>
        <div
          className={cn('grid gap-2', !stacked && 'sm:grid-cols-3')}
          role="radiogroup"
          aria-label="Cómo paga"
          aria-invalid={Boolean(errors.payMode)}
        >
          <PayModeOption
            active={payment.payMode === 'contado'}
            invalid={Boolean(errors.payMode)}
            title="Ya pagó"
            description="Se cobra completo hoy."
            onSelect={() => payment.choose('contado')}
          />
          {!onlyCash && (
            <>
              <PayModeOption
                active={payment.payMode === 'pendiente'}
                invalid={Boolean(errors.payMode)}
                title="Pago pendiente"
                description="Un solo pago hoy que aún no se registra."
                onSelect={() => payment.choose('pendiente')}
              />
              <PayModeOption
                active={onPlan}
                invalid={Boolean(errors.payMode)}
                title="En fechas"
                description={
                  credit
                    ? `Uno o varios pagos · ${credit.days} ${credit.days === 1 ? 'día' : 'días'} de crédito.`
                    : 'Uno o varios pagos en fechas.'
                }
                onSelect={() => payment.choose('plazos')}
              />
            </>
          )}
        </div>
        {onlyCash && (
          <p className="text-text-secondary mt-1.5 text-xs">
            Tiene pagos atrasados: por ahora solo se le vende pagando completo.
          </p>
        )}
      </Field>

      {payment.payMode === 'contado' && (
        <Field label="¿Cómo se cobra?" required error={errors.paymentMethod}>
          <MethodChips
            label="Cómo se cobra"
            value={payment.cashMethod}
            invalid={Boolean(errors.paymentMethod)}
            onChange={(m) => {
              payment.setCashMethod(m);
              payment.clearError('paymentMethod');
            }}
          />
        </Field>
      )}

      {payment.payMode === 'pendiente' && (
        <p className="text-text-secondary flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm">
          <HandCoins className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <span>
            Queda en cuentas por cobrar como pago pendiente por{' '}
            <span className="text-text-primary font-semibold tabular-nums">
              {formatCurrency(total)}
            </span>{' '}
            con fecha de hoy. Regístralo cuando llegue el dinero; desde mañana aparece atrasado.
          </span>
        </p>
      )}

      {onPlan && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Pago de hoy"
              htmlFor={initialId}
              hint="Opcional"
              error={errors.initialPayment}
            >
              <Input
                id={initialId}
                value={payment.initialPayment}
                onChange={(e) => {
                  payment.setInitialPayment(e.target.value);
                  payment.clearError('initialPayment');
                }}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="0.00"
                aria-invalid={Boolean(errors.initialPayment)}
                className="tabular-nums"
              />
            </Field>
            {payment.initial > 0 && (
              <Field label="¿Cómo se recibió?" required error={errors.initialPaymentMethod}>
                <MethodChips
                  label="Cómo se recibió el pago de hoy"
                  value={payment.initialMethod}
                  invalid={Boolean(errors.initialPaymentMethod)}
                  onChange={(m) => {
                    payment.setInitialMethod(m);
                    payment.clearError('initialPaymentMethod');
                  }}
                />
              </Field>
            )}
          </div>
          <Field label={payment.initial > 0 ? 'Fechas para el resto' : 'Fechas de pago'} required>
            <ScheduleEditor
              rows={payment.scheduleRows}
              amount={payment.owed}
              startDate={payment.today}
              creditDays={credit?.days ?? 0}
              error={errors.schedule}
              onChange={(rows) => {
                payment.setScheduleRows(rows);
                payment.clearError('schedule');
              }}
            />
          </Field>
          {credit && <CreditNote payment={payment} credit={credit} />}
        </>
      )}
    </>
  );
}

function CreditNote({ payment, credit }: { payment: SalePayment; credit: NoteCustomerCredit }) {
  const { overCredit, owed, creditAvailable, canExceedCredit } = payment;
  return (
    <div
      role={overCredit ? 'alert' : undefined}
      className={cn(
        'flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm',
        overCredit
          ? 'border-warning/40 bg-warning-subtle text-warning-text'
          : 'text-muted-foreground',
      )}
    >
      {overCredit ? (
        <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
      ) : (
        <HandCoins className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
      )}
      <p className="tabular-nums">
        {overCredit && (
          <>
            {credit.limit <= 0
              ? 'Este cliente no tiene crédito autorizado. '
              : `Rebasa el límite de crédito por ${formatCurrency(roundMoney(owed - Math.max(creditAvailable, 0)))}. `}
            {canExceedCredit
              ? 'Podrás continuar después de confirmarlo. '
              : 'Cobra más hoy, déjalo como pago pendiente o pide que la autorice alguien con permiso. '}
          </>
        )}
        Límite {formatCurrency(credit.limit)} · debe {formatCurrency(credit.balance)} · disponible{' '}
        {formatCurrency(Math.max(creditAvailable, 0))}
      </p>
    </div>
  );
}

/** Opción grande de un grupo de radio (cómo paga, cómo se entrega). */
export function PayModeOption({
  active,
  invalid,
  title,
  description,
  onSelect,
}: {
  active: boolean;
  invalid: boolean;
  title: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        'focus-visible:border-ring/50 focus-visible:shadow-focus flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors duration-150 outline-none',
        active ? CHIP_ACTIVE : CHIP_IDLE,
        invalid && !active && 'border-destructive/50',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
          active ? 'border-foreground' : 'border-border-strong',
        )}
      >
        {active && <span className="bg-foreground size-2 rounded-full" />}
      </span>
      <span className="min-w-0">
        <span className="text-foreground block text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground block text-xs font-normal">{description}</span>
      </span>
    </button>
  );
}

function MethodChips({
  label,
  value,
  invalid,
  onChange,
}: {
  label: string;
  value: MoneyMethod | '';
  invalid: boolean;
  onChange: (method: MoneyMethod) => void;
}) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid}
    >
      {MONEY_METHODS.map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(m)}
            className={cn(
              'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors outline-none',
              active ? CHIP_ACTIVE : CHIP_IDLE,
            )}
          >
            {MONEY_METHOD_LABEL[m]}
          </button>
        );
      })}
    </div>
  );
}
