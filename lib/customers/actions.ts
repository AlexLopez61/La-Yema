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
import { CUSTOMER_BUCKET } from '@/lib/customers/model';
import { customerSchema, updateCustomerSchema } from '@/lib/customers/schemas';
import { toNull } from '@/lib/forms';
import { removeImage, uploadImage } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';

const PATH = '/clientes';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Campo de texto del FormData (los formularios mandan siempre strings). */
function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

/** Los campos del cliente tal como los manda el formulario. */
function fields(formData: FormData) {
  return {
    name: text(formData, 'name'),
    contactName: text(formData, 'contactName'),
    phone: text(formData, 'phone'),
    email: text(formData, 'email'),
    address: text(formData, 'address'),
    postalCode: text(formData, 'postalCode'),
    rfc: text(formData, 'rfc'),
    taxName: text(formData, 'taxName'),
    taxRegime: text(formData, 'taxRegime'),
    taxPostalCode: text(formData, 'taxPostalCode'),
    cfdiUse: text(formData, 'cfdiUse'),
    alwaysInvoice: text(formData, 'alwaysInvoice') === 'true',
    customerTypeId: text(formData, 'customerTypeId'),
    zoneId: text(formData, 'zoneId') || null,
    branch: text(formData, 'branch'),
    creditLimit: text(formData, 'creditLimit'),
    creditDays: text(formData, 'creditDays'),
    mapsUrl: text(formData, 'mapsUrl'),
    notes: text(formData, 'notes'),
  };
}

/** Sube la foto del cliente; la carpeta usa el id cuando ya existe. */
function uploadCustomerImage(supabase: Supabase, formData: FormData, id: string | null) {
  return uploadImage(supabase, formData.get('image'), {
    bucket: CUSTOMER_BUCKET,
    folder: `cliente/${id ?? crypto.randomUUID()}`,
    name: 'imagen',
  });
}

function toRow(c: ReturnType<typeof customerSchema.parse>) {
  return {
    name: c.name,
    contact_name: toNull(c.contactName),
    phone: toNull(c.phone),
    email: toNull(c.email),
    address: toNull(c.address),
    postal_code: toNull(c.postalCode),
    rfc: toNull(c.rfc),
    tax_name: toNull(c.taxName),
    tax_regime: toNull(c.taxRegime),
    tax_postal_code: toNull(c.taxPostalCode),
    cfdi_use: toNull(c.cfdiUse),
    always_invoice: c.alwaysInvoice ?? false,
    customer_type_id: c.customerTypeId,
    zone_id: c.zoneId ?? null,
    branch: toNull(c.branch),
    credit_limit: c.creditLimit,
    credit_days: c.creditDays,
    maps_url: toNull(c.mapsUrl),
    notes: toNull(c.notes),
  };
}

/**
 * Alta de cliente (tabla; RLS `clientes.crear`; folio por trigger). FormData:
 * los campos del formulario y, opcional, la imagen `image`.
 */
export async function createCustomerAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; folio: string }>> {
  const auth = await requirePermission('clientes.crear');
  if (!auth.ok) return auth;

  const parsed = customerSchema.safeParse(fields(formData));
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));

  const supabase = await createClient();
  const image = await uploadCustomerImage(supabase, formData, null);
  if (!image.ok) return image;

  const { data, error } = await supabase
    .from('customers')
    // El trigger assign_folio sustituye la cadena vacía por el folio consecutivo.
    .insert({ ...toRow(parsed.data), image_path: image.data, folio: '' })
    .select('id, folio')
    .single();
  if (error || !data) {
    // La foto no le sirve a nadie si el cliente no nació.
    await removeImage(supabase, CUSTOMER_BUCKET, image.data);
    return fail(rpcErrorMessage(error));
  }

  await logActivity(supabase, 'cliente.creado', 'customer', data.id, {
    name: parsed.data.name,
    folio: data.folio,
  });
  revalidatePath(PATH);
  revalidatePath('/ubicaciones');
  return ok({ id: data.id, folio: data.folio });
}

/**
 * Edición de cliente (RLS `clientes.editar`; el trigger impide tocar
 * `is_active`). FormData: los campos del formulario, la imagen `image` si
 * cambió y `removeImage=1` para quitarla.
 */
export async function updateCustomerAction(formData: FormData): Promise<ActionResult<void>> {
  const auth = await requirePermission('clientes.editar');
  if (!auth.ok) return auth;

  const parsed = updateCustomerSchema.safeParse({ ...fields(formData), id: text(formData, 'id') });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, ...rest } = parsed.data;

  const supabase = await createClient();
  const image = await uploadCustomerImage(supabase, formData, id);
  if (!image.ok) return image;
  // Sin foto nueva ni «quitar», la columna ni se toca.
  const changesImage = Boolean(image.data) || formData.get('removeImage') === '1';
  let previous: string | null = null;
  if (changesImage) {
    const { data: current } = await supabase
      .from('customers')
      .select('image_path')
      .eq('id', id)
      .maybeSingle();
    previous = current?.image_path ?? null;
  }

  const { data, error } = await supabase
    .from('customers')
    .update({ ...toRow(rest), ...(changesImage ? { image_path: image.data } : {}) })
    .eq('id', id)
    .select('id');
  if (error || !data || data.length === 0) {
    await removeImage(supabase, CUSTOMER_BUCKET, image.data);
    if (!error) return fail('El cliente no existe o no tienes permiso para editarlo.');
    return fail(rpcErrorMessage(error));
  }
  if (changesImage && previous && previous !== image.data) {
    await removeImage(supabase, CUSTOMER_BUCKET, previous);
  }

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
