'use server';

import { revalidatePath } from 'next/cache';

import {
  fail,
  fieldErrorsFromZod,
  INVALID_DATA_MESSAGE,
  ok,
  type ActionResult,
} from '@/lib/actionResult';
import { logActivity } from '@/lib/activity/log';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { requirePermission } from '@/lib/auth/requirePermission';
import {
  customerSchema,
  updateCustomerSchema,
  type CustomerInput,
  type UpdateCustomerInput,
} from '@/lib/customers/schemas';
import { toNull } from '@/lib/forms';
import { createClient } from '@/lib/supabase/server';

const PATH = '/clientes';

function toRow(c: ReturnType<typeof customerSchema.parse>) {
  return {
    name: c.name,
    business_name: toNull(c.businessName),
    phone: toNull(c.phone),
    email: toNull(c.email),
    address: toNull(c.address),
    rfc: toNull(c.rfc),
    customer_type_id: c.customerTypeId,
    zone_id: c.zoneId ?? null,
    branch: toNull(c.branch),
    credit_limit: c.creditLimit,
    credit_days: c.creditDays,
    maps_url: toNull(c.mapsUrl),
    notes: toNull(c.notes),
  };
}

/** Alta de cliente (tabla; RLS `clientes.crear`; folio por trigger). */
export async function createCustomerAction(
  input: CustomerInput,
): Promise<ActionResult<{ id: string; folio: string }>> {
  const auth = await requirePermission('clientes.crear');
  if (!auth.ok) return auth;

  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    // El trigger assign_folio sustituye la cadena vacía por el folio consecutivo.
    .insert({ ...toRow(parsed.data), folio: '' })
    .select('id, folio')
    .single();
  if (error || !data) return fail(rpcErrorMessage(error));

  await logActivity(supabase, 'cliente.creado', 'customer', data.id, {
    name: parsed.data.name,
    folio: data.folio,
  });
  revalidatePath(PATH);
  revalidatePath('/ubicaciones');
  return ok({ id: data.id, folio: data.folio });
}

/** Edición de cliente (RLS `clientes.editar`; el trigger impide tocar `is_active`). */
export async function updateCustomerAction(
  input: UpdateCustomerInput,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('clientes.editar');
  if (!auth.ok) return auth;

  const parsed = updateCustomerSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, ...rest } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .update(toRow(rest))
    .eq('id', id)
    .select('id');
  if (error) return fail(rpcErrorMessage(error));
  if (!data || data.length === 0)
    return fail('El cliente no existe o no tienes permiso para editarlo.');

  await logActivity(supabase, 'cliente.editado', 'customer', id, { name: rest.name });
  revalidatePath(PATH);
  revalidatePath('/ubicaciones');
  return ok(undefined);
}

/** Desactiva o reactiva un cliente (`clientes.desactivar`). */
export async function setCustomerActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('clientes.desactivar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .update({ is_active: active })
    .eq('id', id)
    .select('id, name');
  if (error) return fail(rpcErrorMessage(error));
  const row = data?.[0];
  if (!row) return fail('El cliente no existe o no tienes permiso para cambiarlo.');

  await logActivity(
    supabase,
    active ? 'cliente.reactivado' : 'cliente.desactivado',
    'customer',
    id,
    {
      name: row.name,
    },
  );
  revalidatePath(PATH);
  revalidatePath('/ubicaciones');
  return ok(undefined);
}
