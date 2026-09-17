import 'server-only';

import type { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Registra una entrada en `activity_log` vía la RPC `log_activity` (con la
 * sesión del usuario, para que `auth.uid()` quede como autor). Las RPCs de
 * negocio ya escriben su propia entrada; esto es para las Server Actions que
 * escriben directo en una tabla (catálogos, alta de usuario por Admin API).
 *
 * Un fallo al registrar no revierte la operación: se reporta en consola.
 */
export async function logActivity(
  supabase: ServerSupabase,
  action: string,
  entity: string,
  entityId?: string | null,
  metadata?: Record<string, Json | undefined>,
): Promise<void> {
  const { error } = await supabase.rpc('log_activity', {
    p_action: action,
    p_entity: entity,
    p_entity_id: entityId ?? undefined,
    p_metadata: (metadata ?? {}) as Json,
  });
  if (error) {
    console.error('activity_log:', action, entity, entityId, error.message);
  }
}
