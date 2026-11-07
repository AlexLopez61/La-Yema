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
import { requireAnyPermission, requirePermission } from '@/lib/auth/requirePermission';
import { presentationMaterialsSchema } from '@/lib/materials/schemas';
import { PRODUCT_BUCKET, roundUnitCost, type PresentationUsage } from '@/lib/products/model';
import {
  createProductSchema,
  savePresentationSchema,
  updateProductSchema,
} from '@/lib/products/schemas';
import { removeImage, uploadImage } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

const PATH = '/inventario';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Campo de texto del FormData (los formularios mandan siempre strings). */
function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

/**
 * Sube la foto que venga en `key`. La carpeta usa el id cuando ya existe y un
 * uuid cuando el renglón todavía no nace; en la base solo se guarda la ruta.
 */
function uploadProductImage(
  supabase: Supabase,
  formData: FormData,
  key: string,
  kind: 'producto' | 'presentacion',
  id: string | null,
) {
  return uploadImage(supabase, formData.get(key), {
    bucket: PRODUCT_BUCKET,
    folder: `${kind}/${id ?? crypto.randomUUID()}`,
    name: 'imagen',
  });
}

/**
 * Alta de producto con su presentación inicial (RPC `create_product`).
 * FormData: los campos del formulario y, opcionales, las imágenes `image`
 * (del producto) y `presentation.image`.
 */
export async function createProductAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requirePermission('productos.crear');
  if (!auth.ok) return auth;

  const parsed = createProductSchema.safeParse({
    name: text(formData, 'name'),
    baseUnit: text(formData, 'baseUnit'),
    minStock: text(formData, 'minStock'),
    unitCost: text(formData, 'unitCost'),
    notes: text(formData, 'notes'),
    presentation: {
      name: text(formData, 'presentation.name'),
      factor: text(formData, 'presentation.factor'),
      generalPrice: text(formData, 'presentation.generalPrice'),
      markupPct: text(formData, 'presentation.markupPct'),
      isDefault: true,
    },
  });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { name, baseUnit, minStock, unitCost, notes, presentation } = parsed.data;

  const supabase = await createClient();
  const image = await uploadProductImage(supabase, formData, 'image', 'producto', null);
  if (!image.ok) return image;
  const presImage = await uploadProductImage(
    supabase,
    formData,
    'presentation.image',
    'presentacion',
    null,
  );
  if (!presImage.ok) {
    await removeImage(supabase, PRODUCT_BUCKET, image.data);
    return presImage;
  }

  const { data, error } = await supabase.rpc('create_product', {
    p_name: name,
    p_base_unit: baseUnit,
    p_min_stock: minStock,
    p_unit_cost: unitCost,
    p_notes: notes ?? undefined,
    p_image_path: image.data ?? undefined,
    // El costo de la presentación lo calcula la base: costo por unidad × factor.
    p_presentations: [
      {
        name: presentation.name,
        factor: presentation.factor,
        general_price: presentation.generalPrice,
        markup_pct: presentation.markupPct,
        is_default: true,
        image_path: presImage.data,
      },
    ] as Json,
  });
  if (error) {
    // Las fotos ya subidas no le sirven a nadie si el producto no nació.
    await removeImage(supabase, PRODUCT_BUCKET, image.data);
    await removeImage(supabase, PRODUCT_BUCKET, presImage.data);
    const message = rpcErrorMessage(error);
    if (error.message === 'product_name_taken') return fail(message, { name: message });
    return fail(message);
  }

  revalidatePath(PATH);
  return ok({ id: data });
}

/**
 * Edita los datos base del producto (tabla; RLS + trigger de permisos).
 * FormData: los campos del formulario, la imagen `image` si cambió y
 * `removeImage=1` para quitarla. Cambiar el costo por unidad recalcula el de
 * todas las presentaciones (trigger de la 0025); los precios de venta se
 * mueven en «Ajustar precios».
 */
export async function updateProductAction(formData: FormData): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const parsed = updateProductSchema.safeParse({
    id: text(formData, 'id'),
    name: text(formData, 'name'),
    baseUnit: text(formData, 'baseUnit'),
    minStock: text(formData, 'minStock'),
    unitCost: text(formData, 'unitCost'),
    notes: text(formData, 'notes'),
  });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const { id, name, baseUnit, minStock, notes } = parsed.data;
  const unitCost = roundUnitCost(parsed.data.unitCost);

  const supabase = await createClient();
  const image = await uploadProductImage(supabase, formData, 'image', 'producto', id);
  if (!image.ok) return image;
  // Sin foto nueva ni «quitar», la columna ni se toca.
  const changesImage = Boolean(image.data) || formData.get('removeImage') === '1';
  const { data: current } = await supabase
    .from('products')
    .select('image_path, unit_cost')
    .eq('id', id)
    .maybeSingle();
  const previous = changesImage ? (current?.image_path ?? null) : null;
  const previousCost = current ? Number(current.unit_cost) : null;

  const { data, error } = await supabase
    .from('products')
    .update({
      name,
      base_unit: baseUnit,
      min_stock: minStock,
      unit_cost: unitCost,
      notes: notes ?? null,
      ...(changesImage ? { image_path: image.data } : {}),
    })
    .eq('id', id)
    .select('id');
  if (error || !data || data.length === 0) {
    await removeImage(supabase, PRODUCT_BUCKET, image.data);
    if (!error) return fail('El producto no existe o no tienes permiso para editarlo.');
    const message =
      error.code === '23505'
        ? rpcErrorMessage({ message: 'product_name_taken' })
        : rpcErrorMessage(error);
    return error.code === '23505' ? fail(message, { name: message }) : fail(message);
  }
  if (changesImage && previous && previous !== image.data) {
    await removeImage(supabase, PRODUCT_BUCKET, previous);
  }

  await logActivity(supabase, 'producto.editado', 'product', id, {
    name,
    ...(previousCost !== null && previousCost !== unitCost
      ? { base_unit: baseUnit, unit_cost_from: previousCost, unit_cost_to: unitCost }
      : {}),
  });
  revalidatePath(PATH);
  revalidatePath('/precios/ajustar');
  return ok(undefined);
}

/** Desactiva o reactiva un producto (`productos.desactivar`, validado también por trigger). */
export async function setProductActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.desactivar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: active })
    .eq('id', id)
    .select('id, name');
  if (error) return fail(rpcErrorMessage(error));
  const row = data?.[0];
  if (!row) return fail('El producto no existe o no tienes permiso para cambiarlo.');

  await logActivity(
    supabase,
    active ? 'producto.reactivado' : 'producto.desactivado',
    'product',
    id,
    {
      name: row.name,
    },
  );
  revalidatePath(PATH);
  return ok(undefined);
}

/**
 * Alta o edición de una presentación (RPC `save_presentation`). FormData: los
 * campos del modal, la imagen `image` si cambió y `removeImage=1` para
 * quitarla (entonces vuelve a mostrarse con la foto del producto).
 */
export async function savePresentationAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const auth = await requireAnyPermission(['productos.editar']);
  if (!auth.ok) return auth;

  const id = text(formData, 'id');
  const parsed = savePresentationSchema.safeParse({
    productId: text(formData, 'productId'),
    id: id || null,
    name: text(formData, 'name'),
    factor: text(formData, 'factor'),
    generalPrice: text(formData, 'generalPrice'),
    markupPct: text(formData, 'markupPct'),
    isDefault: text(formData, 'isDefault') === 'true',
  });
  if (!parsed.success) return fail(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
  const p = parsed.data;

  // Materiales (0031): solo si el formulario los manda; sin el campo se quedan como están.
  let materials: { material_id: string; qty: number }[] | undefined;
  const rawMaterials = formData.get('materials');
  if (typeof rawMaterials === 'string') {
    let list: unknown;
    try {
      list = JSON.parse(rawMaterials);
    } catch {
      list = null;
    }
    const parsedMaterials = presentationMaterialsSchema.safeParse(list);
    if (!parsedMaterials.success) {
      const message = parsedMaterials.error.issues[0]?.message ?? 'Revisa los materiales.';
      return fail(INVALID_DATA_MESSAGE, { materials: message });
    }
    materials = parsedMaterials.data.map((m) => ({ material_id: m.materialId, qty: m.qty }));
  }

  const supabase = await createClient();
  const image = await uploadProductImage(supabase, formData, 'image', 'presentacion', p.id ?? null);
  if (!image.ok) return image;
  const setImage = Boolean(image.data) || formData.get('removeImage') === '1';
  let previous: string | null = null;
  if (setImage && p.id) {
    const { data: current } = await supabase
      .from('product_presentations')
      .select('image_path')
      .eq('id', p.id)
      .maybeSingle();
    previous = current?.image_path ?? null;
  }

  const { data, error } = await supabase.rpc('save_presentation', {
    p_product_id: p.productId,
    p_id: p.id ?? undefined,
    p_name: p.name,
    p_factor: p.factor,
    p_general_price: p.generalPrice,
    // null = precio a mano (se quita el %).
    p_markup_pct: p.markupPct ?? undefined,
    p_is_default: p.isDefault ?? false,
    p_image_path: image.data ?? undefined,
    p_set_image: setImage,
    ...(materials ? { p_materials: materials } : {}),
  });
  if (error) {
    await removeImage(supabase, PRODUCT_BUCKET, image.data);
    const message = rpcErrorMessage(error);
    if (error.message === 'presentation_name_taken') return fail(message, { name: message });
    if (error.message === 'default_required') return fail(message, { isDefault: message });
    if (['material_not_found', 'duplicate_material', 'invalid_qty'].includes(error.message)) {
      return fail(message, { materials: message });
    }
    return fail(message);
  }
  if (setImage && previous && previous !== image.data) {
    await removeImage(supabase, PRODUCT_BUCKET, previous);
  }

  revalidatePath(PATH);
  return ok({ id: data });
}

/** Desactiva o reactiva una presentación (RPC `set_presentation_active`). */
export async function setPresentationActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<void>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_presentation_active', { p_id: id, p_active: active });
  if (error) return fail(rpcErrorMessage(error));

  revalidatePath(PATH);
  return ok(undefined);
}

/** Qué la lleva, para el aviso antes de eliminarla (RPC `presentation_usage`). */
export async function presentationUsageAction(
  id: string,
): Promise<ActionResult<PresentationUsage>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('presentation_usage', { p_id: id });
  if (error) return fail(rpcErrorMessage(error));

  const u =
    data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : ({} as Record<string, Json | undefined>);
  return ok({
    sales: Number(u.sales ?? 0),
    quotes: Number(u.quotes ?? 0),
    purchases: Number(u.purchases ?? 0),
    openQuotes: Array.isArray(u.open_quotes)
      ? u.open_quotes.filter((f): f is string => typeof f === 'string')
      : [],
    customerPrices: Number(u.customer_prices ?? 0),
    archive: u.archive === true,
  });
}

/**
 * Elimina una presentación (RPC `delete_presentation`). Sin documentos que la
 * nombren se borra, y aquí se quita su foto de Storage; si alguno la nombra se
 * archiva y esos documentos no cambian.
 */
export async function deletePresentationAction(
  id: string,
): Promise<ActionResult<{ mode: 'borrada' | 'archivada' }>> {
  const auth = await requirePermission('productos.editar');
  if (!auth.ok) return auth;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('delete_presentation', { p_id: id });
  if (error) return fail(rpcErrorMessage(error));

  const result =
    data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : ({} as Record<string, Json | undefined>);
  const mode = result.mode === 'borrada' ? 'borrada' : 'archivada';
  if (mode === 'borrada' && typeof result.image_path === 'string') {
    await removeImage(supabase, PRODUCT_BUCKET, result.image_path);
  }

  revalidatePath(PATH);
  return ok({ mode });
}
