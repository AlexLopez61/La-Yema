'use server';

import { z } from 'zod';
import { fail, ok } from '@/lib/actionResult';
import { requirePermission } from '@/lib/auth/requirePermission';
import { listPendingCustomerQuotes } from '@/lib/quotes/queries';

export async function pendingCustomerQuotesAction(customerId: string) {
  const auth = await requirePermission('cotizaciones.ver');
  if (!auth.ok) return auth;
  if (!z.uuid().safeParse(customerId).success) return fail('Elige un cliente válido.');
  try {
    return ok(await listPendingCustomerQuotes(customerId));
  } catch {
    return fail('No pudimos consultar las cotizaciones pendientes.');
  }
}
