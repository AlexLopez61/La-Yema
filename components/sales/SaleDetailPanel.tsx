'use client';

/**
 * M3 · Ficha de venta en panel: hero con cliente, folio y estado de pago; tile
 * del total con lo pagado y el saldo; líneas, pagos y notas. La primaria es lo
 * que se puede hacer ahora: «Registrar abono» si hay saldo
 * (`cobranza.registrar_abono`), si no «Editar» (`ventas.modificar`). «Cancelar
 * venta» aparece con `ventas.cancelar` aunque haya pagos: el modal explica si
 * el cobro se anula o se devuelve. Los pagos anulados se muestran tachados y
 * las devoluciones con signo negativo. Las ventas a crédito muestran cuándo
 * vencen (las contra entrega, que se cobran al entregar) y, con
 * `ventas.modificar`, «Cambiar vencimiento» en el menú; las de antes del
 * 14/10/2026 con un plan de varias fechas lo siguen mostrando. Las de
 * domicilio muestran su entrega (camioneta, fecha, dirección) y, con
 * `entregas.marcar`, «Marcar entregada».
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Ban,
  CalendarClock,
  CircleCheck,
  FileText,
  HandCoins,
  MapPin,
  Pencil,
  Receipt,
  Undo2,
} from 'lucide-react';

import { creditLimitDate, DueDateModal } from '@/components/sales/DueDateModal';
import { IconCircle } from '@/components/shared/DetailCard';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelLinkAction,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { MONEY_METHOD_LABEL } from '@/lib/finance/money';
import { PRICE_SOURCE_LABEL } from '@/lib/finance/pricing';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';
import { SALE_PAYMENT_METHOD_LABEL } from '@/lib/quotes/model';
import { setSaleDeliveredAction } from '@/lib/sales/actions';
import {
  DELIVERY_STATUS_LABEL,
  PAYMENT_KIND_LABEL,
  pendingPaymentLabel,
  planProgress,
  refundedAmount,
  SALE_PAYMENT_STATUS_LABEL,
  SALE_PAYMENT_STATUS_TONE,
  type PlanProgress,
  type SaleRow,
} from '@/lib/sales/model';

export function SaleDetailPanel({
  sale,
  today,
  canPay,
  canEdit,
  canCancel,
  onClose,
  onPay,
  onCancel,
  lead,
  tail,
}: {
  sale: SaleRow;
  /** Hoy en la zona del negocio (YYYY-MM-DD), para marcar lo vencido. */
  today: string;
  canPay: boolean;
  canEdit: boolean;
  canCancel: boolean;
  onClose: () => void;
  onPay: () => void;
  onCancel: () => void;
  /** Debajo del encabezado (el avance del pedido en Pedidos). */
  lead?: React.ReactNode;
  /** Al final (el historial del pedido). */
  tail?: React.ReactNode;
}) {
  const headingId = React.useId();
  const router = useRouter();
  const permissions = usePermissions();
  const canSeeQuotes = permissions.has('cotizaciones.ver');
  const [changingDue, setChangingDue] = React.useState(false);
  const [marking, setMarking] = React.useState(false);
  const toDeliver = sale.delivery.kind === 'domicilio';
  const canMark = sale.status === 'activa' && toDeliver && permissions.has('entregas.marcar');

  async function markDelivered(delivered: boolean) {
    if (marking) return;
    setMarking(true);
    const res = await setSaleDeliveredAction(sale.id, delivered);
    setMarking(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(delivered ? `${sale.folio} entregada` : `${sale.folio} vuelve a por entregar`);
    router.refresh();
  }
  const active = sale.status === 'activa';
  const payable = active && sale.balance > 0 && canPay;
  const editable = active && canEdit;
  const cancellable = active && canCancel;
  const refunded = refundedAmount(sale.payments);
  const plan = planProgress(sale, today);
  // Plan de varias fechas: solo ventas de antes del 14/10/2026.
  const oldPlan = sale.paymentMethod === 'credito' && plan.count > 1;
  const overdue = active && sale.balance > 0 && plan.overdueAmount > 0;
  // Sin permiso de exceder crédito, la fecha nueva no pasa de sus días de crédito.
  const canChangeDue =
    active &&
    sale.paymentMethod === 'credito' &&
    sale.balance > 0 &&
    permissions.has('ventas.modificar') &&
    (permissions.has('ventas.exceder_credito') || creditLimitDate(sale) >= today);
  const editHref = `/ventas/${sale.id}/editar` as Route;

  const menu: React.ReactNode[] = [];
  if (payable && editable) {
    menu.push(
      <DropdownMenuItem key="edit" asChild>
        <Link href={editHref}>
          <Pencil />
          Editar
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (sale.quote && canSeeQuotes) {
    menu.push(
      <DropdownMenuItem key="quote" asChild>
        <a href={`/api/quotes/${sale.quote.id}/pdf`} target="_blank" rel="noreferrer">
          <FileText />
          Cotización {sale.quote.folio} (PDF)
        </a>
      </DropdownMenuItem>,
    );
  }
  if (canChangeDue) {
    menu.push(
      <DropdownMenuItem key="due" onSelect={() => setChangingDue(true)}>
        <CalendarClock />
        Cambiar vencimiento
      </DropdownMenuItem>,
    );
  }
  if (cancellable) {
    if (menu.length > 0) menu.push(<DropdownMenuSeparator key="sep" />);
    menu.push(
      <DropdownMenuItem key="cancel" variant="destructive" onSelect={onCancel}>
        <Ban />
        Cancelar venta
      </DropdownMenuItem>,
    );
  }

  const primary = payable ? (
    <button type="button" className={SPLIT_ACTION_CLASS} onClick={onPay}>
      <HandCoins className="size-3.5" strokeWidth={1.5} />
      Registrar abono
    </button>
  ) : editable ? (
    <Link href={editHref} className={SPLIT_ACTION_CLASS}>
      <Pencil className="size-3.5" strokeWidth={1.5} />
      Editar
    </Link>
  ) : null;

  const tone = active ? SALE_PAYMENT_STATUS_TONE[sale.paymentStatus] : 'neutral';
  const due = active && sale.balance > 0 && plan.nextDueDate ? dueField(sale, plan, overdue) : null;

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={
        primary || menu.length > 0 ? <SplitActionButton primary={primary} menu={menu} /> : null
      }
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={<IconCircle icon={Receipt} tone={overdue ? 'danger' : tone} />}
          title={sale.customer.name}
          subtitle={
            <>
              <span className="tabular-nums">{sale.folio}</span>
              {sale.customer.contactName && ` · ${sale.customer.contactName}`}
            </>
          }
          badges={
            <>
              {active ? (
                <Badge tone={overdue ? 'danger' : tone}>
                  {overdue ? 'Atrasada' : SALE_PAYMENT_STATUS_LABEL[sale.paymentStatus]}
                </Badge>
              ) : (
                <Badge tone="danger">Cancelada</Badge>
              )}
              <Badge tone="neutral">
                {sale.pendingPayment
                  ? pendingPaymentLabel(sale.delivery.kind)
                  : oldPlan
                    ? `${plan.count} pagos`
                    : SALE_PAYMENT_METHOD_LABEL[sale.paymentMethod]}
              </Badge>
              {active && toDeliver && sale.delivery.status !== 'entregada' && (
                <Badge tone={sale.delivery.status === 'no_entregada' ? 'danger' : 'warning'}>
                  {DELIVERY_STATUS_LABEL[sale.delivery.status]}
                </Badge>
              )}
              {sale.zone && <Badge tone="info">{sale.zone.name}</Badge>}
            </>
          }
        />
        <div className="space-y-4 p-4">
          <PanelTile
            label="Total"
            value={formatCurrency(sale.total)}
            valueClassName={active ? undefined : 'text-text-tertiary line-through'}
            sub={
              !active
                ? refunded > 0
                  ? `Venta cancelada · se devolvieron ${formatCurrency(refunded)} al cliente`
                  : 'Venta cancelada: no cuenta en ventas ni en cuentas por cobrar'
                : sale.balance > 0
                  ? `Pagado ${formatCurrency(sale.paidAmount)} · saldo ${formatCurrency(sale.balance)}${
                      oldPlan ? ` · ${plan.done}/${plan.count} pagos` : ''
                    }`
                  : 'Pagada por completo'
            }
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Origen">
              {sale.quote && canSeeQuotes ? (
                <a
                  href={`/api/quotes/${sale.quote.id}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                >
                  Cotización <span className="tabular-nums">{sale.quote.folio}</span>
                </a>
              ) : sale.quoteId ? (
                'Cotización'
              ) : (
                'Venta directa'
              )}
            </PanelField>
            <PanelField label="Fecha">
              <span className="tabular-nums">{formatDate(sale.date)}</span>
            </PanelField>
            <PanelField label="Entrega">
              {toDeliver ? (
                <span className="tabular-nums">
                  {sale.delivery.vehicle?.name ?? 'Camioneta'}
                  {sale.delivery.date && ` · ${formatDate(sale.delivery.date)}`}
                </span>
              ) : (
                'Se la llevó'
              )}
            </PanelField>
            {due && (
              <PanelField label={due.label}>
                <span className={overdue ? 'text-danger-text tabular-nums' : 'tabular-nums'}>
                  {due.value}
                </span>
              </PanelField>
            )}
            <PanelField label="Teléfono">
              {sale.customer.phone ? (
                <a href={`tel:${sale.customer.phone}`} className="tabular-nums hover:underline">
                  {sale.customer.phone}
                </a>
              ) : (
                <span className="text-text-tertiary">—</span>
              )}
            </PanelField>
          </dl>
        </div>
        <PanelFoot>
          <span>Vendió</span>
          {sale.user && <Avatar name={sale.user.fullName} size={20} />}
          <span className="text-text-secondary">{sale.user?.fullName ?? 'Sistema'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatDateTime(sale.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      {lead}

      {!active && (
        <PanelSubCard title="Cancelación">
          <p className="text-text-secondary text-sm">
            {sale.cancelReason ?? 'Sin motivo registrado.'}
            {sale.cancelledAt && (
              <span className="text-text-tertiary tabular-nums">
                {' '}
                · {formatDateTime(sale.cancelledAt)}
              </span>
            )}
          </p>
        </PanelSubCard>
      )}

      <PanelSubCard title="Líneas">
        <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
          {sale.lines.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="text-text-primary block truncate text-sm font-semibold">
                  {l.product.name} · {l.presentation.name}
                </span>
                <span className="text-text-tertiary block text-xs tabular-nums">
                  {formatNumber(l.qty)} × {formatCurrency(l.unitPrice)} ·{' '}
                  {PRICE_SOURCE_LABEL[l.priceSource].toLowerCase()}
                  {l.lineDiscountPct > 0 && ` · −${formatNumber(l.lineDiscountPct)} %`}
                </span>
              </span>
              <span className="text-text-primary shrink-0 text-sm font-semibold tabular-nums">
                {formatCurrency(l.subtotal)}
              </span>
            </li>
          ))}
          {sale.globalDiscount > 0 && (
            <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="text-text-secondary">Descuento global</span>
              <span className="text-text-primary tabular-nums">
                −{formatCurrency(sale.globalDiscount)}
              </span>
            </li>
          )}
          <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="text-text-primary font-semibold">Total</span>
            <span className="text-text-primary font-semibold tabular-nums">
              {formatCurrency(sale.total)}
            </span>
          </li>
        </ul>
      </PanelSubCard>

      {toDeliver && (
        <PanelSubCard
          title={`Entrega · ${DELIVERY_STATUS_LABEL[sale.delivery.status].toLowerCase()}`}
          action={
            canMark ? (
              sale.delivery.status !== 'entregada' ? (
                <PanelLinkAction icon={CircleCheck} onClick={() => markDelivered(true)}>
                  {marking ? 'Guardando…' : 'Marcar entregada'}
                </PanelLinkAction>
              ) : (
                <PanelLinkAction icon={Undo2} onClick={() => markDelivered(false)}>
                  {marking ? 'Guardando…' : 'Desmarcar'}
                </PanelLinkAction>
              )
            ) : undefined
          }
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <PanelField label="Camioneta">{sale.delivery.vehicle?.name ?? '—'}</PanelField>
            <PanelField label="Fecha">
              <span className="tabular-nums">
                {sale.delivery.date ? formatDate(sale.delivery.date) : '—'}
              </span>
            </PanelField>
            <div className="col-span-2">
              <PanelField label="Dirección">
                {sale.delivery.address ?? <span className="text-text-tertiary">Sin dirección</span>}
                {sale.delivery.references && (
                  <span className="text-text-tertiary block text-xs">
                    {sale.delivery.references}
                  </span>
                )}
                {sale.delivery.location && (
                  <a
                    href={sale.delivery.location}
                    target="_blank"
                    rel="noreferrer"
                    className="text-text-secondary mt-1 inline-flex items-center gap-1 text-xs hover:underline"
                  >
                    <MapPin className="size-3.5" strokeWidth={1.5} />
                    Abrir en Maps
                  </a>
                )}
              </PanelField>
            </div>
            {sale.delivery.status === 'entregada' && sale.delivery.deliveredAt && (
              <div className="col-span-2">
                <PanelField label="Entregó">
                  <span className="tabular-nums">
                    {sale.delivery.deliveredBy ?? 'Sistema'} ·{' '}
                    {formatDateTime(sale.delivery.deliveredAt)}
                  </span>
                </PanelField>
              </div>
            )}
          </dl>
        </PanelSubCard>
      )}

      {oldPlan && active && (
        <PanelSubCard title={`Plan de pagos · ${plan.done}/${plan.count}`}>
          <ol className="divide-border-subtle -mx-4 -mb-4 divide-y">
            {plan.rows.map((r, i) => (
              <li key={r.seq} className="flex items-start justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="text-text-primary block text-sm font-semibold tabular-nums">
                    {i + 1}. {formatDate(r.dueDate)}
                  </span>
                  <span
                    className={cn(
                      'block text-xs tabular-nums',
                      r.state === 'atrasado'
                        ? 'text-danger-text'
                        : r.state === 'pagado'
                          ? 'text-success-text'
                          : 'text-text-tertiary',
                    )}
                  >
                    {r.state === 'pagado'
                      ? 'Pagado'
                      : r.state === 'atrasado'
                        ? r.covered > 0
                          ? `Atrasado · lleva ${formatCurrency(r.covered)}`
                          : 'Atrasado'
                        : r.state === 'parcial'
                          ? `Lleva ${formatCurrency(r.covered)}`
                          : 'Por pagar'}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 text-sm font-semibold tabular-nums',
                    r.state === 'pagado' ? 'text-text-tertiary' : 'text-text-primary',
                  )}
                >
                  {formatCurrency(r.amount)}
                </span>
              </li>
            ))}
          </ol>
        </PanelSubCard>
      )}

      <PanelSubCard title="Pagos">
        {sale.payments.length === 0 ? (
          <p className="text-text-tertiary text-sm">Todavía no hay pagos registrados.</p>
        ) : (
          <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
            {sale.payments.map((p) => {
              const voided = p.voidedAt !== null;
              const refund = p.kind === 'devolucion';
              return (
                <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                  <span className="min-w-0">
                    <span
                      className={cn(
                        'block text-sm font-semibold',
                        voided ? 'text-text-tertiary line-through' : 'text-text-primary',
                      )}
                    >
                      {PAYMENT_KIND_LABEL[p.kind]} · {MONEY_METHOD_LABEL[p.method].toLowerCase()}
                    </span>
                    <span className="text-text-tertiary block truncate text-xs tabular-nums">
                      {voided ? (
                        <>Anulado{p.voidReason && ` · ${p.voidReason}`}</>
                      ) : (
                        <>
                          {formatDate(p.date)}
                          {p.user && ` · ${p.user.fullName}`}
                          {p.notes && ` · ${p.notes}`}
                        </>
                      )}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 text-sm font-semibold tabular-nums',
                      voided
                        ? 'text-text-tertiary line-through'
                        : refund
                          ? 'text-danger-text'
                          : 'text-text-primary',
                    )}
                  >
                    {refund ? '−' : ''}
                    {formatCurrency(p.amount)}
                  </span>
                </li>
              );
            })}
            {active && sale.balance > 0 && (
              <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="text-text-primary font-semibold">Saldo</span>
                <span className="text-text-primary font-semibold tabular-nums">
                  {formatCurrency(sale.balance)}
                </span>
              </li>
            )}
          </ul>
        )}
      </PanelSubCard>

      {sale.notes && (
        <PanelSubCard title="Notas">
          <p className="text-text-secondary text-sm whitespace-pre-line">{sale.notes}</p>
        </PanelSubCard>
      )}
      {tail}
      <DueDateModal
        sale={changingDue ? sale : null}
        today={today}
        onOpenChange={setChangingDue}
        onSaved={() => router.refresh()}
      />
    </DetailPanelFrame>
  );
}

/** Cuándo se cobra lo que falta: vencimiento, contra entrega o el siguiente pago de un plan viejo. */
function dueField(
  sale: SaleRow,
  plan: PlanProgress,
  overdue: boolean,
): { label: string; value: string } {
  const next = plan.nextDueDate ? formatDate(plan.nextDueDate) : '';
  const late = `${plan.daysLate} ${plan.daysLate === 1 ? 'día' : 'días'}`;
  if (plan.count > 1) {
    return {
      label: overdue ? 'Atrasado desde' : 'Próximo pago',
      value: `${next} · ${formatCurrency(plan.nextDueAmount)}`,
    };
  }
  if (sale.pendingPayment) {
    return {
      label: 'Cobro',
      value: overdue
        ? `Atrasado · ${late}`
        : sale.delivery.kind === 'domicilio'
          ? 'Al entregar'
          : 'Pendiente',
    };
  }
  return { label: overdue ? 'Venció' : 'Vence', value: overdue ? `${next} · ${late}` : next };
}
