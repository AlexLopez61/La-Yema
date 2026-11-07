'use client';

/**
 * Pago de una venta que se confirma, igual en «Generar pedido» de la captura y
 * en «Convertir en pedido» de una cotización guardada. El texto del botón
 * nombra lo que pasa con el dinero para que un pedido no se registre como
 * pagado por descuido.
 *
 * A domicilio el pedido llega marcado «Al entregar» (Alex 04/11/2026: casi
 * siempre el repartidor cobra en efectivo cuando entrega): queda por cobrar
 * (`pending_payment`) y vence el día de la entrega. «Ya pagó» es solo para el
 * dinero que ya se recibió (una transferencia adelantada, por ejemplo). En
 * mostrador paga en el momento (De contado) o se lleva a crédito, y ahí nada
 * viene marcado. A crédito no lleva fechas: vence a los días de crédito del
 * cliente (lo pone el servidor), se liquida con abonos y puede dejar un
 * anticipo. Con pagos atrasados y sin `ventas.exceder_credito` solo se
 * registra lo que se cobra en el momento; sin ese permiso, a un cliente sin
 * crédito autorizado no se le ofrece crédito (el servidor rechazaría el saldo).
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

/** Al entregar (lo cobra el repartidor) · de contado (ya pagó) · a crédito (va abonando). */
export type SalePayMode = 'entrega' | 'contado' | 'credito';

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
  /** Va a domicilio: el repartidor puede cobrar al entregar. */
  toDeliver: boolean;
}) {
  const [chosenMode, setChosenMode] = React.useState<SalePayMode | ''>('');
  const [chosenMethod, setChosenMethod] = React.useState<MoneyMethod | ''>('');
  const [initialPayment, setInitialPayment] = React.useState('');
  const [initialMethod, setInitialMethod] = React.useState<MoneyMethod | ''>('');
  const [errors, setErrors] = React.useState<SalePaymentErrors>({});

  // Regla 12: lo que no se puede hacer no se ofrece.
  const onlyCash = Boolean(credit && credit.overdue > 0 && !canExceedCredit);
  const noCredit = Boolean(credit && credit.limit <= 0 && !canExceedCredit);
  const creditAllowed = !onlyCash && !noCredit;
  const canCollectOnDelivery = toDeliver && !onlyCash;
  const allowed = (mode: SalePayMode) =>
    mode === 'entrega' ? canCollectOnDelivery : mode === 'credito' ? creditAllowed : true;
  // A domicilio llega «Al entregar» mientras no se elija otra cosa; lo elegido
  // que dejó de aplicar (otro cliente, otra entrega) cuenta como no elegido.
  const payMode: SalePayMode | '' = chosenMode
    ? allowed(chosenMode)
      ? chosenMode
      : ''
    : canCollectOnDelivery
      ? 'entrega'
      : '';
  const cashMethod = payMode === 'contado' ? chosenMethod : '';
  const onCredit = payMode === 'credito';
  const onDelivery = payMode === 'entrega';
  const initial = onCredit ? Math.max(Number(initialPayment) || 0, 0) : 0;
  const owed = onCredit ? roundMoney(Math.max(total - initial, 0)) : onDelivery ? total : 0;
  const chargedNow = payMode === 'contado' ? total : initial;
  const creditAvailable = credit ? roundMoney(credit.limit - credit.balance) : 0;
  const overCredit = onCredit && credit !== undefined && owed > creditAvailable;
  const label = saleSubmitLabel({ payMode, method: cashMethod, total, initial, owed });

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

  function setCashMethod(next: MoneyMethod) {
    setChosenMethod(next);
    clearError('paymentMethod');
  }

  /** Revisa el pago, pinta los errores y devuelve si está completo. */
  function validate(): boolean {
    const next: SalePaymentErrors = {};
    if (!payMode) {
      next.payMode = toDeliver
        ? 'Elige cómo paga'
        : creditAllowed
          ? 'Elige si paga de contado o a crédito'
          : 'Elige «De contado» para confirmar la venta';
    }
    if (payMode === 'contado' && !cashMethod) {
      next.paymentMethod = toDeliver ? 'Elige cómo pagó' : 'Elige cómo se cobra';
    }
    if (onCredit && initial >= total && total > 0) {
      next.initialPayment = toDeliver
        ? 'Si ya pagó todo, elige «Ya pagó»'
        : 'Si paga todo hoy, elige «De contado»';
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
    // Al entregar y a crédito dejan saldo: para el servidor los dos son `credito`.
    return {
      paymentMethod: cashMethod || 'credito',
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
    toDeliver,
    payMode,
    choose,
    clear,
    cashMethod,
    setCashMethod,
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
  method: MoneyMethod | '';
  total: number;
  initial: number;
  owed: number;
}): { short: string; long: string } {
  if (v.payMode === 'entrega') {
    return { short: 'Cobrar al entregar', long: 'Generar pedido · se cobra al entregar' };
  }
  if (v.payMode === 'contado') {
    const how = v.method ? ` en ${MONEY_METHOD_LABEL[v.method].toLowerCase()}` : '';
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
  const { credit, errors, total, toDeliver } = payment;
  const initialId = React.useId();
  const options: {
    mode: SalePayMode;
    title: string;
    description: string;
    active: boolean;
  }[] = [];
  if (payment.canCollectOnDelivery) {
    options.push({
      mode: 'entrega',
      title: 'Al entregar',
      description: 'Lo cobra el repartidor; mientras, queda por cobrar.',
      active: payment.onDelivery,
    });
  }
  if (payment.creditAllowed) {
    options.push({
      mode: 'credito',
      title: 'A crédito',
      description:
        credit && credit.limit > 0
          ? `Va abonando · ${credit.days} ${credit.days === 1 ? 'día' : 'días'} de crédito.`
          : 'Se lleva el producto y va abonando.',
      active: payment.onCredit,
    });
  }
  const paidNow = {
    mode: 'contado' as const,
    title: toDeliver ? 'Ya pagó' : 'De contado',
    description: toDeliver
      ? 'El dinero ya se recibió: transferencia, efectivo o tarjeta.'
      : 'Paga completo en el momento.',
    active: payment.payMode === 'contado',
  };
  // En mostrador lo de siempre va primero; a domicilio, «Ya pagó» es la excepción.
  if (toDeliver) options.push(paidNow);
  else options.unshift(paidNow);

  return (
    <>
      <Field label="¿Cómo paga?" required={required} error={errors.payMode}>
        <div
          className={cn('grid gap-2', options.length === 2 && 'sm:grid-cols-2')}
          role="radiogroup"
          aria-label="Cómo paga"
          aria-invalid={Boolean(errors.payMode)}
        >
          {options.map((o) => (
            <PayModeOption
              key={o.mode}
              active={o.active}
              invalid={Boolean(errors.payMode)}
              title={o.title}
              description={o.description}
              onSelect={() => payment.choose(o.mode)}
            />
          ))}
        </div>
        {!payment.creditAllowed && (
          <p className="text-soft-foreground mt-1.5 text-xs">
            {payment.onlyCash
              ? toDeliver
                ? 'Tiene pagos atrasados: por ahora solo se registra si ya pagó.'
                : 'Tiene pagos atrasados: por ahora solo se le vende cobrando en el momento.'
              : 'Este cliente no tiene crédito autorizado: no se le ofrece crédito.'}
          </p>
        )}
      </Field>

      {payment.payMode === 'contado' && (
        <Field
          label={toDeliver ? '¿Cómo pagó?' : '¿Cómo se cobra?'}
          required
          error={errors.paymentMethod}
        >
          <ChoiceChips
            label={toDeliver ? 'Cómo pagó' : 'Cómo se cobra'}
            options={MONEY_OPTIONS}
            value={payment.cashMethod}
            invalid={Boolean(errors.paymentMethod)}
            onChange={payment.setCashMethod}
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
            al entregar. Mientras tanto queda en cuentas por cobrar y vence el día de la entrega.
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
