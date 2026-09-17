import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { getSupabaseEnv } from './env';

/**
 * Cliente de Supabase para componentes de cliente ('use client'). Guarda la
 * sesión en cookies para que el servidor pueda leerla; `@supabase/ssr` lo
 * reutiliza como singleton dentro de la pestaña.
 */
export function createClient() {
  const { url, key } = getSupabaseEnv();
  return createBrowserClient<Database>(url, key);
}
