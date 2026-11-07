import 'server-only';

import { invoiceLabel, toPaymentMethodCode, type SaleInvoice } from '@/lib/invoices/model';
import {
  isReceivableStatus,
  SALES_LIMIT,
  type CustomerCredit,
  type CustomerHistory,
  type SalePaymentStatus,
  type SaleRow,
} from '@/lib/sales/model';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import { createClient } from '@/lib/supabase/server';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

export type { CustomerCredit, SaleRow } from '@/lib/sales/model';

const SALE_SELECT =
  'id, folio, date, status, payment_method, payment_status, global_discount, subtotal, total, paid_amount, due_date, pending_payment, quote_id, notes, delivery_kind, delivery_status, delivery_date, delivery_address, delivery_references, delivery_location, delivered_at, cancelled_at, cancel_reason, created_at, requires_invoice, invoice_id, invoice:invoices!sales_invoice_id_fkey ( id, fiscal_uuid, series, number, issued_on, total, payment_method, pdf_path, xml_path ), invoice_sales ( invoice_id, amount ), customers ( id, name, contact_name, phone, credit_days, rfc, tax_name, tax_regime, tax_postal_code, cfdi_use, always_invoice ), warehouses!sales_warehouse_id_fkey ( id, name ), vehicle:warehouses!sales_vehicle_id_fkey ( id, name ), deliverer:profiles!sales_delivered_by_fkey ( full_name ), zones ( id, name ), quotes!sales_quote_id_fkey ( id, folio ), profiles!sales_user_id_fkey ( id, full_name ), sale_lines ( id, qty, factor, unit_price, price_source, line_discount_pct, subtotal, sort_order, products ( id, name, base_unit ), product_presentations ( id, name ) ), payments ( id, kind, date, amount, method, notes, created_at, voided_at, void_reason, cash_closing_id, profiles!payments_user_id_fkey ( id, full_name ) ), sale_installments ( seq, due_date, amount )' as const;

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Solo existe para derivar el tipo de fila del select compartido.
function saleShape(supabase: Supabase) {
  return supabase.from('sales').select(SALE_SELECT);
}
type SaleRecord = NonNullable<Awaited<ReturnType<typeof saleShape>>['data']>[number];

function toSaleInvoice(s: SaleRecord): SaleInvoice | null {
  const inv = s.invoice;
  if (!inv) return null;
  const link = (s.invoice_sales ?? []).find((x) => x.invoice_id === inv.id);
  return {
    id: inv.id,
    label: invoiceLabel({ series: inv.series, number: inv.number, fiscalUuid: inv.fiscal_uuid }),
    fiscalUuid: inv.fiscal_uuid,
    issuedOn: inv.issued_on,
    total: Number(inv.total),
    paymentMethod: toPaymentMethodCode(inv.payment_method),
    hasPdf: Boolean(inv.pdf_path),
    hasXml: Boolean(inv.xml_path),
    amount: link ? Number(link.amount) : null,
  };
}

function toSaleRow(s: SaleRecord): SaleRow {
  const total = Number(s.total);
  const paid = Number(s.paid_amount);
  return {
    id: s.id,
    folio: s.folio,
    date: s.date,
    status: s.status,
    paymentMethod: s.payment_method,
    paymentStatus: s.payment_status,
    customer: {
      id: s.customers.id,
      name: s.customers.name,
      contactName: s.customers.contact_name,
      phone: s.customers.phone,
      creditDays: s.customers.credit_days,
      tax: {
        rfc: s.customers.rfc,
        taxName: s.customers.tax_name,
        taxRegime: s.customers.tax_regime,
        taxPostalCode: s.customers.tax_postal_code,
        cfdiUse: s.customers.cfdi_use,
        alwaysInvoice: s.customers.always_invoice,
      },
    },
    requiresInvoice: s.requires_invoice,
    invoice: toSaleInvoice(s),
    warehouse: { id: s.warehouses.id, name: s.warehouses.name },
    delivery: {
      kind: s.delivery_kind,
      status: s.delivery_status,
      vehicle: s.vehicle ? { id: s.vehicle.id, name: s.vehicle.name } : null,
      date: s.delivery_date,
      address: s.delivery_address,
      references: s.delivery_references,
      location: s.delivery_location,
      deliveredAt: s.delivered_at,
      deliveredBy: s.deliverer?.full_name ?? null,
    },
    zone: s.zones ? { id: s.zones.id, name: s.zones.name } : null,
    globalDiscount: Number(s.global_discount),
    subtotal: Number(s.subtotal),
    total,
    paidAmount: paid,
    balance: s.status === 'cancelada' ? 0 : Math.round((total - paid) * 100) / 100,
    dueDate: s.due_date,
    pendingPayment: s.pending_payment,
    installments: [...(s.sale_installments ?? [])]
      .sort((a, b) => a.seq - b.seq)
      .map((i) => ({ seq: i.seq, dueDate: i.due_date, amount: Number(i.amount) })),
    quoteId: s.quote_id,
    quote: s.quotes ? { id: s.quotes.id, folio: s.quotes.folio } : null,
    notes: s.notes,
    cancelledAt: s.cancelled_at,
    cancelReason: s.cancel_reason,
    createdAt: s.created_at,
    user: s.profiles ? { id: s.profiles.id, fullName: s.profiles.full_name } : null,
    lines: [...(s.sale_lines ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({
        id: l.id,
        product: { id: l.products.id, name: l.products.name, baseUnit: l.products.base_unit },
        presentation: { id: l.product_presentations.id, name: l.product_presentations.name },
        qty: Number(l.qty),
        factor: Number(l.factor),
        unitPrice: Number(l.unit_price),
        priceSource: l.price_source,
        lineDiscountPct: Number(l.line_discount_pct),
        subtotal: Number(l.subtotal ?? 0),
      })),
    payments: [...(s.payments ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((p) => ({
        id: p.id,
        kind: p.kind,
        date: p.date,
        amount: Number(p.amount),
        method: p.method,
        notes: p.notes,
        createdAt: p.created_at,
        user: p.profiles ? { id: p.profiles.id, fullName: p.profiles.full_name } : null,
        voidedAt: p.voided_at,
        voidReason: p.void_reason,
        cashClosingId: p.cash_closing_id,
      })),
  };
}

export type SaleFilters = {
  from: string;
  to: string;
  paymentStatus?: SalePaymentStatus;
  customerId?: string;
  paymentMethod?: SalePaymentMethod;
  zoneId?: string;
  search?: string;
};

/** Ventas del periodo con líneas y pagos, más recientes primero (RLS: ventas o cobranza). */
export async function listSales(filters: SaleFilters): Promise<SaleRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from('sales')
    .select(SALE_SELECT)
    .gte('date', filters.from)
    .lte('date', filters.to)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(SALES_LIMIT);
  if (filters.paymentStatus) query = query.eq('payment_status', filters.paymentStatus);
  if (filters.customerId) query = query.eq('customer_id', filters.customerId);
  if (filters.paymentMethod) query = query.eq('payment_method', filters.paymentMethod);
  if (filters.zoneId) query = query.eq('zone_id', filters.zoneId);

  if (filters.search?.trim()) {
    // Quote PostgREST values and escape LIKE wildcards so input stays literal.
    const pattern = `%${filters.search.trim().replace(/[\\%_]/g, '\\$&')}%`;
    const customerIds: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: matches, error: customerError } = await supabase
        .from('customers')
        .select('id')
        .ilike('name', pattern)
        .order('id')
        .range(offset, offset + 999);
      if (customerError) throw new Error(`sales search: ${customerError.message}`);
      customerIds.push(...(matches ?? []).map((customer) => customer.id));
      if (!matches || matches.length < 1000) break;
    }
    const folioFilter = `folio.ilike.${JSON.stringify(pattern)}`;
    query = customerIds.length
      ? query.or(`${folioFilter},customer_id.in.(${customerIds.join(',')})`)
      : query.ilike('folio', pattern);
  }

  const { data, error } = await query;
  if (error) throw new Error(`sales: ${error.message}`);
  return (data ?? []).map(toSaleRow);
}

export async function getSale(id: string): Promise<SaleRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('sales')
    .select(SALE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`sales: ${error.message}`);
  return data ? toSaleRow(data) : null;
}

const PAID_WINDOW_DAYS = 60;

/**
 * Ventas a crédito activas para Cuentas por cobrar: todas las que tienen
 * saldo, más las liquidadas en los últimos 60 días. Primero lo que vence antes.
 */
export async function listCreditSales(today: string): Promise<SaleRow[]> {
  const supabase = await createClient();
  const sinceIso = toIsoDate(addDays(parseIsoDate(today), -PAID_WINDOW_DAYS));

  const { data, error } = await supabase
    .from('sales')
    .select(SALE_SELECT)
    .eq('payment_method', 'credito')
    .eq('status', 'activa')
    .or(`payment_status.neq.pagado,date.gte.${sinceIso}`)
    .order('due_date', { ascending: true })
    .limit(SALES_LIMIT);
  if (error) throw new Error(`sales: ${error.message}`);
  return (data ?? []).map(toSaleRow);
}

/**
 * Pedidos por facturar (0035): vigentes, con «requiere factura» y sin factura
 * vigente. Los más viejos primero: la factura de un mes se hace en ese mes.
 */
export async function listSalesToInvoice(): Promise<SaleRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('sales')
    .select(SALE_SELECT)
    .eq('requires_invoice', true)
    .eq('status', 'activa')
    .is('invoice_id', null)
    .order('date', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(SALES_LIMIT);
  if (error) throw new Error(`sales: ${error.message}`);
  return (data ?? []).map(toSaleRow);
}

/** Ventas por id, para la ficha de una factura (sus pedidos con líneas y pagos). */
export async function listSalesByIds(ids: string[]): Promise<SaleRow[]> {
  if (ids.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from('sales').select(SALE_SELECT).in('id', ids);
  if (error) throw new Error(`sales: ${error.message}`);
  return (data ?? []).map(toSaleRow);
}

/** Atraso más viejo por cliente (días), para el aviso al venderle. */
export async function listCustomerOverdueDays(): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('receivables')
    .select('customer_id, days_late')
    .gt('overdue_amount', 0);
  if (error) throw new Error(`receivables: ${error.message}`);
  const days: Record<string, number> = {};
  for (const r of data ?? []) {
    if (!r.customer_id) continue;
    days[r.customer_id] = Math.max(days[r.customer_id] ?? 0, Number(r.days_late ?? 0));
  }
  return days;
}

/** Saldo por cliente (vista `customer_balances`) para el aviso de límite de crédito. */
export async function listCustomerCredit(): Promise<CustomerCredit[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customer_balances')
    .select('customer_id, balance, overdue_balance');
  if (error) throw new Error(`customer_balances: ${error.message}`);
  return (data ?? []).flatMap((r) =>
    r.customer_id
      ? [
          {
            customerId: r.customer_id,
            balance: Number(r.balance ?? 0),
            overdueBalance: Number(r.overdue_balance ?? 0),
          },
        ]
      : [],
  );
}

const HISTORY_LIMIT = 30;

/**
 * Historial y adeudos de un cliente para las tabs de su ficha. Cada bloque
 * respeta la RLS: sin permiso llega vacío.
 */
export async function getCustomerHistory(customerId: string): Promise<CustomerHistory> {
  const supabase = await createClient();
  const [receivables, sales, quotes, payments] = await Promise.all([
    supabase
      .from('receivables')
      .select(
        'sale_id, folio, date, total, paid_amount, balance, due_date, days_late, status, installments_count, installments_done, next_due_date, overdue_amount, pending_payment',
      )
      .eq('customer_id', customerId)
      .gt('balance', 0)
      .order('due_date', { ascending: true }),
    supabase
      .from('sales')
      .select('id, folio, date, total, status, payment_status')
      .eq('customer_id', customerId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(HISTORY_LIMIT),
    supabase
      .from('quotes')
      .select('id, folio, date, total')
      .eq('customer_id', customerId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(HISTORY_LIMIT),
    supabase
      .from('payments')
      .select('id, kind, date, amount, method, created_at, sales!inner ( folio, customer_id )')
      .eq('sales.customer_id', customerId)
      .is('voided_at', null)
      .order('created_at', { ascending: false })
      .limit(HISTORY_LIMIT),
  ]);

  const open = (receivables.data ?? []).flatMap((r) =>
    r.sale_id && r.folio && r.date
      ? [
          {
            saleId: r.sale_id,
            folio: r.folio,
            date: r.date,
            dueDate: r.due_date,
            customer: { id: customerId, name: '', phone: null },
            total: Number(r.total ?? 0),
            paidAmount: Number(r.paid_amount ?? 0),
            balance: Number(r.balance ?? 0),
            daysLate: Number(r.days_late ?? 0),
            status: isReceivableStatus(r.status) ? r.status : ('pendiente' as const),
            installmentsCount: Number(r.installments_count ?? 0),
            installmentsDone: Number(r.installments_done ?? 0),
            nextDueDate: r.next_due_date,
            overdueAmount: Number(r.overdue_amount ?? 0),
            pendingPayment: Boolean(r.pending_payment),
          },
        ]
      : [],
  );

  return {
    balance: open.reduce((sum, r) => sum + r.balance, 0),
    overdueBalance: open.reduce((sum, r) => sum + r.overdueAmount, 0),
    receivables: open,
    sales: (sales.data ?? []).map((s) => ({
      id: s.id,
      folio: s.folio,
      date: s.date,
      total: Number(s.total),
      status: s.status,
      paymentStatus: s.payment_status,
    })),
    quotes: (quotes.data ?? []).map((c) => ({
      id: c.id,
      folio: c.folio,
      date: c.date,
      total: Number(c.total),
    })),
    payments: (payments.data ?? []).map((p) => ({
      id: p.id,
      kind: p.kind,
      date: p.date,
      amount: Number(p.amount),
      method: p.method,
      saleFolio: p.sales.folio,
    })),
  };
}
