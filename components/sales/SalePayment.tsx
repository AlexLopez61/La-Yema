'use client';

/**
 * Pago de una venta que se confirma, igual en la nota y en «Confirmar venta»
 * de una cotización guardada: De contado · A crédito, sin nada preseleccionado,
 * y el texto del botón nombra lo que pasa con el dinero para que una venta no
 * se registre como pagada por descuido.
 *
 * De contado se cobra hoy (efectivo, transferencia o tarjeta) o, si va a
 * domicilio, contra entrega: queda por cobrar (`pending_payment`) y el
 * repartidor lo cobra al entregar. A crédito no lleva fechas: vence a los días
 * de crédito del cliente (lo pone el servidor), se liquida con abonos y puede
 * dejar un anticipo. Con pagos atrasados y sin `ventas.exceder_credito` solo
 * se cobra en el momento; sin ese permiso, a un cliente sin crédito
 * autorizado solo se le vende de contado (el servidor rechazaría el saldo).
 *
 * `useSalePayment` guarda el estado, lo valida y arma el pago del payload;
 * `SalePaymentFields` lo pinta.
 */

import * as React from 'react';
import { HandCoins, TriangleAlert } from 'lucide-react';

import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field } from '@/components/shared/SettingsCard';
import { Input } from '@/components/ui/input';
import {
  MONEY_METHOD_LABEL,
  MONEY_METHODS,
  roundMoney,
  type MoneyMethod,
} from '@/lib/finance/money';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { NoteCustomerCredit } from '@/lib/sales/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import { cn } from '@/lib/utils';

/** De contado (hoy o contra entrega) · a crédito (va abonando). */
export type SalePayMode = 'contado' | 'credito';

/** Cómo se cobra de contado: una forma de pago hoy, o el repartidor al entregar. */
type CashCharge = MoneyMethod | 'contra_entrega';

export type SalePaymentErrors = Partial<
  Record<'payMode' | 'paymentMethod' | 'initialPayment' | 'initialPaymentMethod', string>
>;

/** El pago en el formato de `confirmNoteAction` y `convertQuoteAction`. */
export type SalePaymentInput = {
  paymentMethod: MoneyMethod | 'credito';
  initialPayment: string;
  initialPaymentMethod: MoneyMethod | '';
  pendingPayment: boolean;
};

const MONEY_OPTIONS = MONEY_METHODS.map((m) => ({ value: m, label: MONEY_METHOD_LABEL[m] }));

export function useSalePayment({
  total,
  today,
  credit,
  canExceedCredit,
  toDeliver,
}: {
  total: number;
  /** Fecha de la venta (hoy): base del vencimiento. */
  today: string;
  credit: NoteCustomerCredit | undefined;
  canExceedCredit: boolean;
  /** Va a domicilio: se puede cobrar contra entrega. */
  toDeliver: boolean;
}) {
  const [chosenMode, setChosenMode] = React.useState<SalePayMode | ''>('');
  const [chosenCharge, setChosenCharge] = React.useState<CashCharge | ''>('');
  const [initialPayment, setInitialPayment] = React.useState('');
  const [initialMethod, setInitialMethod] = React.useState<MoneyMethod | ''>('');
  const [errors, setErrors] = React.useState<SalePaymentErrors>({});

  // Regla 12: lo que no se puede hacer no se ofrece.
  const onlyCash = Boolean(credit && credit.overdue > 0 && !canExceedCredit);
  const noCredit = Boolean(credit && credit.limit <= 0 && !canExceedCredit);
  const creditAllowed = !onlyCash && !noCredit;
  const canCollectOnDelivery = toDeliver && !onlyCash;
  // Lo elegido que dejó de aplicar (otro cliente, otra entrega) cuenta como no elegido.
  const payMode = chosenMode === 'credito' && !creditAllowed ? '' : chosenMode;
  const cashCharge = chosenCharge === 'contra_entrega' && !canCollectOnDelivery ? '' : chosenCharge;
  const onCredit = payMode === 'credito';
  const onDelivery = payMode === 'contado' && cashCharge === 'contra_entrega';
  const initial = onCredit ? Math.max(Number(initialPayment) || 0, 0) : 0;
  const owed = onCredit ? roundMoney(Math.max(total - initial, 0)) : onDelivery ? total : 0;
  const chargedNow = payMode === 'contado' && !onDelivery ? total : initial;
  const creditAvailable = credit ? roundMoney(credit.limit - credit.balance) : 0;
  const overCredit = onCredit && credit !== undefined && owed > creditAvailable;
  const label = saleSubmitLabel({ payMode, cashCharge, total, initial, owed });

  function choose(next: SalePayMode) {
    setChosenMode(next);
    setErrors({});
  }

  function clear() {
    setChosenMode('');
    setErrors({});
  }

  function clearError(key: keyof SalePaymentErrors) {
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function setCashCharge(next: CashCharge) {
    setChosenCharge(next);
    clearError('paymentMethod');
  }

  /** Revisa el pago, pinta los errores y devuelve si está completo. */
  function validate(): boolean {
    const next: SalePaymentErrors = {};
    if (!payMode) {
      next.payMode = creditAllowed
        ? 'Elige si paga de contado o a crédito'
        : 'Elige «De contado» para confirmar la venta';
    }
    if (payMode === 'contado' && !cashCharge) next.paymentMethod = 'Elige cómo se cobra';
    if (onCredit && initial >= total && total > 0) {
      next.initialPayment = 'Si paga todo hoy, elige «De contado»';
    }
    if (onCredit && initial > 0 && !initialMethod) {
      next.initialPaymentMethod = 'Elige cómo se recibió';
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
    });
  }

  function toInput(): SalePaymentInput {
    // Contra entrega y crédito dejan saldo: para el servidor los dos son `credito`.
    const now = payMode === 'contado' && cashCharge !== 'contra_entrega' ? cashCharge : '';
    return {
      paymentMethod: now || 'credito',
      initialPayment: onCredit ? initialPayment : '',
      initialPaymentMethod: onCredit ? initialMethod : '',
      pendingPayment: onDelivery,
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
    cashCharge,
    setCashCharge,
    initialPayment,
    setInitialPayment,
    initialMethod,
    setInitialMethod,
    errors,
    clearError,
    setServerErrors,
    onlyCash,
    creditAllowed,
    canCollectOnDelivery,
    onCredit,
    onDelivery,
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
  cashCharge: CashCharge | '';
  total: number;
  initial: number;
  owed: number;
}): { short: string; long: string } {
  if (v.payMode === 'contado') {
    if (v.cashCharge === 'contra_entrega') {
      return { short: 'Cobrar al entregar', long: `Cobrar ${formatCurrency(v.total)} al entregar` };
    }
    const how = v.cashCharge ? ` en ${MONEY_METHOD_LABEL[v.cashCharge].toLowerCase()}` : '';
    const short = `Cobrar ${formatCurrency(v.total)}`;
    return { short, long: `${short}${how}` };
  }
  if (v.payMode === 'credito') {
    return {
      short: 'Vender a crédito',
      long:
        v.initial > 0
          ? `Recibir ${formatCurrency(v.initial)} y dejar ${formatCurrency(v.owed)} a crédito`
          : `Dejar ${formatCurrency(v.owed)} a crédito`,
    };
  }
  return { short: 'Confirmar venta', long: 'Confirmar venta' };
}

function plusDays(iso: string, days: number): string {
  return toIsoDate(addDays(parseIsoDate(iso), days));
}

export function SalePaymentFields({
  payment,
  required = true,
}: {
  payment: SalePayment;
  /** En la nota es opcional: sin elegir se guarda como cotización. */
  required?: boolean;
}) {
  const { credit, errors, total } = payment;
  const initialId = React.useId();
  const cashOptions: { value: CashCharge; label: string }[] = payment.canCollectOnDelivery
    ? [...MONEY_OPTIONS, { value: 'contra_entrega', label: 'Contra entrega' }]
    : MONEY_OPTIONS;
  return (
    <>
      <Field label="¿Cómo paga?" required={required} error={errors.payMode}>
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Cómo paga"
          aria-invalid={Boolean(errors.payMode)}
        >
          <PayModeOption
            active={payment.payMode === 'contado'}
            invalid={Boolean(errors.payMode)}
            title="De contado"
            description={
              payment.canCollectOnDelivery
                ? 'Paga completo hoy o al recibir.'
                : 'Paga completo hoy.'
            }
            onSelect={() => payment.choose('contado')}
          />
          {payment.creditAllowed && (
            <PayModeOption
              active={payment.onCredit}
              invalid={Boolean(errors.payMode)}
              title="A crédito"
              description={
                credit && credit.limit > 0
                  ? `Va abonando · ${credit.days} ${credit.days === 1 ? 'día' : 'días'} de crédito.`
                  : 'Se lleva el producto y va abonando.'
              }
              onSelect={() => payment.choose('credito')}
            />
          )}
        </div>
        {!payment.creditAllowed && (
          <p className="text-soft-foreground mt-1.5 text-xs">
            {payment.onlyCash
              ? 'Tiene pagos atrasados: por ahora solo se le vende cobrando en el momento.'
              : 'Este cliente no tiene crédito autorizado: solo se le vende de contado.'}
          </p>
        )}
      </Field>

      {payment.payMode === 'contado' && (
        <Field label="¿Cómo se cobra?" required error={errors.paymentMethod}>
          <ChoiceChips
            label="Cómo se cobra"
            options={cashOptions}
            value={payment.cashCharge}
            invalid={Boolean(errors.paymentMethod)}
            onChange={payment.setCashCharge}
          />
        </Field>
      )}

      {payment.onDelivery && (
        <p className="text-soft-foreground flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm">
          <HandCoins className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <span>
            El repartidor cobra{' '}
            <span className="text-foreground font-semibold tabular-nums">
              {formatCurrency(total)}
            </span>{' '}
            al entregar. Mientras tanto queda en cuentas por cobrar.
          </span>
        </p>
      )}

      {payment.onCredit && (
        <>
          {credit && <CreditNote payment={payment} credit={credit} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Anticipo"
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
                <ChoiceChips
                  label="Cómo se recibió el anticipo"
                  options={MONEY_OPTIONS}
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
        </>
      )}
    </>
  );
}

/** Vencimiento y crédito del cliente; con el saldo sobre el límite, el aviso. */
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
      <div className="min-w-0 space-y-1 tabular-nums">
        <p className={overCredit ? undefined : 'text-foreground'}>
          {credit.days > 0 ? (
            <>
              Vence el{' '}
              <span className="font-semibold">
                {formatDate(plusDays(payment.today, credit.days))}
              </span>{' '}
              · {credit.days} {credit.days === 1 ? 'día' : 'días'} de crédito. Se liquida con
              abonos.
            </>
          ) : (
            'Vence hoy: el cliente no tiene días de crédito. Se liquida con abonos.'
          )}
        </p>
        {overCredit && (
          <p>
            {credit.limit <= 0
              ? 'Este cliente no tiene crédito autorizado. '
              : `Rebasa el límite de crédito por ${formatCurrency(roundMoney(owed - Math.max(creditAvailable, 0)))}. `}
            {canExceedCredit
              ? 'Podrás continuar después de confirmarlo.'
              : 'Deja un anticipo mayor, véndele de contado o pide que la autorice alguien con permiso.'}
          </p>
        )}
        <p className="text-xs">
          Límite {formatCurrency(credit.limit)} · debe {formatCurrency(credit.balance)} · disponible{' '}
          {formatCurrency(Math.max(creditAvailable, 0))}
        </p>
      </div>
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

function ChoiceChips<T extends string>({
  label,
  options,
  value,
  invalid,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | '';
  invalid: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid}
    >
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors outline-none',
              active ? CHIP_ACTIVE : CHIP_IDLE,
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
