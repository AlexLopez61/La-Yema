'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requireAnyPermission, requirePermission } from '@/lib/auth/requirePermission';
import { parseCfdiXml, type ParsedCfdi } from '@/lib/invoices/cfdi';
import {
  INVOICE_BUCKET,
  INVOICE_FILE_TYPES,
  invoiceFileProblem,
  type InvoiceFileKind,
  type TaxData,
} from '@/lib/invoices/model';
import {
  cancelInvoiceSchema,
  registerInvoiceSchema,
  taxDataSchema,
  type CancelInvoiceInput,
  type TaxDataInput,
} from '@/lib/invoices/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

type Supabase = Awaited<ReturnType<typeof createClient>>;

function revalidateInvoices() {
  for (const path of ['/facturas', '/pedidos', '/cuentas-por-cobrar', '/clientes', '/']) {
    revalidatePath(path);
  }
}

/** Errores de la RPC que pertenecen a un campo del formulario. */
const FIELD_BY_ERROR: Record<string, string> = {
  invalid_fiscal_uuid: 'fiscalUuid',
  fiscal_uuid_taken: 'fiscalUuid',
  invalid_invoice_date: 'issuedOn',
  invalid_invoice_total: 'total',
  invalid_payment_method: 'paymentMethod',
  invalid_payment_form: 'paymentForm',
  invalid_cfdi_use: 'cfdiUse',
  invalid_rfc: 'receiverRfc',
  invalid_invoice_folio: 'number',
  invalid_tax_name: 'receiverName',
};

/** Mensaje con el folio que viene en `detail` (la venta que estorba). */
function saleErrorMessage(error: { message: string; details?: string | null }): string {
  const folio = error.details?.trim();
  if (folio && error.message === 'sale_already_invoiced')
    return `${folio} ya tiene una factura vigente.`;
  if (folio && error.message === 'sale_cancelled') return `${folio} está cancelada: no se factura.`;
  return rpcErrorMessage(error);
}

// ----------------------------------------------------------------------------
// Datos fiscales del cliente y «requiere factura»
// ----------------------------------------------------------------------------

/** Guarda los datos fiscales del cliente desde la nota, el pedido o Facturas. */
export async function saveCustomerTaxDataAction(
  input: TaxDataInput,
): Promise<ActionResult<TaxData>> {
  const auth = await requireAnyPermission([
    'clientes.editar',
    'facturas.registrar',
    'ventas.crear',
    'cotizaciones.crear',
    'cotizaciones.editar',
  ]);
  if (!auth.ok) return auth;

  const parsed = taxDataSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_customer_tax_data', {
    p_customer_id: v.customerId,
    payload: {
      rfc: v.rfc ?? null,
      tax_name: v.taxName ?? null,
      tax_regime: v.taxRegime ?? null,
      tax_postal_code: v.taxPostalCode ?? null,
      cfdi_use: v.cfdiUse ?? null,
      ...(v.alwaysInvoice === undefined ? {} : { always_invoice: v.alwaysInvoice }),
    } as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    const field = (
      {
        invalid_rfc: 'rfc',
        invalid_tax_name: 'taxName',
        invalid_tax_regime: 'taxRegime',
        invalid_postal_code: 'taxPostalCode',
        invalid_cfdi_use: 'cfdiUse',
      } as Record<string, string>
    )[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }

  const r = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const str = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : null);
  revalidateInvoices();
  return ok({
    rfc: str('rfc'),
    taxName: str('tax_name'),
    taxRegime: str('tax_regime'),
    taxPostalCode: str('tax_postal_code'),
    cfdiUse: str('cfdi_use'),
    alwaysInvoice: r.always_invoice === true,
  });
}

/** Pide o quita la factura de un pedido ya confirmado (RPC `set_sale_requires_invoice`). */
export async function setSaleRequiresInvoiceAction(
  saleId: string,
  required: boolean,
): Promise<ActionResult<void>> {
  const auth = await requireAnyPermission([
    'facturas.registrar',
    'ventas.modificar',
    'ventas.crear',
  ]);
  if (!auth.ok) return auth;
  if (!z.uuid().safeParse(saleId).success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_sale_requires_invoice', {
    p_sale_id: saleId,
    p_required: required,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateInvoices();
  return ok(undefined);
}

// ----------------------------------------------------------------------------
// Archivos
// ----------------------------------------------------------------------------

function fileFrom(formData: FormData, key: string): File | null {
  const value = formData.get(key);
  return value instanceof File && value.size > 0 ? value : null;
}

/** Lee y revisa el XML: debe ser un CFDI de ingreso timbrado. */
async function readCfdi(file: File): Promise<ActionResult<ParsedCfdi>> {
  const parsed = parseCfdiXml(await file.text());
  if (!parsed) return fail('El XML no es una factura (CFDI).');
  if (!parsed.fiscalUuid) return fail('El XML no está timbrado: no trae folio fiscal.');
  if (parsed.type && parsed.type !== 'I') {
    return fail(
      'El XML no es una factura de venta (es un complemento de pago, nota de crédito u otro).',
    );
  }
  return ok(parsed);
}

async function uploadInvoiceFile(
  supabase: Supabase,
  file: File,
  kind: InvoiceFileKind,
  { customerId, fiscalUuid }: { customerId: string; fiscalUuid: string },
): Promise<ActionResult<string>> {
  const spec = INVOICE_FILE_TYPES[kind];
  const path = `factura/${customerId}/${fiscalUuid}-${crypto.randomUUID().slice(0, 8)}.${spec.ext}`;
  const { error } = await supabase.storage
    .from(INVOICE_BUCKET)
    .upload(path, file, { contentType: spec.mime, upsert: false });
  if (error) {
    console.error(`storage: upload ${INVOICE_BUCKET}/${path}`, error.message);
    return fail(`No se pudo guardar el ${spec.label}. Revisa la conexión e inténtalo de nuevo.`);
  }
  return ok(path);
}

async function removeInvoiceFiles(supabase: Supabase, paths: (string | null)[]): Promise<void> {
  const list = paths.filter((p): p is string => Boolean(p));
  if (list.length === 0) return;
  const { error } = await supabase.storage.from(INVOICE_BUCKET).remove(list);
  if (error) console.error(`storage: remove ${INVOICE_BUCKET}`, error.message);
}

// ----------------------------------------------------------------------------
// Registrar, cancelar y completar
// ----------------------------------------------------------------------------

export type RegisterInvoiceOutcome =
  | { outcome: 'done'; invoiceId: string; label: string; sales: number }
  | {
      outcome: 'confirm';
      reasons: ('total' | 'rfc')[];
      total: number;
      salesTotal: number;
      receiverRfc: string | null;
      customerRfc: string | null;
    };

/**
 * Registra una factura hecha fuera (RPC `register_invoice`). FormData:
 * `payload` (JSON de `RegisterInvoiceInput`) y, opcionales, `xml` y `pdf`. El
 * XML se vuelve a leer aquí: su folio fiscal debe ser el que se registra.
 */
export async function registerInvoiceAction(
  formData: FormData,
): Promise<ActionResult<RegisterInvoiceOutcome>> {
  const auth = await requirePermission('facturas.registrar');
  if (!auth.ok) return auth;

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get('payload') ?? ''));
  } catch {
    return fail(INVALID_DATA_MESSAGE);
  }
  const parsed = registerInvoiceSchema.safeParse(raw);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const xml = fileFrom(formData, 'xml');
  const pdf = fileFrom(formData, 'pdf');
  for (const [kind, file] of [
    ['xml', xml],
    ['pdf', pdf],
  ] as const) {
    if (!file) continue;
    const problem = invoiceFileProblem(kind, file);
    if (problem) return fail(problem, { [kind]: problem });
  }
  if (xml) {
    const cfdi = await readCfdi(xml);
    if (!cfdi.ok) return fail(cfdi.error, { xml: cfdi.error });
    if (cfdi.data.fiscalUuid !== v.fiscalUuid) {
      const message = `El XML es de otra factura: su folio fiscal es ${cfdi.data.fiscalUuid}.`;
      return fail(message, { fiscalUuid: message });
    }
  }

  const supabase = await createClient();
  // La carpeta es la del cliente; la RPC revisa que todos los pedidos sean suyos.
  const { data: first, error: saleError } = await supabase
    .from('sales')
    .select('customer_id')
    .eq('id', v.saleIds[0]!)
    .maybeSingle();
  if (saleError || !first) return fail('El pedido no existe.');

  const where = { customerId: first.customer_id, fiscalUuid: v.fiscalUuid };
  const uploaded: string[] = [];
  let xmlPath: string | null = null;
  let pdfPath: string | null = null;
  if (xml) {
    const up = await uploadInvoiceFile(supabase, xml, 'xml', where);
    if (!up.ok) return up;
    xmlPath = up.data;
    uploaded.push(up.data);
  }
  if (pdf) {
    const up = await uploadInvoiceFile(supabase, pdf, 'pdf', where);
    if (!up.ok) {
      await removeInvoiceFiles(supabase, uploaded);
      return up;
    }
    pdfPath = up.data;
    uploaded.push(up.data);
  }

  const { data, error } = await supabase.rpc('register_invoice', {
    payload: {
      sale_ids: v.saleIds,
      fiscal_uuid: v.fiscalUuid,
      series: v.series ?? null,
      number: v.number ?? null,
      issued_on: v.issuedOn,
      total: v.total,
      payment_method: v.paymentMethod ?? null,
      payment_form: v.paymentForm ?? null,
      cfdi_use: v.cfdiUse ?? null,
      receiver_rfc: v.receiverRfc ?? null,
      receiver_name: v.receiverName ?? null,
      xml_path: xmlPath,
      pdf_path: pdfPath,
      notes: v.notes ?? null,
      save_tax_data: v.saveTaxData ?? false,
      confirm: v.confirm ?? false,
    } as Json,
  });
  if (error) {
    // Lo que no se registró no se queda en Storage.
    await removeInvoiceFiles(supabase, uploaded);
    if (error.message === 'invoice_confirm') {
      let detail: Record<string, unknown> = {};
      try {
        detail = JSON.parse(error.details ?? '{}') as Record<string, unknown>;
      } catch {
        detail = {};
      }
      const reasons = Array.isArray(detail.reasons)
        ? detail.reasons.filter((r): r is 'total' | 'rfc' => r === 'total' || r === 'rfc')
        : [];
      return ok({
        outcome: 'confirm',
        reasons,
        total: Number(detail.total ?? v.total),
        salesTotal: Number(detail.sales_total ?? 0),
        receiverRfc: typeof detail.receiver_rfc === 'string' ? detail.receiver_rfc : null,
        customerRfc: typeof detail.customer_rfc === 'string' ? detail.customer_rfc : null,
      });
    }
    const message = saleErrorMessage(error);
    const field = FIELD_BY_ERROR[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }

  const r = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  revalidateInvoices();
  return ok({
    outcome: 'done',
    invoiceId: String(r.invoice_id ?? ''),
    label: String(r.label ?? ''),
    sales: Number(r.sales ?? v.saleIds.length),
  });
}

/** Registra que la factura se canceló en el SAT (RPC `cancel_invoice`). */
export async function cancelInvoiceAction(input: CancelInvoiceInput): Promise<ActionResult<void>> {
  const auth = await requirePermission('facturas.registrar');
  if (!auth.ok) return auth;

  const parsed = cancelInvoiceSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc('cancel_invoice', {
    p_invoice_id: v.id,
    p_reason: v.reason,
    p_notes: v.notes ?? undefined,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidateInvoices();
  return ok(undefined);
}

/**
 * Sube o cambia el PDF o el XML de una factura ya registrada (RPC
 * `set_invoice_file`). FormData: `id`, `kind` (pdf | xml) y `file`. Borra el
 * archivo anterior.
 */
export async function setInvoiceFileAction(formData: FormData): Promise<ActionResult<void>> {
  const auth = await requirePermission('facturas.registrar');
  if (!auth.ok) return auth;

  const id = String(formData.get('id') ?? '');
  const kind = String(formData.get('kind') ?? '');
  const file = fileFrom(formData, 'file');
  if (!z.uuid().safeParse(id).success || (kind !== 'pdf' && kind !== 'xml') || !file) {
    return fail(INVALID_DATA_MESSAGE);
  }
  const problem = invoiceFileProblem(kind, file);
  if (problem) return fail(problem);

  const supabase = await createClient();
  const { data: invoice, error: readError } = await supabase
    .from('invoices')
    .select('fiscal_uuid, customer_id')
    .eq('id', id)
    .maybeSingle();
  if (readError || !invoice) return fail('La factura no existe.');

  if (kind === 'xml') {
    const cfdi = await readCfdi(file);
    if (!cfdi.ok) return cfdi;
    if (cfdi.data.fiscalUuid !== invoice.fiscal_uuid) {
      return fail(`El XML es de otra factura: su folio fiscal es ${cfdi.data.fiscalUuid}.`);
    }
  }

  const up = await uploadInvoiceFile(supabase, file, kind, {
    customerId: invoice.customer_id,
    fiscalUuid: invoice.fiscal_uuid,
  });
  if (!up.ok) return up;

  const { data: previous, error } = await supabase.rpc('set_invoice_file', {
    p_invoice_id: id,
    p_kind: kind,
    p_path: up.data,
  });
  if (error) {
    await removeInvoiceFiles(supabase, [up.data]);
    return fail(rpcErrorMessage(error));
  }
  if (typeof previous === 'string' && previous !== up.data) {
    await removeInvoiceFiles(supabase, [previous]);
  }
  revalidateInvoices();
  return ok(undefined);
}
