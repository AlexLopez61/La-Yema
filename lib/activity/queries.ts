import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import type { Json } from '@/types/database';

// El negocio opera en America/Mexico_City (UTC−6, sin horario de verano).
const BUSINESS_UTC_OFFSET = '-06:00';

export type ActivityRow = {
  id: number;
  action: string;
  entity: string;
  entityId: string | null;
  metadata: Json;
  createdAt: string;
  user: { id: string; fullName: string; email: string } | null;
};

export type ActivityFilters = {
  userId?: string;
  entity?: string;
  action?: string;
  /** Periodo inclusivo, `YYYY-MM-DD` en la zona del negocio; sin ellos no se filtra por fecha. */
  from?: string;
  to?: string;
  limit?: number;
};

/**
 * Últimas entradas de la bitácora (RLS: solo con `configuracion.actividad`),
 * opcionalmente acotadas a un periodo (días completos en la zona del negocio).
 */
export async function listActivity(filters: ActivityFilters = {}): Promise<ActivityRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from('activity_log')
    .select(
      'id, action, entity, entity_id, metadata, created_at, profiles ( id, full_name, email )',
    )
    .order('created_at', { ascending: false })
    .limit(filters.limit ?? 100);

  if (filters.userId) query = query.eq('user_id', filters.userId);
  if (filters.entity) query = query.eq('entity', filters.entity);
  if (filters.action) query = query.eq('action', filters.action);
  if (filters.from) {
    query = query.gte('created_at', `${filters.from}T00:00:00${BUSINESS_UTC_OFFSET}`);
  }
  if (filters.to) {
    const until = toIsoDate(addDays(parseIsoDate(filters.to), 1));
    query = query.lt('created_at', `${until}T00:00:00${BUSINESS_UTC_OFFSET}`);
  }

  const { data, error } = await query;
  if (error) throw new Error(`activity_log: ${error.message}`);

  return (data ?? []).map((row) => ({
    id: row.id,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    metadata: row.metadata,
    createdAt: row.created_at,
    user: row.profiles
      ? { id: row.profiles.id, fullName: row.profiles.full_name, email: row.profiles.email }
      : null,
  }));
}

/** Entidades y acciones distintas presentes en la bitácora (para los filtros). */
export async function listActivityFacets(): Promise<{ entities: string[]; actions: string[] }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('activity_log')
    .select('entity, action')
    .order('created_at', { ascending: false })
    .limit(2000);
  const entities = new Set<string>();
  const actions = new Set<string>();
  for (const row of data ?? []) {
    entities.add(row.entity);
    actions.add(row.action);
  }
  return {
    entities: [...entities].sort((a, b) => a.localeCompare(b, 'es')),
    actions: [...actions].sort((a, b) => a.localeCompare(b, 'es')),
  };
}
