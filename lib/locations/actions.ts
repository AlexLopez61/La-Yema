'use server';

import { revalidatePath } from 'next/cache';
import { fail, ok, fieldErrorsFromZod, INVALID_DATA_MESSAGE } from '@/lib/actionResult';
import { requirePermission } from '@/lib/auth/requirePermission';
import { rpcErrorMessage } from '@/lib/auth/errors';
import { logActivity } from '@/lib/activity/log';
import { createClient } from '@/lib/supabase/server';
import { locationSchema, type LocationInput } from '@/lib/locations/schemas';
import { pointToMapsUrl, parseMapCoordinates } from '@/lib/locations/model';

export async function saveCustomerLocationAction(input: LocationInput) {
  for (const permission of ['clientes.ver', 'clientes.editar', 'ventas.ver'] as const) {
    const auth = await requirePermission(permission);
    if (!auth.ok) return auth;
  }
  const parsed = locationSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const value = parsed.data;
  const supabase = await createClient();
  const { data: current, error: currentError } = await supabase
    .from('customers')
    .select('id, zone_id')
    .eq('id', value.customerId)
    .maybeSingle();
  if (currentError) return fail(rpcErrorMessage(currentError));
  if (!current) return fail('El cliente no existe o no tienes permiso para editarlo.');
  const { data: sale, error: saleError } = await supabase
    .from('sales')
    .select('id')
    .eq('customer_id', value.customerId)
    .eq('status', 'activa')
    .limit(1)
    .maybeSingle();
  if (saleError) return fail(rpcErrorMessage(saleError));
  if (!sale) return fail('Este cliente todavía no tiene una venta activa.');
  if (value.zoneId && value.zoneId !== current.zone_id) {
    const { data: zone, error } = await supabase
      .from('zones')
      .select('id')
      .eq('id', value.zoneId)
      .eq('is_active', true)
      .maybeSingle();
    if (error) return fail(rpcErrorMessage(error));
    if (!zone) return fail('Selecciona una colonia o zona activa.');
  }
  const { data, error } = await supabase
    .from('customers')
    .update({
      address: value.address || null,
      zone_id: value.zoneId,
      ...(value.coordinates !== undefined
        ? { maps_url: value.coordinates ? pointToMapsUrl(value.coordinates) : null }
        : {}),
    })
    .eq('id', value.customerId)
    .select('id, name, address, zone_id, maps_url')
    .maybeSingle();
  if (error) return fail(rpcErrorMessage(error));
  if (!data) return fail('No se pudo guardar la ubicación del cliente.');
  await logActivity(supabase, 'cliente.editado', 'customer', data.id, {
    name: data.name,
    section: 'ubicacion',
  });
  for (const path of ['/ubicaciones', '/clientes', '/ventas/nueva', '/cotizaciones/nueva'])
    revalidatePath(path);
  return ok({
    address: data.address,
    zoneId: data.zone_id,
    mapsUrl: data.maps_url,
    coordinates: parseMapCoordinates(data.maps_url),
  });
}
