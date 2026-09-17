import 'server-only';

import { createClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';

/**
 * Cliente con `service_role`: bypassa RLS por completo.
 *
 * SOLO para Server Actions que necesitan la Admin API de auth (crear usuarios,
 * restablecer contraseñas). Nunca se importa desde un componente cliente ni
 * se usa para leer o escribir datos de negocio: eso va por el cliente normal
 * con la sesión del usuario, para que RLS y la jerarquía apliquen.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.');
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
