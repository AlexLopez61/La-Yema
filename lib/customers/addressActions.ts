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
import { requireAnyPermission, requirePermission } from '@/lib/auth/requirePermission';
import { addressSchema, type AddressInput, type CustomerAddress } from '@/lib/customers/addresses';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const UUID = /^[0-9a-f-]{36}$/i;

function revalidateCustomers() {
  for (const path of ['/clientes', '/ubicaciones', '/ventas/nueva', '/cotizaciones/nueva']) {
    revalidatePath(path);
  }
}

/** Direcciones activas de un cliente, la principal primero. */
export async function listCustomerAddressesAction(
  customerId: string,
): Promise<ActionResult<CustomerAddress[]>> {
  const auth = await requireAnyPermission([
    'clientes.ver',
    'ventas.crear',
    'cotizaciones.crear',
    'entregas.ver',
  ]);
  if (!auth.ok) return auth;
  if (!UUID.test(customerId)) return fail('El cliente no existe.');

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customer_addresses')
    .select(
      'id, customer_id, label, address, postal_code, delivery_references, location, is_default, zones ( id, name )',
    )
    .eq('customer_id', customerId)
    .eq('is_active', true)
    .order('is_default', { ascending: false })
    .order('label', { ascending: true });
  if (error) return fail('No se pudieron cargar las direcciones del cliente.');

  return ok(
    (data ?? []).map((a) => ({
      id: a.id,
      customerId: a.customer_id,
      label: a.label,
      address: a.address,
      postalCode: a.postal_code,
      references: a.delivery_references,
      location: a.location,
      zone: a.zones ? { id: a.zones.id, name: a.zones.name } : null,
      isDefault: a.is_default,
    })),
  );
}

/** Alta o edición de una dirección (RPC `save_customer_address`). */
export async function saveCustomerAddressAction(
  input: AddressInput,
): Promise<ActionResult<{ id: string; isDefault: boolean }>> {
  const auth = await requireAnyPermission(['clientes.editar', 'ventas.crear']);
  if (!auth.ok) return auth;

  const parsed = addressSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_customer_address', {
    payload: {
      id: v.id ?? null,
      customer_id: v.customerId,
      label: v.label,
      address: v.address ?? null,
      // Solo si el formulario lo trae: sin la llave la RPC conserva el que había.
      ...(input.postalCode !== undefined ? { postal_code: v.postalCode ?? null } : {}),
      references: v.references ?? null,
      location: v.location ?? null,
      zone_id: v.zoneId ?? null,
      is_default: v.isDefault ?? false,
    } as Json,
  });
  if (error) {
    const message = rpcErrorMessage(error);
    return error.message === 'address_required'
      ? fail(message, { address: message })
      : fail(message);
  }
  const raw = (data ?? {}) as { id?: string; is_default?: boolean };
  revalidateCustomers();
  return ok({ id: String(raw.id ?? ''), isDefault: Boolean(raw.is_default) });
}

/** Archiva una dirección (RPC `archive_customer_address`). */
export async function archiveCustomerAddressAction(id: string): Promise<ActionResult<null>> {
  const auth = await requirePermission('clientes.editar');
  if (!auth.ok) return auth;
  if (!UUID.test(id)) return fail('La dirección no existe.');

  const supabase = await createClient();
  const { error } = await supabase.rpc('archive_customer_address', { p_id: id });
  if (error) return fail(rpcErrorMessage(error));
  revalidateCustomers();
  return ok(null);
}
