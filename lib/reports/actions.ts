'use server';

import { fail, ok, type ActionResult } from '@/lib/actionResult';
import { SESSION_INVALID_MESSAGE } from '@/lib/auth/requirePermission';
import { getCurrentProfile } from '@/lib/auth/session';
import { EMPTY_SEARCH, type SearchResults } from '@/lib/reports/model';
import { searchEverything } from '@/lib/reports/queries';

/**
 * Búsqueda global de la paleta ⌘K: clientes (nombre, razón social, folio o
 * teléfono) y ventas (folio). Solo lectura; la RLS decide qué devuelve cada
 * bloque, así que basta con tener sesión.
 */
export async function globalSearchAction(query: string): Promise<ActionResult<SearchResults>> {
  const profile = await getCurrentProfile();
  if (!profile) return fail(SESSION_INVALID_MESSAGE);

  const text = typeof query === 'string' ? query.trim().slice(0, 80) : '';
  if (text.length < 2) return ok(EMPTY_SEARCH);

  try {
    return ok(await searchEverything(text));
  } catch {
    return fail('No se pudo buscar. Inténtalo de nuevo.');
  }
}
