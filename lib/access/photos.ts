import 'server-only';

/**
 * Fotos de perfil de los usuarios (0029): bucket privado `usuarios`, con la
 * ruta en `profiles.avatar_path` (`usuario/<id>/foto-<uuid>.jpg`). El layout
 * las firma una vez y las reparte por id (`UserPhotosProvider`), así cualquier
 * vista que pinta a una persona solo necesita su id.
 */

import { signedImageUrls } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';

export const USER_PHOTO_BUCKET = 'usuarios';

/**
 * El layout no se vuelve a pintar al navegar entre módulos: la URL aguanta una
 * jornada. Si aun así caduca, el avatar regresa a las iniciales.
 */
const PHOTO_URL_SECONDS = 12 * 60 * 60;

/** Foto de cada usuario que tiene una: id → URL firmada. Nunca hace fallar la página. */
export async function loadUserPhotos(): Promise<Record<string, string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, avatar_path')
    .not('avatar_path', 'is', null);
  if (error) {
    console.error('profiles: fotos', error.message);
    return {};
  }
  const urls = await signedImageUrls(
    USER_PHOTO_BUCKET,
    (data ?? []).map((p) => p.avatar_path),
    PHOTO_URL_SECONDS,
  );
  const out: Record<string, string> = {};
  for (const p of data ?? []) {
    const url = p.avatar_path ? urls.get(p.avatar_path) : undefined;
    if (url) out[p.id] = url;
  }
  return out;
}
