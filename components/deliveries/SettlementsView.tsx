'use client';

/**
 * Liquidaciones (tab de Entregas, con `entregas.despachar` o `caja.ver`) ·
 * M1 con tres indicadores, los adeudos de los repartidores y la lista de las
 * rutas del periodo (0033).
 *   · «En la calle»: lo que traen los repartidores de rutas sin liquidar
 *     (todavía no es de la caja).
 *   · «Faltantes»: lo que faltó en las liquidaciones del periodo.
 *   · «Adeudos»: lo que deben los repartidores (faltantes menos lo que han
 *     pagado en efectivo, por nómina o perdonado). «Registrar pago» con
 *     `entregas.despachar`.
 * Cada ruta lleva a su día en el Tablero, donde se hacen las cuentas o se
 * corrigen. El periodo (mes en curso por defecto) vive en la URL.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronRight, HandCoins, Receipt, TriangleAlert, Wallet, X } from 'lucide-react';

import { DebtPaymentModal, VoidDebtPaymentModal } from '@/components/deliveries/RouteMoneyModals';
import { EmptyState } from '@/components/patterns/EmptyState';
import {
  DETAIL_CARD_CLASS,
  DetailCard,
  DetailCardHeader,
  KpiTile,
} from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter, tableRowClass } from '@/components/shared/DetailPanel';
import { MonthPicker } from '@/components/shared/MonthPicker';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import {
  DEBT_PAYMENT_LABEL,
  dayLabel,
  ROUTE_STAGE_LABEL,
  type DebtEntry,
  type DriverDebt,
  type RouteSettlements,
  type SettlementRow,
} from '@/lib/deliveries/model';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const GRID =
  'grid-cols-[minmax(0,1fr)_112px] md:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,0.7fr))] xl:grid-cols-[minmax(0,1.5fr)_repeat(6,minmax(0,0.6fr))]';

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function SettlementsView({
  data,
  range,
  today,
  canDispatch,
}: {
  data: RouteSettlements;
  range: DateRangeValue;
  today: string;
  canDispatch: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [payTarget, setPayTarget] = React.useState<DriverDebt | null>(null);
  const [voidTarget, setVoidTarget] = React.useState<{ entry: DebtEntry; driver: string } | null>(
    null,
  );

  function setRange(next: DateRangeValue) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('desde');
    params.delete('hasta');
    params.delete('preset');
    if (next.preset === 'all_time') params.set('preset', 'all_time');
    else {
      params.set('desde', next.from);
      params.set('hasta', next.to);
    }
    params.set('tab', 'liquidaciones');
    router.replace(`${pathname}?${params.toString()}` as Route);
  }

  const onRoute = data.onRoute.reduce((sum, r) => sum + r.amount, 0);
  const settled = data.routes.filter((r) => r.settledAt);
  const short = settled.filter((r) => (r.difference ?? 0) < 0);
  const shortTotal = short.reduce((sum, r) => sum - (r.difference ?? 0), 0);
  const overTotal = settled
    .filter((r) => (r.difference ?? 0) > 0)
    .reduce((sum, r) => sum + (r.difference ?? 0), 0);
  const owing = data.debts.filter((d) => d.balance > 0);
  const owed = owing.reduce((sum, d) => sum + d.balance, 0);
  const expectedTotal = settled.reduce((sum, r) => sum + r.expected, 0);
  const countedTotal = settled.reduce((sum, r) => sum + (r.counted ?? 0), 0);

  return (
    <div className="animate-in fade-in-0 slide-in-from-bottom-1 space-y-4 duration-300 ease-out motion-reduce:animate-none">
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiTile
          label="En la calle"
          icon={Wallet}
          value={formatCurrency(onRoute)}
          detail={
            data.onRoute.length > 0
              ? `${plural(data.onRoute.length, 'ruta sin liquidar', 'rutas sin liquidar')} · entra a la caja al hacer cuentas`
              : 'Nadie trae efectivo de la empresa'
          }
        />
        <KpiTile
          label="Faltantes del periodo"
          icon={TriangleAlert}
          value={formatCurrency(shortTotal)}
          valueClassName={shortTotal > 0 ? 'text-destructive' : undefined}
          detail={
            short.length > 0 || overTotal > 0
              ? [
                  short.length > 0 && plural(short.length, 'liquidación', 'liquidaciones'),
                  overTotal > 0 && `sobrantes ${formatCurrency(overTotal)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Todas cuadraron'
          }
        />
        <KpiTile
          label="Adeudos de repartidores"
          icon={HandCoins}
          value={formatCurrency(owed)}
          valueClassName={owed > 0 ? 'text-destructive' : undefined}
          detail={
            owing.length > 0 ? plural(owing.length, 'repartidor', 'repartidores') : 'Nadie debe'
          }
        />
      </div>

      {data.onRoute.length > 0 && (
        <DetailCard>
          <DetailCardHeader
            title="En la calle"
            subtitle="Rutas que traen efectivo y no se han liquidado. Toca una para hacer cuentas."
          />
          <ul className="pb-1">
            {data.onRoute.map((r) => (
              <li key={r.routeId}>
                <Link
                  href={`/entregas?fecha=${r.date}&camioneta=${r.vehicle.id}` as Route}
                  className="hover:bg-row-hover focus-visible:shadow-focus flex items-center gap-3 px-5 py-2.5 text-sm transition-colors duration-150 outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="text-foreground block truncate font-semibold">
                      {r.vehicle.name} · {dayLabel(r.date, today)}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs tabular-nums">
                      {[
                        r.driver ?? 'Sin conductor',
                        r.float > 0 && `fondo ${formatCurrency(r.float)}`,
                        `cobrado ${formatCurrency(r.collected)}`,
                        r.spent > 0 && `gastos ${formatCurrency(r.spent)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="text-foreground shrink-0 font-semibold tabular-nums">
                    {formatCurrency(r.amount)}
                  </span>
                  <ChevronRight
                    className="text-muted-foreground size-4 shrink-0"
                    strokeWidth={1.5}
                  />
                </Link>
              </li>
            ))}
          </ul>
        </DetailCard>
      )}

      {data.debts.length > 0 && (
        <DetailCard>
          <DetailCardHeader
            title="Adeudos de repartidores"
            subtitle="Faltantes de sus liquidaciones menos lo que han pagado."
          />
          <ul className="divide-border-subtle divide-y pb-1">
            {data.debts.map((d) => (
              <DebtRow
                key={d.driver.id}
                debt={d}
                canDispatch={canDispatch}
                onPay={() => setPayTarget(d)}
                onVoid={(entry) => setVoidTarget({ entry, driver: d.driver.name })}
              />
            ))}
          </ul>
        </DetailCard>
      )}

      <section className={cn(DETAIL_CARD_CLASS, 'flex flex-col overflow-hidden')}>
        <TableToolbar
          title="Liquidaciones"
          controls={<MonthPicker value={range} onChange={setRange} className="h-9" />}
          hint="Lo que entregó cada repartidor contra lo que debía entregar: fondo + cobrado en efectivo − gastos."
        />
        <div className={cn(TABLE_HEAD_CLASS, GRID)}>
          <span className="h-5 leading-5">Ruta</span>
          <span className="hidden h-5 text-right leading-5 xl:block">Fondo</span>
          <span className="hidden h-5 text-right leading-5 xl:block">Cobrado</span>
          <span className="hidden h-5 text-right leading-5 xl:block">Gastos</span>
          <span className="hidden h-5 text-right leading-5 md:block">Debe entregar</span>
          <span className="hidden h-5 text-right leading-5 md:block">Entregó</span>
          <span className="h-5 text-right leading-5">Diferencia</span>
        </div>
        {data.routes.length === 0 ? (
          <EmptyState
            className="min-h-[260px]"
            icon={<Receipt size={24} strokeWidth={1.5} />}
            title="Sin rutas en este periodo"
            description="Las rutas que salen a repartir aparecen aquí con su liquidación."
          />
        ) : (
          data.routes.map((r, i) => (
            <SettlementLine key={r.id} row={r} zebra={i % 2 === 1} today={today} />
          ))
        )}
        {settled.length > 0 && (
          <TableFooter>
            <span>{plural(settled.length, 'ruta liquidada', 'rutas liquidadas')}</span>
            <span className="tabular-nums">
              Debían entregar {formatCurrency(expectedTotal)} · entregaron{' '}
              {formatCurrency(countedTotal)}
            </span>
          </TableFooter>
        )}
      </section>

      <DebtPaymentModal
        debt={payTarget}
        onOpenChange={(open) => !open && setPayTarget(null)}
        onDone={() => router.refresh()}
      />
      <VoidDebtPaymentModal
        entry={voidTarget?.entry ?? null}
        driverName={voidTarget?.driver ?? ''}
        onOpenChange={(open) => !open && setVoidTarget(null)}
        onDone={() => router.refresh()}
      />
    </div>
  );
}

function SettlementLine({
  row: r,
  zebra,
  today,
}: {
  row: SettlementRow;
  zebra: boolean;
  today: string;
}) {
  const pending = !r.settledAt;
  const stage = pending
    ? r.status === 'terminada'
      ? 'terminada'
      : r.status === 'en_ruta'
        ? 'en_ruta'
        : 'sin_salir'
    : 'liquidada';
  const diff = r.difference ?? 0;
  return (
    <Link
      href={`/entregas?fecha=${r.date}&camioneta=${r.vehicle.id}` as Route}
      className={cn('w-full', tableRowClass(false, zebra), GRID)}
    >
      <span className="flex min-w-0 items-center gap-3">
        {r.driver ? (
          <UserAvatar user={{ id: r.driver.id, fullName: r.driver.name }} size={32} />
        ) : (
          <span className="bg-muted size-8 shrink-0 rounded-full" aria-hidden />
        )}
        <span className="min-w-0">
          <span className="text-foreground block truncate text-sm font-semibold">
            {r.vehicle.name} · {dayLabel(r.date, today)}
          </span>
          <span className="text-muted-foreground block truncate text-xs tabular-nums">
            {r.driver?.name ?? 'Sin conductor'}
            {pending
              ? ` · ${ROUTE_STAGE_LABEL[stage]}`
              : r.settledBy && ` · liquidó ${r.settledBy}`}
            {r.otherMethods > 0 && ` · ${formatCurrency(r.otherMethods)} al banco`}
            {r.notes && ` · ${r.notes}`}
          </span>
        </span>
      </span>
      <span className="text-soft-foreground hidden text-right text-sm tabular-nums xl:block">
        {r.float > 0 ? formatCurrency(r.float) : '—'}
      </span>
      <span className="text-soft-foreground hidden text-right text-sm tabular-nums xl:block">
        {formatCurrency(r.collected)}
      </span>
      <span className="text-soft-foreground hidden text-right text-sm tabular-nums xl:block">
        {r.spent > 0 ? `−${formatCurrency(r.spent)}` : '—'}
      </span>
      <span className="text-foreground hidden text-right text-sm tabular-nums md:block">
        {formatCurrency(r.expected)}
      </span>
      <span className="text-foreground hidden text-right text-sm tabular-nums md:block">
        {r.counted === null ? '—' : formatCurrency(r.counted)}
      </span>
      <span
        className={cn(
          'text-right text-sm font-semibold tabular-nums',
          pending
            ? 'text-muted-foreground font-normal'
            : diff < 0
              ? 'text-destructive'
              : 'text-foreground',
        )}
      >
        {pending
          ? 'Por liquidar'
          : diff === 0
            ? 'Cuadró'
            : `${diff > 0 ? '+' : '−'}${formatCurrency(Math.abs(diff))}`}
      </span>
    </Link>
  );
}

function DebtRow({
  debt,
  canDispatch,
  onPay,
  onVoid,
}: {
  debt: DriverDebt;
  canDispatch: boolean;
  onPay: () => void;
  onVoid: (entry: DebtEntry) => void;
}) {
  return (
    <li className="px-5 py-3">
      <Collapsible>
        <div className="flex items-center gap-3">
          <UserAvatar user={{ id: debt.driver.id, fullName: debt.driver.name }} size={32} />
          <div className="min-w-0 flex-1">
            <p className="text-foreground truncate text-sm font-semibold">{debt.driver.name}</p>
            <p
              className={cn(
                'text-xs tabular-nums',
                debt.balance > 0 ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {debt.balance > 0
                ? `Debe ${formatCurrency(debt.balance)}`
                : debt.balance < 0
                  ? `A su favor ${formatCurrency(-debt.balance)}`
                  : 'No debe nada'}
            </p>
          </div>
          {canDispatch && debt.balance > 0 && (
            <Button variant="outline" size="sm" onClick={onPay}>
              Registrar pago
            </Button>
          )}
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="group">
              <ChevronRight
                className="size-4 transition-transform duration-200 group-data-[state=open]:rotate-90"
                strokeWidth={1.5}
              />
              <span className="hidden sm:inline">Movimientos</span>
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
          <ul className="border-border-subtle divide-border-subtle mt-3 divide-y rounded-lg border text-sm">
            {debt.entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate">
                    {e.kind === 'faltante'
                      ? `Faltante${e.route ? ` · ${e.route.vehicle} · ${formatDate(e.route.date)}` : ''}`
                      : `Pagó · ${e.method ? DEBT_PAYMENT_LABEL[e.method] : 'pago'}`}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {formatDateTime(e.createdAt)}
                    {e.by && ` · ${e.by}`}
                    {e.notes && ` · ${e.notes}`}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 font-semibold tabular-nums',
                    e.kind === 'faltante' ? 'text-destructive' : 'text-foreground',
                  )}
                >
                  {e.kind === 'faltante' ? '+' : '−'}
                  {formatCurrency(e.amount)}
                </span>
                {canDispatch && e.kind === 'pago' && !e.locked && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Quitar este pago"
                    onClick={() => onVoid(e)}
                  >
                    <X className="size-4" strokeWidth={1.5} />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
