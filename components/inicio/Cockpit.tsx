'use client';

/**
 * Inicio · M5 cockpit: accesos rápidos (una sola primaria, «Nuevo pedido»),
 * fila de `KpiTile` del día y del mes, «Posición del mes» con `Meter`,
 * «Por cerrar» (pendientes derivados con deep link), «Últimas ventas» y
 * «Últimas compras» en lista densa. Cada bloque llega del servidor SOLO si el
 * rol lo puede ver (`dashboard_summary`): utilidad, ingresos, egresos y cuentas
 * por cobrar exigen `reportes.ver_finanzas`, y las compras `compras.ver` (el
 * Inicio del Encargado de compras es ese bloque más el inventario); lo que no
 * llega no se renderiza. Sin ningún bloque, la página conserva la rejilla de
 * módulos.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Boxes,
  CircleAlert,
  CircleCheck,
  ClipboardPen,
  FilePen,
  HandCoins,
  PackageMinus,
  Receipt,
  ReceiptText,
  ShoppingBag,
  ShoppingCart,
  Tags,
  TrendingDown,
  TrendingUp,
  Truck,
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
import { quickActionsFor } from '@/lib/navigation';
import { PORTAL_STAGE_LABEL } from '@/lib/portal/model';
import { unitLabel } from '@/lib/products/model';
import { SALE_PAYMENT_METHOD_LABEL } from '@/lib/quotes/model';
import type { InvoiceSummary } from '@/lib/invoices/model';
import type { DashboardSummary } from '@/lib/reports/model';
import { SALE_PAYMENT_STATUS_LABEL, SALE_PAYMENT_STATUS_TONE } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

/**
 * En escritorio el alto lo marca el contenido y el tile no se estira a la
 * columna; en celular van en rejilla de dos, así los seis caben en tres filas
 * en vez de en una columna de 900 px.
 */
const KPI_TILE_CLASS = 'max-w-full md:w-64';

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

export function Cockpit({
  summary,
  invoices = null,
}: {
  summary: DashboardSummary;
  /** Facturas (0035): solo con `facturas.ver`. */
  invoices?: InvoiceSummary | null;
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const { sales, finance, inventory, cash, purchases, seller } = summary;
  // En celular estas mismas acciones son la hoja del «+» de `MobileTabBar`:
  // aquí la fila se esconde para no duplicar la primaria (y el azul).
  const actions = quickActionsFor(permissions);
  // La primaria es la primera acción disponible (normalmente «Nuevo pedido»).
  const hasBlocks = Boolean(
    sales || finance || inventory || cash || purchases || seller || invoices,
  );
  // Quien ajusta precios es quien puede cerrar un costo pendiente.
  const canAdjustPrices = permissions.has('precios.editar');
  // Quien confirma ventas es quien atiende los pedidos que el cliente ya aceptó.
  const canConfirm = permissions.has('ventas.crear');

  const pending: Pending[] = [];
  if (sales && sales.pendingOrders > 0 && canConfirm) {
    pending.push({
      key: 'portal-orders',
      icon: ClipboardPen,
      tone: 'info',
      title: `${count(sales.pendingOrders, 'pedido', 'pedidos')} por confirmar`,
      sub: 'El cliente ya dijo que sí (desde su link o con un vendedor): confírmalos con su forma de pago',
      href: '/pedidos?vista=confirmar' as Route,
    });
  }
  // El Vendedor admin es la oficina: sus pedidos ya cuentan en «por confirmar».
  if (seller && seller.toConfirm > 0 && !canConfirm) {
    pending.push({
      key: 'seller-confirm',
      icon: ClipboardPen,
      tone: 'info',
      title: `${count(seller.toConfirm, 'pedido espera', 'pedidos esperan')} a la oficina`,
      sub: 'La oficina los confirma con la forma de pago y programa la entrega',
      href: '/portal/pedidos?vista=confirmar' as Route,
    });
  }
  if (seller && seller.openQuotes > 0) {
    pending.push({
      key: 'seller-quotes',
      icon: FilePen,
      tone: 'info',
      title: `${count(seller.openQuotes, 'cotización', 'cotizaciones')} sin respuesta`,
      sub: 'Llama al cliente y, si dice que sí, mándala como pedido',
      href: '/portal/pedidos?vista=abiertos' as Route,
    });
  }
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
      // Quien compra y no opera la bodega arregla esto comprando (§4.12: si hay
      // alternativa, va en su lugar); quien la opera, en Inventario.
      href:
        permissions.has('compras.registrar') && !permissions.has('inventario.ajustar')
          ? ('/compras/nueva' as Route)
          : ('/inventario' as Route),
    });
  }
  if (purchases && purchases.pendingCosts > 0 && canAdjustPrices) {
    pending.push({
      key: 'costs',
      icon: Tags,
      tone: 'info',
      title: `${count(purchases.pendingCosts, 'costo', 'costos')} por trasladar a los precios`,
      sub: 'Una compra movió el costo y los precios de venta siguen igual',
      href: '/inventario?tab=productos' as Route,
    });
  }
  if (invoices && invoices.attention > 0) {
    pending.push({
      key: 'invoices-fix',
      icon: ReceiptText,
      tone: 'danger',
      title: `${count(invoices.attention, 'factura', 'facturas')} por corregir`,
      sub: 'Su pedido se canceló o cambió de total después de facturarlo',
      href: '/facturas?vista=corregir' as Route,
    });
  }
  if (invoices && invoices.pending > 0) {
    pending.push({
      key: 'invoices',
      icon: ReceiptText,
      tone: 'warning',
      title: `${count(invoices.pending, 'pedido', 'pedidos')} por facturar`,
      sub: invoices.oldest
        ? `Piden factura; el más viejo es del ${formatDate(invoices.oldest)}`
        : 'Piden factura y todavía no la tienen',
      href: '/facturas' as Route,
      right: formatCurrency(invoices.pendingTotal),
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
    sales && canConfirm && 'sin pedidos por confirmar',
    seller && 'sin pedidos ni cotizaciones pendientes',
    finance && 'sin ventas vencidas',
    inventory && 'inventario por encima de su mínimo',
    purchases && canAdjustPrices && 'costos trasladados a los precios',
    invoices && 'nada por facturar',
    cash && 'corte de hoy cerrado',
  ].filter((x): x is string => Boolean(x));
  const allClear = clear.length ? `${clear.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : '';
  const hasPending = Boolean(
    finance || inventory || cash || purchases || seller || invoices || (sales && canConfirm),
  );
  // Índice de cada lista en el flujo de la rejilla de dos columnas: una card
  // ancha solo cabe si empieza renglón, o sea en índice par.
  const cardsAbove = Number(hasPending) + Number(Boolean(finance));
  const salesCard = cardsAbove;
  const purchasesCard = cardsAbove + Number(Boolean(sales));
  const sellerCard = purchasesCard + Number(Boolean(purchases));
  const wide = (index: number) => index % 2 === 0 && 'lg:col-span-2';
  const mainUnit = inventory?.units[0];
  const flowMax = finance ? Math.max(finance.incomeMonth, finance.expenseMonth, 1) : 1;

  return (
    <div className="grid gap-4">
      {actions.length > 0 && (
        <nav aria-label="Accesos rápidos" className="hidden flex-wrap items-center gap-2 md:flex">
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
          <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap md:gap-4">
            {seller && (
              <>
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Vendido en el mes"
                  icon={Receipt}
                  value={formatCurrency(seller.monthTotal)}
                  detail={count(seller.monthCount, 'pedido confirmado', 'pedidos confirmados')}
                />
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Por confirmar"
                  icon={ClipboardPen}
                  value={formatNumber(seller.toConfirm)}
                  detail="Pedidos que espera la oficina"
                  onClick={() => router.push('/portal/pedidos?vista=confirmar' as Route)}
                />
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Por entregar"
                  icon={Truck}
                  value={formatNumber(seller.toDeliver)}
                  detail="Confirmados que todavía no llegan"
                  onClick={() => router.push('/portal/pedidos?vista=entregar' as Route)}
                />
                <KpiTile
                  className={KPI_TILE_CLASS}
                  label="Cotizaciones abiertas"
                  icon={FilePen}
                  value={formatNumber(seller.openQuotes)}
                  detail="Esperan la respuesta del cliente"
                  onClick={() => router.push('/portal/pedidos?vista=abiertos' as Route)}
                />
              </>
            )}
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
            {purchases && (
              <KpiTile
                className={KPI_TILE_CLASS}
                label="Compras del mes"
                icon={ShoppingBag}
                value={formatCurrency(purchases.monthTotal)}
                detail={count(purchases.monthCount, 'compra', 'compras')}
              />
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
            {hasPending && (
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
                            <span className="text-danger-text text-sm font-semibold tabular-nums">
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

            {sales && (
              <DetailCard className={cn(wide(salesCard))}>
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
                              <span className="tabular-nums">{s.folio}</span> · {formatDate(s.date)}
                              {/* En celular el renglón no alcanza para la forma de pago y el
                                  estado: se cortaban con puntos suspensivos. Solo sobrevive
                                  «cancelada», que cambia cómo se lee la fila. */}
                              {cancelled && <span className="md:hidden"> · cancelada</span>}
                              <span className="hidden md:inline">
                                {' · '}
                                {SALE_PAYMENT_METHOD_LABEL[s.paymentMethod].toLowerCase()}
                                {' · '}
                                {cancelled
                                  ? 'cancelada'
                                  : SALE_PAYMENT_STATUS_LABEL[s.paymentStatus].toLowerCase()}
                              </span>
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
                                'text-sm font-semibold tabular-nums',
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

            {purchases && (
              <DetailCard className={cn(wide(purchasesCard))}>
                <DetailCardHeader
                  title="Últimas compras"
                  subtitle="Las más recientes, de cualquier fecha"
                  href={'/compras' as Route}
                  linkLabel="Ver compras"
                />
                {purchases.latest.length === 0 ? (
                  <p className="text-text-tertiary p-5 text-sm">
                    Todavía no hay compras registradas.
                  </p>
                ) : (
                  <DenseList className="pb-1">
                    {purchases.latest.map((p) => (
                      <DenseRow
                        key={p.id}
                        lead={<IconCircle icon={ShoppingBag} tone="neutral" />}
                        title={p.supplier}
                        sub={
                          <>
                            <span className="tabular-nums">{p.folio}</span> · {formatDate(p.date)}
                          </>
                        }
                        href={`/compras?ver=${p.id}` as Route}
                        right={
                          <span className="text-text-primary text-sm font-semibold tabular-nums">
                            {formatCurrency(p.total)}
                          </span>
                        }
                      />
                    ))}
                  </DenseList>
                )}
              </DetailCard>
            )}

            {seller && (
              <DetailCard className={cn(wide(sellerCard))}>
                <DetailCardHeader
                  title="Mis últimos pedidos"
                  subtitle="Lo más reciente que levantaste"
                  href={'/portal/pedidos?vista=todos' as Route}
                  linkLabel="Ver mis pedidos"
                />
                {seller.latest.length === 0 ? (
                  <p className="text-text-tertiary p-5 text-sm">
                    Todavía no levantas ningún pedido. Empieza con «Nuevo pedido».
                  </p>
                ) : (
                  <DenseList className="pb-1">
                    {seller.latest.map((o) => {
                      const closed = o.stage === 'perdida' || o.stage === 'cancelado';
                      return (
                        <DenseRow
                          key={o.id}
                          lead={
                            <IconCircle
                              icon={ClipboardPen}
                              tone={
                                o.stage === 'por_cobrar' || o.stage === 'cerrado'
                                  ? 'success'
                                  : closed
                                    ? 'neutral'
                                    : 'info'
                              }
                            />
                          }
                          title={o.customer}
                          sub={
                            <>
                              <span className="tabular-nums">{o.folio}</span> · {formatDate(o.date)}
                              {' · '}
                              {PORTAL_STAGE_LABEL[o.stage].toLowerCase()}
                            </>
                          }
                          href={`/portal/pedidos?ver=${o.id}` as Route}
                          right={
                            <span
                              className={cn(
                                'text-sm font-semibold tabular-nums',
                                closed ? 'text-text-tertiary line-through' : 'text-text-primary',
                              )}
                            >
                              {formatCurrency(o.total)}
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
