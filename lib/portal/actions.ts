'use server';

import { revalidatePath } from 'next/cache';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requirePermission } from '@/lib/auth/requirePermission';
import type {
  PortalCustomerDetail,
  PortalNoteContext,
  PortalOrderDetail,
} from '@/lib/portal/model';
import { getPortalCustomer, getPortalNoteContext, getPortalOrder } from '@/lib/portal/queries';
import {
  portalCustomerSchema,
  portalLostSchema,
  portalQuoteSchema,
  type PortalQuoteInput,
} from '@/lib/portal/schemas';
import { quoteDeliveryPayload } from '@/lib/quotes/schemas';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidatePortal() {
  for (const path of ['/portal/pedidos', '/portal/clientes', '/pedidos', '/']) {
    revalidatePath(path);
  }
}

/** Errores de la RPC que pertenecen a un campo del formulario. */
const FIELD_BY_ERROR: Record<string, string> = {
  customer_not_found: 'customerId',
  customer_inactive: 'customerId',
  lines_required: 'lines',
  delivery_kind_required: 'deliveryKind',
  delivery_date_required: 'deliveryDate',
  invalid_delivery_date: 'deliveryDate',
  delivery_address_required: 'address',
  address_not_found: 'address',
  zone_not_found: 'deliveryZoneId',
  invalid_address_label: 'saveAddressLabel',
};

/**
 * Cotización o pedido del vendedor (RPC `portal_save_quote`). Solo viajan la
 * presentación y la cantidad de cada renglón: el precio lo pone el servidor.
 */
export async function savePortalQuoteAction(
  input: PortalQuoteInput,
): Promise<ActionResult<{ id: string; folio: string; total: number; ordered: boolean }>> {
  const auth = await requirePermission('portal.pedidos');
  if (!auth.ok) return auth;

  const parsed = portalQuoteSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_save_quote', {
    payload: {
      id: v.id ?? null,
      customer_id: v.customerId,
      ordered: v.ordered,
      proposed_payment: v.proposedPayment,
      notes: v.notes ?? null,
      ...quoteDeliveryPayload({ ...v, vehicleId: undefined }),
      lines: v.lines.map((l) => ({ presentation_id: l.presentationId, qty: l.qty })),
    } as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    const field = FIELD_BY_ERROR[error.message];
    return field ? fail(message, { [field]: message }) : fail(message);
  }

  const r = (data ?? {}) as {
    quote_id?: string;
    folio?: string;
    total?: number | string;
    ordered?: boolean;
  };
  if (!r.quote_id || !r.folio) return fail('No se pudo guardar. Inténtalo de nuevo.');
  revalidatePortal();
  return ok({
    id: r.quote_id,
    folio: r.folio,
    total: Number(r.total ?? 0),
    ordered: r.ordered === true,
  });
}

/** Compartir una cotización suya en borrador la marca como enviada. */
export async function markPortalQuoteSentAction(id: string): Promise<ActionResult> {
  const auth = await requirePermission('portal.pedidos');
  if (!auth.ok) return auth;
  if (!UUID.test(id)) return fail('La cotización no existe.');

  const supabase = await createClient();
  const { error } = await supabase.rpc('portal_mark_quote_sent', { p_id: id });
  if (error) return fail(rpcErrorMessage(error));
  revalidatePortal();
  return ok(undefined);
}

/** «Cancelar pedido» o «No la quiso»: marca como perdida una cotización suya y abierta. */
export async function markPortalQuoteLostAction(input: {
  id: string;
  reason: string;
  notes?: string;
}): Promise<ActionResult> {
  const auth = await requirePermission('portal.pedidos');
  if (!auth.ok) return auth;

  const parsed = portalLostSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { error } = await supabase.rpc('portal_mark_quote_lost', {
    p_id: parsed.data.id,
    p_reason: parsed.data.reason,
    p_notes: parsed.data.notes,
  });
  if (error) return fail(rpcErrorMessage(error));
  revalidatePortal();
  return ok(undefined);
}

/**
 * Alta rápida desde el portal (RPC `portal_create_customer`, `portal.clientes`).
 * Recibe el mismo FormData que el alta rápida de la nota (`QuickCustomerModal`).
 */
export async function createPortalCustomerAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; folio: string }>> {
  const auth = await requirePermission('portal.clientes');
  if (!auth.ok) return auth;

  const field = (key: string) => {
    const value = formData.get(key);
    return typeof value === 'string' ? value : undefined;
  };
  const parsed = portalCustomerSchema.safeParse({
    name: field('name'),
    contactName: field('contactName'),
    phone: field('phone'),
    address: field('address'),
    postalCode: field('postalCode'),
    mapsUrl: field('mapsUrl'),
    customerTypeId: field('customerTypeId'),
    zoneId: field('zoneId'),
  });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_create_customer', {
    payload: {
      name: v.name,
      contact_name: v.contactName ?? null,
      phone: v.phone ?? null,
      address: v.address ?? null,
      postal_code: v.postalCode ?? null,
      maps_url: v.mapsUrl ?? null,
      customer_type_id: v.customerTypeId ?? null,
      zone_id: v.zoneId ?? null,
    } as Json,
  });
  if (error) {
    if (error.message === 'duplicate_phone') {
      const message = error.details
        ? `Ese teléfono ya es de ${error.details}.`
        : rpcErrorMessage(error);
      return fail(message, { phone: message });
    }
    const message = rpcErrorMessage(error);
    return error.message === 'invalid_customer_name'
      ? fail(message, { name: message })
      : fail(message);
  }

  const r = (data ?? {}) as { id?: string; folio?: string };
  if (!r.id || !r.folio) return fail('No se pudo dar de alta al cliente.');
  revalidatePortal();
  return ok({ id: r.id, folio: r.folio });
}

/**
 * Lo que la captura necesita al elegir un cliente: el catálogo con SU precio,
 * sus direcciones y su crédito, en una sola vuelta.
 */
export async function getPortalNoteContextAction(
  customerId: string,
): Promise<ActionResult<PortalNoteContext>> {
  const auth = await requirePermission('portal.pedidos');
  if (!auth.ok) return auth;
  if (!UUID.test(customerId)) return fail('El cliente no existe.');

  try {
    const context = await getPortalNoteContext(customerId);
    return context ? ok(context) : fail('El cliente no existe.');
  } catch {
    return fail('No pudimos cargar los datos del cliente. Intenta de nuevo.');
  }
}

/** Ficha del cliente en el portal, bajo demanda. */
export async function getPortalCustomerAction(
  id: string,
): Promise<ActionResult<PortalCustomerDetail>> {
  const auth = await requirePermission('portal.pedidos');
  if (!auth.ok) return auth;
  if (!UUID.test(id)) return fail('El cliente no existe.');
  try {
    const detail = await getPortalCustomer(id);
    return detail ? ok(detail) : fail('El cliente no existe.');
  } catch {
    return fail('No pudimos cargar al cliente. Intenta de nuevo.');
  }
}

/** Un pedido del portal, bajo demanda. */
export async function getPortalOrderAction(id: string): Promise<ActionResult<PortalOrderDetail>> {
  const auth = await requirePermission('portal.pedidos');
  if (!auth.ok) return auth;
  if (!UUID.test(id)) return fail('El pedido no existe.');
  try {
    const detail = await getPortalOrder(id);
    return detail ? ok(detail) : fail('El pedido no existe.');
  } catch {
    return fail('No pudimos cargar el pedido. Intenta de nuevo.');
  }
}
