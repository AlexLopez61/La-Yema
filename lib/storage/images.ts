import 'server-only';

/**
 * Imágenes en Storage, compartido por los módulos que guardan fotos (las
 * pruebas de entrega y las camionetas en el bucket `entregas`, los productos y
 * sus presentaciones en `productos`, los clientes en `clientes` y los usuarios
 * en `usuarios`). Siempre se guarda la RUTA en la base y se lee con URLs
 * firmadas: los buckets son privados.
 */

import { fail, ok, type ActionResult } from '@/lib/actionResult';
import { createClient } from '@/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const SIGNED_URL_SECONDS = 60 * 60;

function extensionOf(type: string): string {
  return type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
}

/**
 * Por qué no sirve la imagen del FormData; null si sirve o si no vino ninguna.
 * Sirve para revisarla antes de un paso que no se deshace (crear una cuenta).
 */
export function imageProblem(file: FormDataEntryValue | null): string | null {
  if (!(file instanceof Blob) || file.size === 0) return null;
  if (!IMAGE_TYPES.has(file.type)) return 'La imagen debe ser PNG, JPG o WebP.';
  if (file.size > MAX_IMAGE_BYTES) return 'La imagen pesa más de 5 MB.';
  return null;
}

/**
 * Sube una imagen del FormData al bucket y devuelve su ruta; null si no vino
 * ninguna (el campo vacío significa «no la cambies»).
 */
export async function uploadImage(
  supabase: Supabase,
  file: FormDataEntryValue | null,
  { bucket, folder, name }: { bucket: string; folder: string; name: string },
): Promise<ActionResult<string | null>> {
  if (!(file instanceof Blob) || file.size === 0) return ok(null);
  const problem = imageProblem(file);
  if (problem) return fail(problem);
  const path = `${folder}/${name}-${crypto.randomUUID()}.${extensionOf(file.type)}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    console.error(`storage: upload ${bucket}/${path}`, error.message);
    return fail('No se pudo guardar la imagen. Revisa la conexión e inténtalo de nuevo.');
  }
  return ok(path);
}

/**
 * Borra una imagen que ya nadie usa (la anterior, después de reemplazarla o
 * quitarla). Nunca hace fallar la operación: si no se puede, queda huérfana.
 */
export async function removeImage(
  supabase: Supabase,
  bucket: string,
  path: string | null,
): Promise<void> {
  if (!path) return;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) console.error(`storage: remove ${bucket}/${path}`, error.message);
}

/** URLs firmadas para una lista de rutas; las que fallen no entran al mapa. */
export async function signedImageUrls(
  bucket: string,
  paths: (string | null | undefined)[],
  expiresIn = SIGNED_URL_SECONDS,
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, expiresIn);
  if (error) {
    console.error(`storage: signed urls ${bucket}`, error.message);
    return out;
  }
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}
