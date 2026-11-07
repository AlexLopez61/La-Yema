import 'server-only';

import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { isOrderedSource } from '@/lib/orders/model';
import {
  effectiveQuoteStatus,
  isLostReason,
  isQuoteStatus,
  QUOTES_LIMIT,
  type PrintableQuote,
  type QuoteRow,
  type SalePaymentMethod,
} from '@/lib/quotes/model';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

export type { PrintableQuote, QuoteRow } from '@/lib/quotes/model';

const QUOTE_SELECT =
  'id, folio, date, valid_until, status, proposed_payment, global_discount, subtotal, total, location, address, delivery_references, delivery_kind, delivery_date, delivery_address_id, delivery_zone_id, lost_reason, lost_notes, lost_at, ordered_at, ordered_source, ordered_notes, notes, public_token, sale_id, created_at, requires_invoice, customers ( id, name, contact_name, phone ), vehicle:warehouses ( id, name ), profiles!quotes_user_id_fkey ( id, full_name ), quote_lines ( id, qty, unit_price, price_source, line_discount_pct, subtotal, sort_order, products ( id, name, base_unit ), product_presentations ( id, name ) )' as const;

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Solo existe para derivar el tipo de fila del select compartido.
function quoteShape(supabase: Supabase) {
  return supabase.from('quotes').select(QUOTE_SELECT);
}
type QuoteRecord = NonNullable<Awaited<ReturnType<typeof quoteShape>>['data']>[number];

function toQuoteRow(q: QuoteRecord, today: string): QuoteRow {
  return {
    id: q.id,
    folio: q.folio,
    date: q.date,
    validUntil: q.valid_until,
    status: effectiveQuoteStatus(q.status, q.valid_until, today),
    customer: {
      id: q.customers.id,
      name: q.customers.name,
      contactName: q.customers.contact_name,
      phone: q.customers.phone,
    },
    proposedPayment: q.proposed_payment,
    globalDiscount: Number(q.global_discount),
    subtotal: Number(q.subtotal),
    total: Number(q.total),
    location: q.location,
    address: q.address,
    deliveryReferences: q.delivery_references,
    delivery: {
      kind: q.delivery_kind,
      vehicle: q.vehicle ? { id: q.vehicle.id, name: q.vehicle.name } : null,
      date: q.delivery_date,
      addressId: q.delivery_address_id,
      zoneId: q.delivery_zone_id,
    },
    lost: isLostReason(q.lost_reason)
      ? { reason: q.lost_reason, notes: q.lost_notes, at: q.lost_at }
      : null,
    orderedAt: q.ordered_at,
    orderedSource: isOrderedSource(q.ordered_source) ? q.ordered_source : null,
    orderedNotes: q.ordered_notes,
    notes: q.notes,
    requiresInvoice: q.requires_invoice,
    publicToken: q.public_token,
    saleId: q.sale_id,
    createdAt: q.created_at,
    user: q.profiles ? { id: q.profiles.id, fullName: q.profiles.full_name } : null,
    lines: [...(q.quote_lines ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({
        id: l.id,
        product: { id: l.products.id, name: l.products.name, baseUnit: l.products.base_unit },
        presentation: { id: l.product_presentations.id, name: l.product_presentations.name },
        qty: Number(l.qty),
        unitPrice: Number(l.unit_price),
        priceSource: l.price_source,
        lineDiscountPct: Number(l.line_discount_pct),
        subtotal: Number(l.subtotal ?? 0),
      })),
  };
}

/** Cotizaciones más recientes con sus líneas (RLS: `cotizaciones.ver`). */
export async function listQuotes(): Promise<QuoteRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('quotes')
    .select(QUOTE_SELECT)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(QUOTES_LIMIT);
  if (error) throw new Error(`quotes: ${error.message}`);
  const today = todayIsoEnMexico();
  return (data ?? []).map((q) => toQuoteRow(q, today));
}

export async function getQuote(id: string): Promise<QuoteRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('quotes')
    .select(QUOTE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`quotes: ${error.message}`);
  return data ? toQuoteRow(data, todayIsoEnMexico()) : null;
}

/** Customer-scoped lookup, independent of the list's recent-document limit. */
export async function listPendingCustomerQuotes(customerId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('quotes')
    .select(QUOTE_SELECT)
    .eq('customer_id', customerId)
    .is('sale_id', null)
    .in('status', ['borrador', 'enviada'])
    .order('date', { ascending: false })
    .order('id')
    .limit(21);
  if (error) throw new Error(`pending quotes: ${error.message}`);
  const today = todayIsoEnMexico();
  return {
    quotes: (data ?? []).slice(0, 20).map((q) => toQuoteRow(q, today)),
    hasMore: (data?.length ?? 0) > 20,
  };
}

function text(value: Json | undefined): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * Cotización por token público (RPC `get_public_quote`, ejecutable sin
 * sesión). `null` si el token no existe.
 */
export async function getPublicQuote(token: string): Promise<PrintableQuote | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('get_public_quote', { p_token: token });
  if (error) throw new Error(`get_public_quote: ${error.message}`);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const customer =
    data.customer && typeof data.customer === 'object' && !Array.isArray(data.customer)
      ? data.customer
      : {};
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const status = text(data.status);
  const payment = text(data.proposed_payment);

  return {
    id: String(data.id),
    folio: String(data.folio),
    date: String(data.date),
    validUntil: String(data.valid_until),
    status: isQuoteStatus(status) ? status : 'borrador',
    acceptedAt: text(data.accepted_at),
    acceptedNotes: text(data.accepted_notes),
    customer: {
      name: text(customer.name) ?? '—',
      contactName: text(customer.contact_name),
      phone: text(customer.phone),
    },
    seller: text(data.seller),
    proposedPayment: payment as SalePaymentMethod | null,
    globalDiscount: Number(data.global_discount ?? 0),
    subtotal: Number(data.subtotal ?? 0),
    total: Number(data.total ?? 0),
    location: text(data.location),
    address: text(data.address),
    deliveryReferences: text(data.delivery_references),
    notes: text(data.notes),
    lines: lines.flatMap((l) =>
      l && typeof l === 'object' && !Array.isArray(l)
        ? [
            {
              product: text(l.product) ?? '',
              presentation: text(l.presentation) ?? '',
              qty: Number(l.qty ?? 0),
              unitPrice: Number(l.unit_price ?? 0),
              lineDiscountPct: Number(l.line_discount_pct ?? 0),
              subtotal: Number(l.subtotal ?? 0),
            },
          ]
        : [],
    ),
  };
}
