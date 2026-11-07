'use client';

/**
 * Corte de hoy (tab de Caja) · M5 compacto: la card del corte con los totales
 * en vivo de lo que todavía no entra a ningún corte (ventas y abonos en
 * efectivo, otros ingresos, egresos en efectivo → efectivo esperado), caja
 * inicial propuesta y editable, efectivo contado y diferencia (coral si
 * falta); tiles informativos de transferencias y tarjeta y del último corte;
 * abajo, la lista densa de movimientos de efectivo para cuadrar. Desde la
 * 0033 el efectivo de una ruta entra al hacer cuentas con el repartidor: la
 * línea «Rutas» suma los fondos que salen y regresan, las diferencias de las
 * liquidaciones y los pagos de faltantes, y «En la calle» dice lo que traen
 * los repartidores (todavía no es de la caja). Pensado para
 * cerrarse desde el celular: controles grandes y una sola primaria. Si hoy ya
 * se cerró, la misma card muestra lo acumulado para el siguiente corte.
 */

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  CreditCard,
  Landmark,
  Truck,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  DenseList,
  DenseRow,
  DetailCard,
  DetailCardHeader,
  IconCircle,
  KpiTile,
} from '@/components/shared/DetailCard';
import {
  CHIP_ACTIVE,
  CHIP_CLASS,
  CHIP_IDLE,
  CONTROL_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { closeCashDayAction } from '@/lib/cash/actions';
import { expectedCash, routeCashTotal, type CashPreview } from '@/lib/cash/model';
import { roundMoney } from '@/lib/finance/money';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const FORM_ID = 'cash-cut-form';

function dateLabel(iso: string, today: string): string {
  return iso === today ? `Hoy · ${formatDate(iso)}` : `Ayer · ${formatDate(iso)}`;
}

export function CashCutView({ preview, canClose }: { preview: CashPreview; canClose: boolean }) {
  const router = useRouter();
  const closedToday = preview.dates.length === 0;
  const [date, setDate] = React.useState(preview.dates[0] ?? preview.today);
  const [opening, setOpening] = React.useState(String(preview.openingCash));
  const [counted, setCounted] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [pending, setPending] = React.useState(false);
  const countedId = React.useId();
  const openingId = React.useId();
  const notesId = React.useId();

  const routeCash = routeCashTotal(preview);
  const routeHint = [
    preview.routeFloats !== 0 &&
      `fondos ${preview.routeFloats < 0 ? '−' : '+'}${formatCurrency(Math.abs(preview.routeFloats))}`,
    preview.routeDifferences !== 0 &&
      `${preview.routeDifferences < 0 ? 'faltantes −' : 'sobrantes +'}${formatCurrency(Math.abs(preview.routeDifferences))}`,
    preview.debtPayments !== 0 && `pagos de faltantes +${formatCurrency(preview.debtPayments)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const onRoute = preview.onRoute.reduce((sum, r) => sum + r.amount, 0);

  const openingValue = Number(opening);
  const expected = expectedCash(Number.isFinite(openingValue) ? openingValue : 0, preview);
  const countedValue = counted === '' ? null : Number(counted);
  const difference =
    countedValue !== null && Number.isFinite(countedValue)
      ? roundMoney(countedValue - expected)
      : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!Number.isFinite(openingValue) || openingValue < 0) {
      next.openingCash = 'Escribe la caja inicial (0 o más)';
    }
    if (countedValue === null || !Number.isFinite(countedValue) || countedValue < 0) {
      next.countedCash = 'Cuenta el efectivo y escribe cuánto hay';
    }
    if (next.openingCash || next.countedCash) {
      setErrors(next);
      return;
    }
    setPending(true);
    setAlert({ status: 'success' });
    const res = await closeCashDayAction({
      date,
      openingCash: opening,
      countedCash: counted,
      notes,
    });
    setPending(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    const diff = res.data.difference;
    toast.success(
      diff === 0
        ? `Corte ${res.data.folio} cerrado · cuadra al centavo`
        : diff < 0
          ? `Corte ${res.data.folio} cerrado · faltan ${formatCurrency(-diff)}`
          : `Corte ${res.data.folio} cerrado · sobran ${formatCurrency(diff)}`,
    );
    router.replace(`/caja?tab=historial&ver=${res.data.id}` as Route);
    router.refresh();
  }

  const sinceLabel = preview.last
    ? `Desde el corte ${preview.last.folio} del ${formatDate(preview.last.date)}`
    : 'Todo lo registrado hasta ahora';

  return (
    <div className="animate-in fade-in-0 slide-in-from-bottom-1 space-y-4 duration-300 ease-out motion-reduce:animate-none">
      <div className="grid gap-4 lg:grid-cols-12">
        <DetailCard className="lg:col-span-7">
          <DetailCardHeader
            title={closedToday ? 'Acumulado para el siguiente corte' : 'Corte de hoy'}
            subtitle={
              closedToday
                ? `Hoy ya se cerró el corte ${preview.last?.folio ?? ''}. Lo que se registre ahora entra al siguiente.`
                : `${sinceLabel} · en vivo`
            }
            action={
              !closedToday && preview.dates.length > 1 ? (
                <div
                  className="flex flex-wrap gap-1.5"
                  role="radiogroup"
                  aria-label="Fecha del corte"
                >
                  {preview.dates.map((d) => {
                    const active = d === date;
                    return (
                      <button
                        key={d}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDate(d)}
                        className={cn(
                          CHIP_CLASS,
                          'h-8 px-2.5 text-xs',
                          active ? CHIP_ACTIVE : CHIP_IDLE,
                        )}
                      >
                        {dateLabel(d, preview.today)}
                      </button>
                    );
                  })}
                </div>
              ) : undefined
            }
          />

          <form id={FORM_ID} onSubmit={submit} noValidate className="p-5">
            <dl className="divide-border-subtle border-border-subtle divide-y rounded-lg border text-sm">
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <dt className="text-text-secondary">
                  <Label htmlFor={openingId} className="text-sm font-normal">
                    Caja inicial
                  </Label>
                  {preview.last && (
                    <span className="text-text-tertiary block text-xs">
                      Efectivo contado en el corte anterior; edítala si cambió.
                    </span>
                  )}
                </dt>
                <dd>
                  {closedToday ? (
                    <span className="text-text-primary font-semibold tabular-nums">
                      {formatCurrency(preview.openingCash)}
                    </span>
                  ) : (
                    <Input
                      id={openingId}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={opening}
                      onChange={(e) => {
                        setOpening(e.target.value);
                        setErrors((x) => ({ ...x, openingCash: undefined }));
                      }}
                      aria-invalid={Boolean(errors.openingCash)}
                      className="bg-bg-base h-10 w-32 text-right tabular-nums sm:w-36"
                    />
                  )}
                </dd>
              </div>
              {errors.openingCash && (
                <p className="text-danger-text px-3.5 py-1.5 text-xs" role="alert">
                  {errors.openingCash}
                </p>
              )}
              <Row label="Ventas y abonos en efectivo" value={preview.cashSales} sign="+" />
              <Row label="Otros ingresos en efectivo" value={preview.otherIncome} sign="+" />
              <Row
                label="Egresos en efectivo"
                hint="Compras, gastos y devoluciones a clientes"
                value={preview.cashExpenses}
                sign="−"
              />
              {routeCash !== 0 || routeHint ? (
                <Row
                  label="Rutas"
                  hint={routeHint || 'Fondos, faltantes y sobrantes de las liquidaciones'}
                  value={Math.abs(routeCash)}
                  sign={routeCash < 0 ? '−' : '+'}
                />
              ) : null}
              <div className="bg-bg-base flex items-center justify-between gap-3 px-3.5 py-3">
                <dt className="text-text-primary font-semibold">Efectivo esperado</dt>
                <dd className="text-text-primary text-lg font-semibold tabular-nums">
                  {formatCurrency(expected)}
                </dd>
              </div>
              {!closedToday && (
                <>
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-text-secondary">
                      <Label htmlFor={countedId} className="text-sm font-normal">
                        Efectivo contado
                        <span className="text-brand-text ml-0.5">*</span>
                      </Label>
                    </dt>
                    <dd>
                      <Input
                        id={countedId}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        value={counted}
                        onChange={(e) => {
                          setCounted(e.target.value);
                          setErrors((x) => ({ ...x, countedCash: undefined }));
                        }}
                        aria-invalid={Boolean(errors.countedCash)}
                        className={cn(
                          CONTROL_CLASS,
                          'bg-bg-base w-32 text-right tabular-nums sm:w-36',
                        )}
                      />
                    </dd>
                  </div>
                  {errors.countedCash && (
                    <p className="text-danger-text px-3.5 py-1.5 text-xs" role="alert">
                      {errors.countedCash}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                    <dt className="text-text-primary font-semibold">Diferencia</dt>
                    <dd
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        difference === null
                          ? 'text-text-disabled'
                          : difference < 0
                            ? 'text-danger-text'
                            : 'text-text-primary',
                      )}
                    >
                      {difference === null
                        ? '—'
                        : difference === 0
                          ? 'Cuadra'
                          : `${difference > 0 ? '+' : '−'}${formatCurrency(Math.abs(difference))}`}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            {!closedToday && canClose && (
              <div className="mt-4 space-y-1">
                <Label htmlFor={notesId} className="text-text-secondary text-xs">
                  Notas
                </Label>
                <Textarea
                  id={notesId}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Faltaron $30, se repuso de la caja chica"
                  className="bg-bg-base min-h-16"
                />
              </div>
            )}

            <div className="mt-4">
              <ActionErrorAlert state={alert} />
            </div>
          </form>

          {!closedToday && canClose && (
            <div className="border-border-subtle bg-bg-base/60 flex items-center justify-between gap-3 border-t px-5 py-3">
              <span className="text-text-tertiary text-[13px]">
                {date === preview.today
                  ? 'Cierra con la fecha de hoy.'
                  : `Cierra con fecha del ${formatDate(date)}.`}{' '}
                Lo que se registre después entra al siguiente corte.
              </span>
              <Button type="submit" form={FORM_ID} disabled={pending} className="shrink-0">
                {pending ? 'Cerrando…' : 'Cerrar corte'}
              </Button>
            </div>
          )}
        </DetailCard>

        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1 lg:content-start">
          <KpiTile
            label="Transferencias"
            icon={Landmark}
            value={formatCurrency(preview.transferSales)}
            detail="Ventas y abonos por transferencia · no entran a la caja"
          />
          <KpiTile
            label="Tarjeta"
            icon={CreditCard}
            value={formatCurrency(preview.cardSales)}
            detail="Ventas y abonos con tarjeta · no entran a la caja"
          />
          {preview.onRoute.length > 0 && (
            <KpiTile
              label="En la calle"
              icon={Truck}
              value={formatCurrency(onRoute)}
              detail={
                <>
                  {preview.onRoute
                    .map((r) => `${r.vehicle.name}${r.driver ? ` · ${r.driver}` : ''}`)
                    .join(', ')}{' '}
                  · entra a la caja al hacer cuentas.{' '}
                  <Link
                    href="/entregas?tab=liquidaciones"
                    className="text-link focus-visible:shadow-focus rounded-sm underline underline-offset-2 outline-none"
                  >
                    Ver liquidaciones
                  </Link>
                </>
              }
            />
          )}
          {preview.last ? (
            <KpiTile
              label={`Último corte · ${preview.last.folio}`}
              icon={Wallet}
              value={formatCurrency(preview.last.countedCash)}
              valueClassName={preview.last.difference < 0 ? 'text-danger-text' : undefined}
              detail={`${formatDate(preview.last.date)} · ${
                preview.last.difference === 0
                  ? 'cuadró'
                  : preview.last.difference < 0
                    ? `faltaron ${formatCurrency(-preview.last.difference)}`
                    : `sobraron ${formatCurrency(preview.last.difference)}`
              }`}
              className="sm:col-span-2 lg:col-span-1"
            />
          ) : (
            <KpiTile
              label="Último corte"
              icon={Wallet}
              value="—"
              detail="Todavía no hay cortes: el primero toma todo lo registrado."
              className="sm:col-span-2 lg:col-span-1"
            />
          )}
        </div>
      </div>

      <DetailCard>
        <DetailCardHeader
          title="Movimientos de efectivo"
          subtitle={
            preview.movements.length === 0
              ? 'Todavía no hay entradas ni salidas de efectivo para este corte.'
              : `${preview.movements.length} ${preview.movements.length === 1 ? 'movimiento' : 'movimientos'} · más recientes primero`
          }
        />
        {preview.movements.length === 0 ? (
          <div className="text-text-tertiary flex items-center gap-2 p-5 text-sm">
            <IconCircle icon={CheckCircle2} tone="neutral" />
            Nada que cuadrar por ahora.
          </div>
        ) : (
          <DenseList className="pb-1">
            {preview.movements.map((m) => (
              <DenseRow
                key={`${m.kind}-${m.id}`}
                lead={
                  <IconCircle
                    icon={m.kind === 'income' ? TrendingUp : TrendingDown}
                    tone={m.kind === 'income' ? 'success' : 'danger'}
                  />
                }
                title={m.concept}
                sub={
                  <>
                    {m.category} · {formatDateTime(m.createdAt)}
                    {m.user && ` · ${m.user}`}
                  </>
                }
                right={
                  <span
                    className={cn(
                      'text-sm font-semibold tabular-nums',
                      m.kind === 'income' ? 'text-text-primary' : 'text-danger-text',
                    )}
                  >
                    {m.kind === 'income' ? '+' : '−'}
                    {formatCurrency(m.amount)}
                  </span>
                }
              />
            ))}
          </DenseList>
        )}
      </DetailCard>
    </div>
  );
}

function Row({
  label,
  hint,
  value,
  sign,
}: {
  label: string;
  hint?: string;
  value: number;
  sign: '+' | '−';
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <dt className="text-text-secondary">
        {label}
        {hint && <span className="text-text-tertiary block text-xs">{hint}</span>}
      </dt>
      <dd className="text-text-primary shrink-0 font-semibold whitespace-nowrap tabular-nums">
        {sign}
        {formatCurrency(value)}
      </dd>
    </div>
  );
}
