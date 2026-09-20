'use client';

/**
 * M3 · Ficha de venta en panel: hero con cliente, folio y estado de pago; tile
 * del total con lo pagado y el saldo; líneas, pagos y notas. La primaria es lo
 * que se puede hacer ahora: «Registrar abono» si hay saldo
 * (`cobranza.registrar_abono`), si no «Editar» (`ventas.modificar`). «Cancelar
 * venta» aparece con `ventas.cancelar` aunque haya pagos: el modal explica si
 * el cobro se anula o se devuelve. Los pagos anulados se muestran tachados y
 * las devoluciones con signo negativo.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { Ban, FileText, HandCoins, Pencil, Receipt } from 'lucide-react';

import { IconCircle } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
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
import {
  PAYMENT_KIND_LABEL,
  refundedAmount,
  SALE_PAYMENT_STATUS_LABEL,
  SALE_PAYMENT_STATUS_TONE,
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
}) {
  const headingId = React.useId();
  const active = sale.status === 'activa';
  const payable = active && sale.balance > 0 && canPay;
  const editable = active && canEdit;
  const cancellable = active && canCancel;
  const refunded = refundedAmount(sale.payments);
  const overdue = active && sale.balance > 0 && sale.dueDate !== null && sale.dueDate < today;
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
  if (sale.quote) {
    menu.push(
      <DropdownMenuItem key="quote" asChild>
        <Link href={`/cotizaciones?ver=${sale.quote.id}` as Route}>
          <FileText />
          Ver cotización {sale.quote.folio}
        </Link>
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
              <span className="font-mono">{sale.folio}</span>
              {sale.customer.businessName && ` · ${sale.customer.businessName}`}
            </>
          }
          badges={
            <>
              {active ? (
                <Badge tone={overdue ? 'danger' : tone}>
                  {overdue ? 'Vencida' : SALE_PAYMENT_STATUS_LABEL[sale.paymentStatus]}
                </Badge>
              ) : (
                <Badge tone="danger">Cancelada</Badge>
              )}
              <Badge tone="neutral">{SALE_PAYMENT_METHOD_LABEL[sale.paymentMethod]}</Badge>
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
                  ? `Pagado ${formatCurrency(sale.paidAmount)} · saldo ${formatCurrency(sale.balance)}`
                  : 'Pagada por completo'
            }
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Fecha">
              <span className="tabular-nums">{formatDate(sale.date)}</span>
            </PanelField>
            <PanelField label="Entregó">{sale.warehouse.name}</PanelField>
            {sale.dueDate && (
              <PanelField label={overdue ? 'Venció el' : 'Vence el'}>
                <span className={overdue ? 'text-danger-text tabular-nums' : 'tabular-nums'}>
                  {formatDate(sale.dueDate)}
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
                <span className="text-text-primary block truncate text-sm font-medium">
                  {l.product.name} · {l.presentation.name}
                </span>
                <span className="text-text-tertiary block text-xs tabular-nums">
                  {formatNumber(l.qty)} × {formatCurrency(l.unitPrice)} ·{' '}
                  {PRICE_SOURCE_LABEL[l.priceSource].toLowerCase()}
                  {l.lineDiscountPct > 0 && ` · −${formatNumber(l.lineDiscountPct)} %`}
                </span>
              </span>
              <span className="text-text-primary shrink-0 text-sm font-medium tabular-nums">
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
            <span className="text-text-primary font-medium">Total</span>
            <span className="text-text-primary font-semibold tabular-nums">
              {formatCurrency(sale.total)}
            </span>
          </li>
        </ul>
      </PanelSubCard>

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
                        'block text-sm font-medium',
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
                      'shrink-0 text-sm font-medium tabular-nums',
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
                <span className="text-text-primary font-medium">Saldo</span>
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
    </DetailPanelFrame>
  );
}
