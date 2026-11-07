import 'server-only';

import {
  invoiceAttentionOf,
  invoiceLabel,
  toCancelReason,
  toPaymentMethodCode,
  type InvoiceRow,
  type InvoiceSummary,
} from '@/lib/invoices/model';
import { createClient } from '@/lib/supabase/server';

export type { InvoiceRow, InvoiceSummary } from '@/lib/invoices/model';

export const INVOICES_LIMIT = 500;

const INVOICE_SELECT =
  'id, fiscal_uuid, series, number, issued_on, total, payment_method, payment_form, cfdi_use, receiver_rfc, receiver_name, xml_path, pdf_path, notes, status, cancel_reason, cancel_notes, cancelled_at, created_at, customers ( id, name, rfc, tax_name ), author:profiles!invoices_user_id_fkey ( id, full_name ), canceller:profiles!invoices_cancelled_by_fkey ( id, full_name ), invoice_sales ( amount, sales ( id, folio, date, total, status ) )' as const;

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Solo existe para derivar el tipo de fila del select compartido.
function invoiceShape(supabase: Supabase) {
  return supabase.from('invoices').select(INVOICE_SELECT);
}
type InvoiceRecord = NonNullable<Awaited<ReturnType<typeof invoiceShape>>['data']>[number];

function toInvoiceRow(r: InvoiceRecord): InvoiceRow {
  const status = r.status === 'cancelada' ? 'cancelada' : 'vigente';
  const sales = (r.invoice_sales ?? [])
    .flatMap((x) =>
      x.sales
        ? [
            {
              id: x.sales.id,
              folio: x.sales.folio,
              date: x.sales.date,
              total: Number(x.sales.total),
              amount: Number(x.amount),
              cancelled: x.sales.status === 'cancelada',
            },
          ]
        : [],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.folio.localeCompare(b.folio));
  return {
    id: r.id,
    fiscalUuid: r.fiscal_uuid,
    series: r.series,
    number: r.number,
    label: invoiceLabel({ series: r.series, number: r.number, fiscalUuid: r.fiscal_uuid }),
    issuedOn: r.issued_on,
    total: Number(r.total),
    paymentMethod: toPaymentMethodCode(r.payment_method),
    paymentForm: r.payment_form,
    cfdiUse: r.cfdi_use,
    receiverRfc: r.receiver_rfc,
    receiverName: r.receiver_name,
    xmlPath: r.xml_path,
    pdfPath: r.pdf_path,
    notes: r.notes,
    status,
    cancelReason: toCancelReason(r.cancel_reason),
    cancelNotes: r.cancel_notes,
    cancelledAt: r.cancelled_at,
    cancelledBy: r.canceller ? { id: r.canceller.id, fullName: r.canceller.full_name } : null,
    createdAt: r.created_at,
    user: r.author ? { id: r.author.id, fullName: r.author.full_name } : null,
    customer: {
      id: r.customers.id,
      name: r.customers.name,
      rfc: r.customers.rfc,
      taxName: r.customers.tax_name,
    },
    sales,
    attention: invoiceAttentionOf(status, sales),
  };
}

/**
 * Facturas del periodo (por su fecha, vigentes y canceladas) más las vigentes
 * que ya no cuadran con sus pedidos, de cualquier fecha: esas siempre se ven.
 */
export async function listInvoices(period: { from: string; to: string }): Promise<InvoiceRow[]> {
  const supabase = await createClient();
  const [inPeriod, attention] = await Promise.all([
    supabase
      .from('invoices')
      .select(INVOICE_SELECT)
      .gte('issued_on', period.from)
      .lte('issued_on', period.to)
      .order('issued_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(INVOICES_LIMIT),
    supabase.from('invoice_attention').select('invoice_id'),
  ]);
  if (inPeriod.error) throw new Error(`invoices: ${inPeriod.error.message}`);
  if (attention.error) throw new Error(`invoice_attention: ${attention.error.message}`);

  const rows = (inPeriod.data ?? []).map(toInvoiceRow);
  const seen = new Set(rows.map((r) => r.id));
  const missing = (attention.data ?? [])
    .map((a) => a.invoice_id)
    .filter((id): id is string => Boolean(id) && !seen.has(id!));
  if (missing.length > 0) {
    const { data, error } = await supabase
      .from('invoices')
      .select(INVOICE_SELECT)
      .in('id', missing);
    if (error) throw new Error(`invoices: ${error.message}`);
    rows.push(...(data ?? []).map(toInvoiceRow));
  }
  return rows;
}

/** Una factura por su id (la de `?ver=` cuando cae fuera del periodo). */
export async function getInvoice(id: string): Promise<InvoiceRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('invoices')
    .select(INVOICE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`invoices: ${error.message}`);
  return data ? toInvoiceRow(data) : null;
}

/** Lo que el Inicio dice de Facturas: cuánto falta facturar y qué no cuadra. */
export async function getInvoiceSummary(): Promise<InvoiceSummary | null> {
  const supabase = await createClient();
  const [pending, attention] = await Promise.all([
    supabase
      .from('sales')
      .select('total, date')
      .eq('requires_invoice', true)
      .eq('status', 'activa')
      .is('invoice_id', null)
      .order('date', { ascending: true })
      .limit(1000),
    supabase.from('invoice_attention').select('invoice_id', { count: 'exact', head: true }),
  ]);
  // Sin la 0035 (o sin permiso) el Inicio sigue: el bloque no se dibuja.
  if (pending.error || attention.error) return null;
  const rows = pending.data ?? [];
  return {
    pending: rows.length,
    pendingTotal: rows.reduce((sum, r) => sum + Number(r.total), 0),
    oldest: rows[0]?.date ?? null,
    attention: attention.count ?? 0,
  };
}
