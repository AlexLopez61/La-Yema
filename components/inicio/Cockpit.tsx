'use client';

/**
 * Inicio · M5 cockpit: accesos rápidos (una sola primaria, «Nueva nota»),
 * fila de `KpiTile` del día y del mes, «Posición del mes» con `Meter`,
 * «Por cerrar» (pendientes derivados con deep link) y «Últimas ventas» en
 * lista densa. Cada bloque llega del servidor SOLO si el rol lo puede ver
 * (`dashboard_summary`): utilidad, ingresos, egresos y cuentas por cobrar
 * exigen `reportes.ver_finanzas`; lo que no llega no se renderiza. Sin
 * ningún bloque, la página conserva la rejilla de módulos.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Boxes,
  CircleAlert,
  CircleCheck,
  HandCoins,
  PackageMinus,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { ModuleGrid } from '@/components/inicio/ModuleGrid';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  DenseList,
  DenseRow,
  DetailCard,
  DetailCardHeader,
  IconCircle,
  KpiTile,
  Meter,
} from '@/components/shared/DetailCard';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import type { PermissionKey } from '@/lib/permissions';
import { unitLabel } from '@/lib/products/model';
import { SALE_PAYMENT_METHOD_LABEL } from '@/lib/quotes/model';
import type { DashboardSummary } from '@/lib/reports/model';
import { SALE_PAYMENT_STATUS_LABEL, SALE_PAYMENT_STATUS_TONE } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

type QuickAction = {
  href: Route;
  label: string;
  icon: LucideIcon;
  /** Basta uno. */
  permission: PermissionKey | PermissionKey[];
};

/** Ancho fijo: el alto lo marca el contenido, no se estiran a la columna. */
const KPI_TILE_CLASS = 'w-64 max-w-full';

const QUICK_ACTIONS: QuickAction[] = [
  {
    href: '/ventas/nueva' as Route,
    label: 'Nueva nota',
    icon: Plus,
    permission: ['ventas.crear', 'cotizaciones.crear'],
  },
  {
    href: '/clientes?nuevo=1' as Route,
    label: 'Registrar cliente',
    icon: UserPlus,
    permission: 'clientes.crear',
  },
  {
    href: '/cuentas-por-cobrar' as Route,
    label: 'Registrar pago',
    icon: HandCoins,
    permission: 'cobranza.registrar_abono',
  },
  {
    href: '/compras/nueva' as Route,
    label: 'Registrar compra',
    icon: ShoppingBag,
    permission: 'compras.registrar',
  },
  { href: '/caja' as Route, label: 'Corte de caja', icon: Wallet, permission: 'caja.corte' },
];

type Pending = {
  key: string;
  icon: LucideIcon;
  tone: 'danger' | 'warning' | 'info';
  title: string;
  sub: string;
  href: Route;
  right?: string;
};

const count = (n: number, one: string, many: string) =>
  `${formatNumber(n)} ${n === 1 ? one : many}`;

export function Cockpit({ summary }: { summary: DashboardSummary }) {
  const router = useRouter();
  const permissions = usePermissions();
  const { sales, finance, inventory, cash } = summary;
  const actions = QUICK_ACTIONS.filter((a) =>
    (Array.isArray(a.permission) ? a.permission : [a.permission]).some((k) => permissions.has(k)),
  );
  // La primaria es la primera acción disponible (normalmente «Nueva nota»).
  const hasBlocks = Boolean(sales || finance || inventory || cash);

  const pending: Pending[] = [];
  if (finance && finance.overdueSales > 0) {
    pending.push({
      key: 'overdue',
      icon: CircleAlert,
      tone: 'danger',
      title: `${count(finance.overdueSales, 'venta vencida', 'ventas vencidas')} por cobrar`,
      sub: 'Llama al cliente o registra su abono',
      href: '/cuentas-por-cobrar?vista=vencidas' as Route,
      right: formatCurrency(finance.receivableOverdue),
    });
  }
  if (inventory && inventory.low.length > 0) {
    const first = inventory.low[0]!;
    pending.push({
      key: 'low',
      icon: PackageMinus,
      tone: 'warning',
      title: `${count(inventory.low.length, 'producto', 'productos')} con bajo inventario`,
      sub:
        inventory.low.length === 1
          ? `${first.name}: quedan ${formatNumber(first.qty)} ${unitLabel(first.unit, first.qty)} (mínimo ${formatNumber(first.minStock)})`
          : inventory.low.map((l) => l.name).join(' · '),
      href: '/inventario' as Route,
    });
  }
  if (cash && !cash.closedToday) {
    pending.push({
      key: 'cut',
      icon: Wallet,
      tone: 'info',
      title: 'El corte de hoy sigue abierto',
      sub: cash.lastDate
        ? `Último corte: ${formatDate(cash.lastDate)}`
        : 'Todavía no se ha cerrado ningún corte',
      href: '/caja' as Route,
    });
  }

  // Solo afirma lo que este rol puede ver.
  const clear = [
    finance && 'sin ventas vencidas',
    inventory && 'inventario por encima de su mínimo',
    cash && 'corte de hoy cerrado',
  ].filter((x): x is string => Boolean(x));
  const allClear = clear.length ? `${clear.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : '';
  // Con dos cards arriba (o ninguna), «Últimas ventas» ocupa el ancho completo.
  const cardsAbove = Number(Boolean(finance)) + Number(Boolean(finance || inventory || cash));
  const mainUnit = inventory?.units[0];
  const flowMax = finance ? Math.max(finance.incomeMonth, finance.expenseMonth, 1) : 1;

  return (
    <div className="grid gap-4">
      {actions.length > 0 && (
        <nav aria-label="Accesos rápidos" className="flex flex-wrap items-center gap-2">
          {actions.map((a, i) => (
            <Button key={a.href} size="sm" variant={i === 0 ? 'default' : 'outline'} asChild>
              <Link href={a.href}>
                <a.icon className="size-3.5" strokeWidth={1.5} />
                {a.label}
              </Link>
            </Button>
          ))}
        </nav>
      )}

      {!hasBlocks ? (
        <section aria-labelledby="inicio-modulos">
          <div className="mb-4">
            <h2 id="inicio-modulos" className="text-text-primary text-sm font-semibold">
              Módulos
            </h2>
            <p className="text-text-tertiary mt-0.5 text-xs">Entra a cada área del sistema.</p>
          </div>
          <ModuleGrid />
        </section>
      ) : (
        <>
          <div className="flex flex-wrap gap-4">
            {sales && (
              <>
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Ventas de hoy"
                  icon={ShoppingCart}
                  value={formatCurrency(sales.todayTotal)}
                  detail={count(sales.todayCount, 'venta', 'ventas')}
                />
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Ventas del mes"
                  icon={Receipt}
                  value={formatCurrency(sales.monthTotal)}
                  detail={count(sales.monthCount, 'venta', 'ventas')}
                />
              </>
            )}
            {finance && (
              <>
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Utilidad estimada del mes"
                  icon={finance.profitMonth < 0 ? TrendingDown : TrendingUp}
                  value={formatCurrency(finance.profitMonth)}
                  valueClassName={finance.profitMonth < 0 ? 'text-danger-text' : undefined}
                  detail="Ingresos − egresos del mes"
                />
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Por cobrar"
                  icon={HandCoins}
                  value={formatCurrency(finance.receivableTotal)}
                  detail={count(
                    finance.customersWithDebt,
                    'cliente con adeudo',
                    'clientes con adeudo',
                  )}
                />
              </>
            )}
            {inventory && (
              <>
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Inventario"
                  icon={Boxes}
                  value={mainUnit ? formatNumber(mainUnit.qty) : '0'}
                  detail={
                    mainUnit
                      ? `${unitLabel(mainUnit.unit, mainUnit.qty)} en ${count(mainUnit.products, 'producto', 'productos')}${
                          inventory.units.length > 1
                            ? ` · y ${inventory.units
                                .slice(1)
                                .map((u) => `${formatNumber(u.qty)} ${unitLabel(u.unit, u.qty)}`)
                                .join(', ')}`
                            : ''
                        }`
                      : 'Sin existencia en ningún almacén'
                  }
                />
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Bajo inventario"
                  icon={PackageMinus}
                  value={formatNumber(inventory.low.length)}
                  valueClassName={inventory.low.length > 0 ? 'text-warning-text' : undefined}
                  detail={
                    inventory.low.length > 0
                      ? inventory.low.map((l) => l.name).join(' · ')
                      : 'Todo por encima de su mínimo'
                  }
                />
              </>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {finance && (
              <DetailCard>
                <DetailCardHeader
                  title="Posición del mes"
                  subtitle="Lo que ha entrado y salido, y lo que falta por cobrar"
                  href={
                    permissions.has('reportes.ver')
                      ? ('/reportes?tab=ingresos-egresos' as Route)
                      : undefined
                  }
                  linkLabel="Ver reporte"
                />
                <div className="space-y-4 p-5">
                  <Meter
                    label="Ingresos"
                    value={formatCurrency(finance.incomeMonth)}
                    pct={(finance.incomeMonth / flowMax) * 100}
                    tone="success"
                    sub={`Hoy ${formatCurrency(finance.incomeToday)} · cobros de ventas, abonos y otros ingresos`}
                  />
                  <Meter
                    label="Egresos"
                    value={formatCurrency(finance.expenseMonth)}
                    pct={(finance.expenseMonth / flowMax) * 100}
                    tone="danger"
                    sub={`Hoy ${formatCurrency(finance.expenseToday)} · compras, gastos, merma y devoluciones`}
                  />
                  <Meter
                    label="Por cobrar vencido"
                    value={formatCurrency(finance.receivableOverdue)}
                    pct={
                      finance.receivableTotal > 0
                        ? (finance.receivableOverdue / finance.receivableTotal) * 100
                        : 0
                    }
                    tone={finance.receivableOverdue > 0 ? 'danger' : 'neutral'}
                    sub={
                      finance.receivableTotal > 0
                        ? `${Math.round((finance.receivableOverdue / finance.receivableTotal) * 100)} % de los ${formatCurrency(finance.receivableTotal)} por cobrar`
                        : 'No hay ventas a crédito con saldo'
                    }
                    onClick={() => router.push('/cuentas-por-cobrar' as Route)}
                    ariaLabel="Ver cuentas por cobrar"
                  />
                </div>
              </DetailCard>
            )}

            {(finance || inventory || cash) && (
              <DetailCard>
                <DetailCardHeader
                  title="Por cerrar"
                  subtitle={
                    pending.length === 0
                      ? 'Nada pendiente por ahora'
                      : count(pending.length, 'pendiente', 'pendientes')
                  }
                />
                {pending.length === 0 ? (
                  <div className="text-text-tertiary flex items-center gap-2.5 p-5 text-sm">
                    <IconCircle icon={CircleCheck} tone="success" />
                    {allClear}
                  </div>
                ) : (
                  <DenseList className="pb-1">
                    {pending.map((p) => (
                      <DenseRow
                        key={p.key}
                        lead={<IconCircle icon={p.icon} tone={p.tone} />}
                        title={p.title}
                        sub={p.sub}
                        href={p.href}
                        right={
                          p.right && (
                            <span className="text-danger-text text-sm font-medium tabular-nums">
                              {p.right}
                            </span>
                          )
                        }
                      />
                    ))}
                  </DenseList>
                )}
              </DetailCard>
            )}

            {sales && (
              <DetailCard className={cn(cardsAbove !== 1 && 'lg:col-span-2')}>
                <DetailCardHeader
                  title="Últimas ventas"
                  subtitle="Las más recientes, de cualquier fecha"
                  href={
                    permissions.has('ventas.ver') ? ('/pedidos?vista=todos' as Route) : undefined
                  }
                  linkLabel="Ver pedidos"
                />
                {sales.latest.length === 0 ? (
                  <p className="text-text-tertiary p-5 text-sm">
                    Todavía no hay ventas registradas.
                  </p>
                ) : (
                  <DenseList className="pb-1">
                    {sales.latest.map((s) => {
                      const cancelled = s.status === 'cancelada';
                      return (
                        <DenseRow
                          key={s.id}
                          lead={
                            <IconCircle
                              icon={Receipt}
                              tone={
                                cancelled ? 'neutral' : SALE_PAYMENT_STATUS_TONE[s.paymentStatus]
                              }
                            />
                          }
                          title={s.customer}
                          sub={
                            <>
                              <span className="font-mono">{s.folio}</span> · {formatDate(s.date)} ·{' '}
                              {SALE_PAYMENT_METHOD_LABEL[s.paymentMethod].toLowerCase()} ·{' '}
                              {cancelled
                                ? 'cancelada'
                                : SALE_PAYMENT_STATUS_LABEL[s.paymentStatus].toLowerCase()}
                            </>
                          }
                          href={
                            permissions.has('ventas.ver')
                              ? (`/pedidos?ver=${s.id}` as Route)
                              : undefined
                          }
                          right={
                            <span
                              className={cn(
                                'text-sm font-medium tabular-nums',
                                cancelled ? 'text-text-tertiary line-through' : 'text-text-primary',
                              )}
                            >
                              {formatCurrency(s.total)}
                            </span>
                          }
                        />
                      );
                    })}
                  </DenseList>
                )}
              </DetailCard>
            )}
          </div>
        </>
      )}
    </div>
  );
}
