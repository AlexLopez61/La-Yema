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
import { LOST_REASONS } from '@/lib/quotes/model';
import { quoteDeliveryPayload, quoteSchema, type QuoteInput } from '@/lib/quotes/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const PATHS = ['/pedidos', '/cotizaciones', '/clientes'];

function revalidateQuotes() {
  for (const path of PATHS) revalidatePath(path);
}

/** Errores de la RPC que pertenecen a un campo del formulario. */
const FIELD_BY_ERROR: Record<string, string> = {
  customer_not_found: 'customerId',
  customer_inactive: 'customerId',
  invalid_date: 'date',
  invalid_valid_until: 'validUntil',
  invalid_payment_method: 'proposedPayment',
  discount_exceeds_subtotal: 'globalDiscount',
  lines_required: 'lines',
  vehicle_not_found: 'vehicleId',
  invalid_delivery_date: 'deliveryDate',
  address_not_found: 'deliveryAddressId',
  zone_not_found: 'deliveryZoneId',
  invalid_address_label: 'saveAddressLabel',
};

/**
 * Alta o edición de una cotización (RPC `save_quote`) con la entrega que se
 * capturó en la nota. El servidor resuelve el precio de cada línea; un
 * `unitPrice` distinto solo se respeta con `ventas.cambiar_precio`.
 */
export async function saveQuoteAction(
  input: QuoteInput,
): Promise<ActionResult<{ id: string; folio: string; total: number }>> {
  const auth = await requirePermission(input.id ? 'cotizaciones.editar' : 'cotizaciones.crear');
  if (!auth.ok) return auth;

  const parsed = quoteSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_quote', {
    payload: {
      id: v.id ?? null,
      customer_id: v.customerId,
      date: v.date,
      valid_until: v.validUntil,
      proposed_payment: v.proposedPayment,
      global_discount: v.globalDiscount,
      ...quoteDeliveryPayload(v),
      notes: v.notes ?? null,
      requires_invoice: v.requiresInvoice ?? null,
      lines: v.lines.map((l) => ({
        presentation_id: l.presentationId,
        qty: l.qty,
        unit_price: l.unitPrice ?? null,
        line_discount_pct: l.lineDiscountPct,
      })),
    } as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    const field = FIELD_BY_ERROR[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }

  const result =
    data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : ({} as Record<string, Json | undefined>);

  revalidateQuotes();
  return ok({
    id: String(result.quote_id ?? ''),
    folio: String(result.folio ?? ''),
    total: Number(result.total ?? 0),
  });
}

/** Compartir una cotización en borrador la marca como enviada (RPC `mark_quote_sent`). */
export async function markQuoteSentAction(id: string): Promise<ActionResult<void>> {
  const auth = await requireAnyPermission(['cotizaciones.crear', 'cotizaciones.editar']);
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_quote_sent', { p_id: id });
  if (error) return fail(rpcErrorMessage(error));

  revalidateQuotes();
  return ok(undefined);
}

const lostSchema = z
  .object({
    id: z.uuid(),
    reason: z.enum(LOST_REASONS, 'Elige por qué se perdió'),
    notes: z.string().trim().max(300, 'Máximo 300 caracteres').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.reason === 'otro' && !v.notes) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Cuenta qué pasó' });
    }
  });
export type LostQuoteInput = z.input<typeof lostSchema>;

/** El cliente no aceptó la cotización (RPC `mark_quote_lost`). */
export async function markQuoteLostAction(input: LostQuoteInput): Promise<ActionResult<void>> {
  const auth = await requirePermission('cotizaciones.editar');
  if (!auth.ok) return auth;

  const parsed = lostSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_quote_lost', {
    p_id: v.id,
    p_reason: v.reason,
    p_notes: v.notes || undefined,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    return error.message === 'lost_notes_required'
      ? fail(message, { notes: message })
      : fail(message);
  }

  revalidateQuotes();
  return ok(undefined);
}

/** Regresa una cotización perdida a borrador (RPC `reopen_quote`). */
export async function reopenQuoteAction(id: string): Promise<ActionResult<void>> {
  const auth = await requirePermission('cotizaciones.editar');
  if (!auth.ok) return auth;
  if (!z.uuid().safeParse(id).success) return fail(INVALID_DATA_MESSAGE);

  const supabase = await createClient();
  const { error } = await supabase.rpc('reopen_quote', { p_id: id });
  if (error) return fail(rpcErrorMessage(error));

  revalidateQuotes();
  return ok(undefined);
}
