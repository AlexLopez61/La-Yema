import type { ZodError } from 'zod';

/**
 * Resultado uniforme de toda Server Action (PLAN.md §2). Las actions nunca
 * lanzan: validan con Zod, verifican permiso y devuelven `ok` o `fail`.
 */
export type ActionResult<T = void> =
  { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(
  error: string,
  fieldErrors?: Record<string, string>,
): ActionResult<T> {
  return fieldErrors ? { ok: false, error, fieldErrors } : { ok: false, error };
}

export const INVALID_DATA_MESSAGE = 'Revisa los datos marcados.';

/** Primer mensaje por campo (`a.b` para rutas anidadas). */
export function fieldErrorsFromZod(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.map(String).join('.');
    if (path && !out[path]) out[path] = issue.message;
  }
  return out;
}
