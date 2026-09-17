/**
 * Variables de entorno de Supabase. Solo las públicas (prefijo NEXT_PUBLIC_):
 * las lee tanto el navegador como el servidor y Next las inyecta en build.
 * La clave `service_role` / `sb_secret_*` nunca pasa por aquí.
 */
export type SupabaseEnv = { url: string; key: string };

/** Devuelve la configuración o `null` si falta alguna variable. */
export function readSupabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Nombre actual (clave publishable) con respaldo al nombre clásico (anon),
  // que es el que sigue usando la integración de Vercel.
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url, key };
}

/** Igual que `readSupabaseEnv`, pero lanza un error claro si falta configuración. */
export function getSupabaseEnv(): SupabaseEnv {
  const env = readSupabaseEnv();
  if (!env) {
    throw new Error(
      'Falta configurar Supabase: define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (ver .env.example).',
    );
  }
  return env;
}
