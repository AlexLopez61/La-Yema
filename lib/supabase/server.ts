import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { getSupabaseEnv } from './env';

/**
 * Cliente de Supabase para Server Components, Server Actions y Route
 * Handlers. Se crea uno por petición: nunca compartirlo entre peticiones.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabaseEnv();

  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Llamado desde un Server Component, donde no se pueden escribir
          // cookies. No pasa nada: el middleware ya refrescó la sesión.
        }
      },
    },
  });
}
