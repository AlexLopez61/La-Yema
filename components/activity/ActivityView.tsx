'use client';

/**
 * Configuración › Actividad · M1 lista plana sobre `activity_log`. El
 * encabezado de la tabla es el `TableToolbar` compartido (sin título, porque el
 * `PageHeader` ya lo dice): periodo y, en el popover, usuario, entidad y acción,
 * todos server-driven en la URL. Filas de 64 px. Sin acciones: es solo lectura.
 */

import * as React from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  Boxes,
  FileText,
  ListTree,
  Receipt,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Truck,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import { DateRangePicker, type DateRangeValue } from '@/components/shared/DateRangePicker';
import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import { TABLE_HEAD_CLASS, TableFooter } from '@/components/shared/DetailPanel';
import { FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { useUserPhotos } from '@/components/providers/UserPhotosProvider';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Button } from '@/components/ui/button';
import type { ActivityRow } from '@/lib/activity/queries';
import { CATALOG_META, isCatalogKind } from '@/lib/catalogs/catalogs';
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatUnitCost,
} from '@/lib/i18n/formatters';
import { CANCEL_REASON_LABEL, isCancelReason } from '@/lib/invoices/sat';
import { unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';
import type { Json } from '@/types/database';

const GRID = 'grid-cols-[minmax(0,1fr)_140px] sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_140px]';

const ACTION_LABELS: Record<string, string> = {
  'usuario.creado': 'Usuario creado',
  'usuario.editado': 'Usuario editado',
  'usuario.desactivado': 'Usuario desactivado',
  'usuario.reactivado': 'Usuario reactivado',
  'usuario.contrasena_restablecida': 'Contraseña restablecida',
  'usuario.contrasena_cambiada': 'Contraseña cambiada por el usuario',
  'usuario.foto': 'Foto de perfil cambiada',
  'usuario.foto_quitada': 'Foto de perfil quitada',
  'rol.creado': 'Rol creado',
  'rol.editado': 'Rol editado',
  'rol.desactivado': 'Rol desactivado',
  'rol.reactivado': 'Rol reactivado',
  'catalogo.creado': 'Elemento de catálogo agregado',
  'catalogo.editado': 'Elemento de catálogo editado',
  'catalogo.desactivado': 'Elemento de catálogo desactivado',
  'catalogo.reactivado': 'Elemento de catálogo reactivado',
  'presentacion.creada': 'Presentación creada',
  'presentacion.editada': 'Presentación editada',
  'presentacion.desactivada': 'Presentación desactivada',
  'presentacion.reactivada': 'Presentación reactivada',
  'presentacion.eliminada': 'Presentación eliminada',
  'material.creado': 'Material creado',
  'material.editado': 'Material editado',
  'material.desactivado': 'Material desactivado',
  'material.reactivado': 'Material reactivado',
  'inventario.ajuste': 'Ajuste de inventario',
  'inventario.traslado': 'Traslado entre almacenes',
  'inventario.merma': 'Merma registrada',
  'compra.registrada': 'Compra registrada',
  'precio.creado': 'Precio especial creado',
  'precio.editado': 'Precio especial editado',
  'precio.desactivado': 'Precio especial desactivado',
  'precio.reactivado': 'Precio especial reactivado',
  'precios.cliente': 'Precios del cliente actualizados',
  'precios.ajustados': 'Precios ajustados',
  'cotizacion.creada': 'Cotización creada',
  'cotizacion.pedida': 'Pedido levantado en el portal',
  'cotizacion.editada': 'Cotización editada',
  'cotizacion.enviada': 'Cotización enviada',
  'cotizacion.convertida': 'Cotización confirmada como venta',
  'cotizacion.perdida': 'Cotización perdida',
  'cotizacion.reabierta': 'Cotización reabierta',
  'venta.registrada': 'Venta registrada',
  'venta.modificada': 'Venta modificada',
  'venta.cancelada': 'Venta cancelada',
  'venta.factura_pedida': 'Pidió factura',
  'venta.factura_quitada': 'Ya no pide factura',
  'venta.facturada': 'Factura registrada',
  'venta.factura_cancelada': 'Factura cancelada',
  'factura.archivo': 'Archivo de factura',
  'cliente.datos_fiscales': 'Datos fiscales del cliente',
  'cobranza.abono': 'Abono registrado',
  'cobranza.reprogramada': 'Vencimiento cambiado',
  'ingreso.registrado': 'Ingreso registrado',
  'ingreso.anulado': 'Ingreso anulado',
  'egreso.registrado': 'Egreso registrado',
  'egreso.anulado': 'Egreso anulado',
  'caja.corte': 'Corte de caja',
  'entrega.en_camino': 'Entrega en camino',
  'entrega.marcada': 'Entrega marcada',
  'entrega.no_entregada': 'Entrega no realizada',
  'entrega.desmarcada': 'Entrega desmarcada',
  'entrega.reprogramada': 'Entrega reprogramada',
  'entrega.modificada': 'Entrega modificada',
  'ruta.iniciada': 'Ruta iniciada',
  'ruta.terminada': 'Ruta terminada',
  'ruta.liquidada': 'Ruta liquidada',
  'entrega.asignada': 'Repartidor asignado',
  'entrega.desasignada': 'Pedido regresó a Por asignar',
  'ruta.liquidacion_corregida': 'Liquidación corregida',
  'ruta.fondo': 'Fondo de cambio',
  'ruta.gasto': 'Gasto en ruta',
  'ruta.gasto_anulado': 'Gasto en ruta quitado',
  'repartidor.adeudo_pagado': 'Pago de faltante',
  'repartidor.pago_anulado': 'Pago de faltante quitado',
  'ruta.ordenada': 'Ruta ordenada',
  'ruta.conductor': 'Conductor de ruta asignado',
  'vehiculo.creado': 'Camioneta creada',
  'vehiculo.editado': 'Camioneta editada',
  'configuracion.entregas': 'Reglas de entrega',
  'configuracion.inventario': 'Control de inventario',
};

const ENTITY_LABELS: Record<string, string> = {
  profile: 'Usuario',
  role: 'Rol',
  product: 'Producto',
  material: 'Material',
  customer: 'Cliente',
  supplier: 'Proveedor',
  inventory_movement: 'Movimiento de inventario',
  purchase: 'Compra',
  quote: 'Cotización',
  sale: 'Venta',
  income: 'Ingreso',
  expense: 'Egreso',
  cash_closing: 'Corte de caja',
  delivery_route: 'Ruta de reparto',
  warehouse: 'Camioneta',
  app_settings: 'Configuración',
  invoice: 'Factura',
};

export function actionLabel(action: string): string {
  const known = ACTION_LABELS[action];
  if (known) return known;
  const text = action.replace(/[._]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function entityLabel(entity: string): string {
  if (isCatalogKind(entity)) return CATALOG_META[entity].label;
  return ENTITY_LABELS[entity] ?? entity;
}

function iconFor(entity: string): {
  icon: LucideIcon;
  tone: 'neutral' | 'info' | 'warning' | 'success';
} {
  if (entity === 'profile') return { icon: UserRound, tone: 'info' };
  if (entity === 'role') return { icon: ShieldCheck, tone: 'warning' };
  if (entity === 'inventory_movement') return { icon: Boxes, tone: 'neutral' };
  if (entity === 'purchase') return { icon: ShoppingCart, tone: 'success' };
  if (entity === 'quote') return { icon: FileText, tone: 'info' };
  if (entity === 'sale') return { icon: Receipt, tone: 'success' };
  if (entity === 'invoice') return { icon: ReceiptText, tone: 'info' };
  if (entity === 'income') return { icon: TrendingUp, tone: 'success' };
  if (entity === 'expense') return { icon: TrendingDown, tone: 'warning' };
  if (entity === 'cash_closing') return { icon: Wallet, tone: 'info' };
  if (entity === 'delivery_route' || entity === 'warehouse') return { icon: Truck, tone: 'info' };
  if (isCatalogKind(entity)) return { icon: ListTree, tone: 'neutral' };
  return { icon: Activity, tone: 'neutral' };
}

function subjectFrom(row: ActivityRow): string | null {
  const m = row.metadata;
  if (m && typeof m === 'object' && !Array.isArray(m)) {
    const name = m.full_name ?? m.name;
    if (typeof name === 'string' && name) return name;
  }
  return null;
}

/** «costo por pieza $2.00 → $2.10» de la edición del producto o de un ajuste (0025). */
function unitCostChange(m: { [key: string]: Json | undefined }): string | null {
  const from = Number(m.unit_cost_from);
  const to = Number(m.unit_cost_to);
  if (m.unit_cost_from == null || m.unit_cost_to == null || !Number.isFinite(from + to))
    return null;
  const unit = typeof m.base_unit === 'string' ? unitLabel(m.base_unit, 1) : 'unidad';
  return `costo por ${unit} ${formatUnitCost(from)} → ${formatUnitCost(to)}`;
}

/** Detalle de las operaciones de inventario y compras: cantidad, almacenes y montos. */
function operationDetail(row: ActivityRow): string | null {
  const m = row.metadata;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  // Facturas (0035): «VTA-000041 · factura A-101».
  if (row.entity === 'sale' && typeof m.invoice === 'string') {
    const invoiceParts = [typeof m.folio === 'string' ? m.folio : null, `factura ${m.invoice}`];
    if (typeof m.cancel_reason === 'string' && isCancelReason(m.cancel_reason)) {
      invoiceParts.push(CANCEL_REASON_LABEL[m.cancel_reason].toLowerCase());
    }
    return invoiceParts.filter(Boolean).join(' · ');
  }
  if (row.entity === 'invoice' && typeof m.invoice === 'string') {
    return `${m.invoice} · ${m.kind === 'xml' ? 'XML' : 'PDF'} ${m.removed ? 'quitado' : 'guardado'}`;
  }
  if (row.action === 'cliente.datos_fiscales') {
    const taxParts = [m.tax_name, m.rfc].filter(
      (x): x is string => typeof x === 'string' && Boolean(x),
    );
    return taxParts.length > 0 ? taxParts.join(' · ') : 'Sin datos fiscales';
  }
  if (row.entity === 'sale') {
    const saleParts: string[] = [];
    if (typeof m.folio === 'string') saleParts.push(m.folio);
    const amount = Number(m.amount ?? m.total);
    if (Number.isFinite(amount)) saleParts.push(formatCurrency(amount));
    const balance = Number(m.balance);
    if (Number.isFinite(balance) && balance > 0) saleParts.push(`saldo ${formatCurrency(balance)}`);
    const refunded = Number(m.refunded);
    if (Number.isFinite(refunded) && refunded > 0) {
      saleParts.push(
        `${m.refund_mode === 'devolucion' ? 'devolución' : 'cobro anulado'} ${formatCurrency(refunded)}`,
      );
    }
    if (typeof m.reason === 'string' && m.reason) saleParts.push(m.reason);
    return saleParts.length > 0 ? saleParts.join(' · ') : null;
  }
  if (row.entity === 'quote') {
    const quoteParts: string[] = [];
    if (typeof m.folio === 'string') quoteParts.push(m.folio);
    const quoteTotal = Number(m.total);
    if (Number.isFinite(quoteTotal)) quoteParts.push(formatCurrency(quoteTotal));
    return quoteParts.length > 0 ? quoteParts.join(' · ') : null;
  }
  if (row.action === 'precios.cliente' && Array.isArray(m.changes)) {
    const changes = m.changes.flatMap((c) => {
      if (!c || typeof c !== 'object' || Array.isArray(c) || typeof c.presentation !== 'string') {
        return [];
      }
      if (c.to === null) return [`${c.presentation} vuelve a lista`];
      const to = formatCurrency(Number(c.to));
      return [
        c.from === null
          ? `${c.presentation} ${to}`
          : `${c.presentation} ${formatCurrency(Number(c.from))} → ${to}`,
      ];
    });
    const extra = changes.length > 3 ? ` y ${changes.length - 3} más` : '';
    return changes.length > 0 ? changes.slice(0, 3).join(' · ') + extra : null;
  }
  if (row.action === 'ruta.liquidada' || row.action === 'ruta.liquidacion_corregida') {
    // «debía $1,050 · entregó $1,000 · faltaron $50»
    const diff = Number(m.difference);
    const settleParts = [
      m.expected != null && `debía ${formatCurrency(Number(m.expected))}`,
      m.counted != null && `entregó ${formatCurrency(Number(m.counted))}`,
      Number.isFinite(diff) &&
        diff !== 0 &&
        (diff < 0 ? `faltaron ${formatCurrency(-diff)}` : `sobraron ${formatCurrency(diff)}`),
    ].filter(Boolean);
    return settleParts.length > 0 ? settleParts.join(' · ') : null;
  }
  if (row.action === 'configuracion.inventario' && typeof m.enabled === 'boolean') {
    return m.enabled
      ? 'Prendido: las ventas descuentan la bodega'
      : 'Apagado: nada mueve existencias';
  }
  if (row.action === 'ruta.fondo' && m.amount != null) {
    return Number(m.amount) > 0 ? formatCurrency(Number(m.amount)) : 'sin fondo';
  }
  if (
    (row.action === 'ruta.gasto' ||
      row.action === 'ruta.gasto_anulado' ||
      row.action === 'repartidor.pago_anulado') &&
    m.amount != null
  ) {
    return [formatCurrency(Number(m.amount)), typeof m.reason === 'string' ? m.reason : null]
      .filter(Boolean)
      .join(' · ');
  }
  if (row.action === 'repartidor.adeudo_pagado' && m.amount != null) {
    const how =
      m.method === 'nomina' ? 'por nómina' : m.method === 'perdon' ? 'perdonado' : 'en efectivo';
    const left = Number(m.balance);
    return [
      `${formatCurrency(Number(m.amount))} ${how}`,
      Number.isFinite(left) && left > 0 ? `debe ${formatCurrency(left)}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (row.action === 'producto.editado') return unitCostChange(m);
  if (row.entity === 'material' && m.cost != null) {
    // «$8.50 → $9.70 por pieza · 2 presentaciones»
    const unit = typeof m.unit === 'string' ? m.unit : 'pieza';
    const to = formatUnitCost(Number(m.cost));
    const materialParts = [
      m.cost_from != null && Number(m.cost_from) !== Number(m.cost)
        ? `${formatUnitCost(Number(m.cost_from))} → ${to} por ${unit}`
        : `${to} por ${unit}`,
    ];
    const used = Number(m.presentations);
    if (used > 0) materialParts.push(`${used} ${used === 1 ? 'presentación' : 'presentaciones'}`);
    return materialParts.join(' · ');
  }
  if (row.action === 'precios.ajustados') {
    const adjustParts: string[] = [];
    const prices = Number(m.customer_prices);
    if (prices > 0)
      adjustParts.push(`${prices} ${prices === 1 ? 'precio de cliente' : 'precios de clientes'}`);
    const unitCost = unitCostChange(m);
    if (unitCost) adjustParts.push(unitCost);
    else if (Number(m.costs) > 0) adjustParts.push('costo');
    if (Number(m.list_prices) > 0) adjustParts.push('precio de lista');
    return adjustParts.length > 0 ? adjustParts.join(' · ') : 'Sin cambios de precio';
  }
  if (row.entity === 'customer' && typeof m.presentation === 'string') {
    const price = Number(m.price);
    return Number.isFinite(price) ? `${m.presentation} · ${formatCurrency(price)}` : m.presentation;
  }
  if (row.entity === 'product' && typeof m.presentation === 'string') {
    if (m.mode === 'archivada') return `${m.presentation} · sus notas no cambian`;
    return m.presentation;
  }
  if (row.entity === 'purchase') {
    const purchaseParts: string[] = [];
    if (typeof m.folio === 'string') purchaseParts.push(m.folio);
    if (typeof m.warehouse === 'string') purchaseParts.push(`entra a ${m.warehouse}`);
    const total = Number(m.total);
    if (Number.isFinite(total)) purchaseParts.push(formatCurrency(total));
    return purchaseParts.length > 0 ? purchaseParts.join(' · ') : null;
  }
  if (row.entity === 'income' || row.entity === 'expense') {
    const entryParts: string[] = [];
    if (typeof m.category === 'string') entryParts.push(m.category);
    const entryAmount = Number(m.amount);
    if (Number.isFinite(entryAmount)) entryParts.push(formatCurrency(entryAmount));
    if (typeof m.reason === 'string' && m.reason) entryParts.push(m.reason);
    return entryParts.length > 0 ? entryParts.join(' · ') : null;
  }
  if (row.entity === 'cash_closing') {
    const cutParts: string[] = [];
    if (typeof m.folio === 'string') cutParts.push(m.folio);
    const expected = Number(m.expected_cash);
    if (Number.isFinite(expected)) cutParts.push(`esperado ${formatCurrency(expected)}`);
    const diff = Number(m.difference);
    if (Number.isFinite(diff) && diff !== 0) {
      cutParts.push(
        diff < 0 ? `faltaron ${formatCurrency(-diff)}` : `sobraron ${formatCurrency(diff)}`,
      );
    }
    return cutParts.length > 0 ? cutParts.join(' · ') : null;
  }
  if (row.entity !== 'inventory_movement') return null;
  const parts: string[] = [];
  const qty = Number(m.qty_base);
  if (Number.isFinite(qty) && qty !== 0) {
    const unit = typeof m.unit === 'string' ? m.unit : 'pieza';
    const sign = row.action === 'inventario.ajuste' ? (qty > 0 ? '+' : '−') : '';
    parts.push(`${sign}${formatNumber(Math.abs(qty))} ${unitLabel(unit, Math.abs(qty))}`);
  }
  if (typeof m.from === 'string' && typeof m.to === 'string') parts.push(`${m.from} → ${m.to}`);
  if (typeof m.warehouse === 'string') parts.push(m.warehouse);
  if (typeof m.reason === 'string' && m.reason) parts.push(m.reason);
  const amount = Number(m.amount);
  if (Number.isFinite(amount) && amount > 0) parts.push(`egreso de ${formatCurrency(amount)}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function ActivityView({
  rows,
  facets,
  users,
  filters,
}: {
  rows: ActivityRow[];
  facets: { entities: string[]; actions: string[] };
  users: { id: string; fullName: string }[];
  filters: {
    /** Sin periodo en la URL llega «Todo el tiempo» (no se filtra por fecha). */
    range: DateRangeValue;
    isDefaultRange: boolean;
    userId?: string;
    entity?: string;
    action?: string;
  };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const photos = useUserPhotos();

  function navigate(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const qs = params.toString();
    router.replace((qs ? `${pathname}?${qs}` : pathname) as Route);
  }

  function setFilter(key: 'usuario' | 'entidad' | 'accion', value: string | undefined) {
    navigate((params) => {
      if (value) params.set(key, value);
      else params.delete(key);
    });
  }

  function setRange(next: DateRangeValue) {
    navigate((params) => {
      params.delete('desde');
      params.delete('hasta');
      params.delete('preset');
      // «Todo el tiempo» es el estado por defecto: la URL queda sin periodo.
      if (next.preset === 'all_time') return;
      if (next.preset && next.preset !== 'custom') {
        params.set('preset', next.preset);
      } else {
        params.set('desde', next.from);
        params.set('hasta', next.to);
      }
    });
  }

  function clearFilters() {
    router.replace(pathname as Route);
  }

  const hasFilters = Boolean(
    filters.userId || filters.entity || filters.action || !filters.isDefaultRange,
  );
  const userOptions: FilterOption[] = users.map((u) => ({
    value: u.id,
    label: u.fullName,
    avatar: { name: u.fullName, src: photos[u.id] },
  }));
  const entityOptions: FilterOption[] = facets.entities.map((e) => ({
    value: e,
    label: entityLabel(e),
  }));
  const actionOptions: FilterOption[] = facets.actions.map((a) => ({
    value: a,
    label: actionLabel(a),
  }));
  const applied = [
    {
      key: 'usuario',
      label: 'Usuario',
      text: userOptions.find((o) => o.value === filters.userId)?.label,
      clear: () => setFilter('usuario', undefined),
    },
    {
      key: 'entidad',
      label: 'Entidad',
      text: entityOptions.find((o) => o.value === filters.entity)?.label,
      clear: () => setFilter('entidad', undefined),
    },
    {
      key: 'accion',
      label: 'Acción',
      text: actionOptions.find((o) => o.value === filters.action)?.label,
      clear: () => setFilter('accion', undefined),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: 'Configuración', href: '/configuracion' }, { label: 'Actividad' }]}
        title="Actividad"
        description="Quién hizo qué y cuándo. Cada operación de escritura deja su registro."
      />

      <div className={cn(DETAIL_CARD_CLASS, 'flex flex-col overflow-hidden')}>
        <TableToolbar
          controls={
            <DateRangePicker
              value={filters.range}
              onChange={setRange}
              align="start"
              className="h-9"
            />
          }
          filtersTitle="Filtros de actividad"
          filters={
            <>
              <FilterSelect
                label="Usuario"
                allLabel="Todos"
                options={userOptions}
                value={filters.userId}
                onChange={(v) => setFilter('usuario', v)}
              />
              <FilterSelect
                label="Entidad"
                allLabel="Todas"
                options={entityOptions}
                value={filters.entity}
                onChange={(v) => setFilter('entidad', v)}
              />
              <FilterSelect
                label="Acción"
                allLabel="Todas"
                options={actionOptions}
                value={filters.action}
                onChange={(v) => setFilter('accion', v)}
              />
            </>
          }
          applied={applied}
        />

        <div className={cn(TABLE_HEAD_CLASS, GRID)}>
          <span className="h-5 leading-5">Acción</span>
          <span className="hidden h-5 leading-5 sm:block">Usuario</span>
          <span className="h-5 text-right leading-5">Fecha</span>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            className="min-h-[320px]"
            icon={<Activity size={24} strokeWidth={1.5} />}
            title={hasFilters ? 'Sin actividad con esos filtros' : 'Todavía no hay actividad'}
            description={
              hasFilters
                ? 'Prueba con otros filtros o límpialos para ver todo.'
                : 'Aquí aparecerán las altas, ediciones y demás operaciones del sistema.'
            }
            action={
              hasFilters ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              ) : undefined
            }
          />
        ) : (
          rows.map((row, i) => {
            const { icon, tone } = iconFor(row.entity);
            const subject = subjectFrom(row);
            const detail = operationDetail(row);
            return (
              <div
                key={row.id}
                className={cn(
                  'border-border-subtle grid min-h-16 items-center gap-x-4 border-b px-4 last:border-0',
                  i % 2 === 1 && 'bg-bg-base',
                  GRID,
                )}
              >
                <span className="flex min-w-0 items-center gap-3 py-2">
                  <IconCircle icon={icon} tone={tone} />
                  <span className="min-w-0">
                    <span className="text-text-primary block truncate text-sm font-semibold">
                      {actionLabel(row.action)}
                      {subject && (
                        <span className="text-text-secondary font-normal"> · {subject}</span>
                      )}
                    </span>
                    <span className="text-text-tertiary block truncate text-xs">
                      {entityLabel(row.entity)}
                      {detail ? (
                        <span> · {detail}</span>
                      ) : (
                        row.entityId && (
                          <span className="tabular-nums"> · {row.entityId.slice(0, 8)}</span>
                        )
                      )}
                      <span className="sm:hidden"> · {row.user?.fullName ?? 'Sistema'}</span>
                    </span>
                  </span>
                </span>
                <span className="hidden min-w-0 items-center gap-2 sm:flex">
                  {row.user ? (
                    <>
                      <UserAvatar user={row.user} size={24} />
                      <span className="text-text-secondary truncate text-sm">
                        {row.user.fullName}
                      </span>
                    </>
                  ) : (
                    <span className="text-text-tertiary text-sm">Sistema</span>
                  )}
                </span>
                <span className="text-text-secondary text-right text-sm tabular-nums">
                  {formatDateTime(row.createdAt)}
                </span>
              </div>
            );
          })
        )}

        <TableFooter>
          <span>
            {rows.length} {rows.length === 1 ? 'registro' : 'registros'}
            {rows.length >= 200 && ' · se muestran los 200 más recientes'}
          </span>
        </TableFooter>
      </div>
    </PageContainer>
  );
}
