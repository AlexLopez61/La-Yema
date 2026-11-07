import 'server-only';

import { isOrderInvoiceStatus } from '@/lib/invoices/model';
import { isLostReason, isQuoteStatus, type SalePaymentMethod } from '@/lib/quotes/model';
import {
  isOrderedSource,
  isOrderStage,
  OPEN_STAGES,
  QUOTE_ONLY_STAGES,
  type OrderRow,
  type TimelineEvent,
} from '@/lib/orders/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import type { DeliveryKind, DeliveryStatus } from '@/lib/sales/model';
import { createClient } from '@/lib/supabase/server';

export type { OrderRow } from '@/lib/orders/model';

/** Tope de filas: las abiertas (todas) más las del periodo. */
export const ORDERS_LIMIT = 1000;

type Supabase = Awaited<ReturnType<typeof createClient>>;

function ordersShape(supabase: Supabase) {
  return supabase.from('orders').select('*');
}
type OrderRecord = NonNullable<Awaited<ReturnType<typeof ordersShape>>['data']>[number];

const PAYMENT_METHODS: SalePaymentMethod[] = ['efectivo', 'transferencia', 'tarjeta', 'credito'];
const DELIVERY_STATUSES: DeliveryStatus[] = [
  'por_entregar',
  'en_camino',
  'entregada',
  'no_entregada',
];

export function toOrderRow(r: OrderRecord): OrderRow | null {
  if (!r.id || !isOrderStage(r.stage)) return null;
  const method = PAYMENT_METHODS.find((m) => m === r.payment_method) ?? null;
  const kind: DeliveryKind | null =
    r.delivery_kind === 'mostrador' || r.delivery_kind === 'domicilio' ? r.delivery_kind : null;
  return {
    id: r.id,
    quote:
      r.quote_id && r.quote_folio && isQuoteStatus(r.quote_status)
        ? {
            id: r.quote_id,
            folio: r.quote_folio,
            status: r.quote_status,
            validUntil: r.valid_until,
            lostReason: isLostReason(r.lost_reason) ? r.lost_reason : null,
          }
        : null,
    sale:
      r.sale_id && r.sale_folio
        ? {
            id: r.sale_id,
            folio: r.sale_folio,
            cancelled: r.sale_status === 'cancelada',
            paymentMethod: method,
            pendingPayment: Boolean(r.pending_payment),
          }
        : null,
    customer: {
      id: r.customer_id,
      name: r.customer_name ?? '—',
      contactName: r.customer_contact,
      phone: r.customer_phone,
    },
    date: r.date ?? '',
    createdAt: r.created_at ?? '',
    updatedAt: r.updated_at,
    total: Number(r.total ?? 0),
    paidAmount: Number(r.paid_amount ?? 0),
    balance: Number(r.balance ?? 0),
    delivery: {
      kind,
      status: DELIVERY_STATUSES.find((s) => s === r.delivery_status) ?? null,
      date: r.delivery_date,
      deliveredAt: r.delivered_at,
      vehicleName: r.vehicle_name,
    },
    zone: r.zone_id && r.zone_name ? { id: r.zone_id, name: r.zone_name } : null,
    overdueAmount: Number(r.overdue_amount ?? 0),
    daysLate: Number(r.days_late ?? 0),
    nextDueDate: r.next_due_date,
    stage: r.stage,
    orderedAt: r.ordered_at,
    orderedSource: isOrderedSource(r.ordered_source) ? r.ordered_source : null,
    createdBy: r.created_by,
    createdByName: r.created_by_name,
    requiresInvoice: Boolean(r.requires_invoice),
    invoiceStatus: isOrderInvoiceStatus(r.invoice_status) ? r.invoice_status : null,
    invoiceId: r.invoice_id,
  };
}

/**
 * Pedidos abiertos (de cualquier fecha) más los del periodo, sin lo que el
 * cliente todavía no aprueba (eso vive en Cotizaciones). RLS de cada tabla
 * (vista `security_invoker`): quien solo ve ventas no ve cotizaciones.
 */
export async function listOrders(period: { from: string; to: string }): Promise<OrderRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .not('stage', 'in', `(${QUOTE_ONLY_STAGES.join(',')})`)
    .or(`stage.in.(${OPEN_STAGES.join(',')}),and(date.gte.${period.from},date.lte.${period.to})`)
    .order('created_at', { ascending: false })
    .limit(ORDERS_LIMIT);
  if (error) throw new Error(`orders: ${error.message}`);
  return (data ?? []).flatMap((r) => toOrderRow(r) ?? []);
}

/** Días hacia atrás que «Vencidas» sigue mostrando una cotización vencida. */
export const EXPIRED_WINDOW_DAYS = 30;

/**
 * Cotizaciones (los pedidos que nacieron de una): las abiertas y las aceptadas
 * sin confirmar de cualquier fecha, las vencidas de los últimos 30 días y las
 * del periodo (`cotizaciones.ver` por la RLS).
 */
export async function listQuoteOrders(
  period: { from: string; to: string },
  today: string,
): Promise<OrderRow[]> {
  const supabase = await createClient();
  const expiredSince = toIsoDate(addDays(parseIsoDate(today), -EXPIRED_WINDOW_DAYS));
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .not('quote_id', 'is', null)
    .or(
      [
        'stage.in.(cotizacion,pedido)',
        `and(stage.eq.vencida,valid_until.gte.${expiredSince})`,
        `and(date.gte.${period.from},date.lte.${period.to})`,
      ].join(','),
    )
    .order('created_at', { ascending: false })
    .limit(ORDERS_LIMIT);
  if (error) throw new Error(`orders: ${error.message}`);
  return (data ?? []).flatMap((r) => toOrderRow(r) ?? []);
}

/** Un pedido por su id, el de su cotización o el de su venta (enlaces viejos). */
export async function getOrder(id: string): Promise<OrderRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .or(`id.eq.${id},quote_id.eq.${id},sale_id.eq.${id}`)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`orders: ${error.message}`);
  return data ? toOrderRow(data) : null;
}

/** Historial del pedido (RPC `order_timeline`), más reciente primero. */
export async function getOrderTimeline(
  quoteId: string | null,
  saleId: string | null,
): Promise<TimelineEvent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('order_timeline', {
    p_quote_id: quoteId ?? undefined,
    p_sale_id: saleId ?? undefined,
  });
  if (error) throw new Error(`order_timeline: ${error.message}`);
  if (!Array.isArray(data)) return [];
  return data.flatMap((e) =>
    e && typeof e === 'object' && !Array.isArray(e) && typeof e.action === 'string'
      ? [
          {
            at: String(e.at ?? ''),
            action: e.action,
            entity: String(e.entity ?? ''),
            metadata:
              e.metadata && typeof e.metadata === 'object' && !Array.isArray(e.metadata)
                ? (e.metadata as Record<string, unknown>)
                : {},
            user: typeof e.user === 'string' ? e.user : null,
          },
        ]
      : [],
  );
}
