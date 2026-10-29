'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { fail, fieldErrorsFromZod, ok, type ActionResult } from '@/lib/actionResult';
import { createClient } from '@/lib/supabase/server';

/**
 * Lo que puede hacer quien abre el link público de una cotización, sin
 * sesión. No hay permiso que revisar: la llave es el token (32+ caracteres al
 * azar) y la RPC solo marca que el cliente dijo que sí. La venta la confirma
 * la oficina. Los mensajes son para el cliente, no para el personal.
 */

const acceptSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{32,128}$/i),
  notes: z.string().trim().max(500, 'Máximo 500 caracteres').optional(),
});

const CUSTOMER_MESSAGE: Record<string, string> = {
  quote_not_found: 'No encontramos esta cotización.',
  quote_expired: 'Esta cotización ya venció. Pide una actualizada.',
  invalid_accept_notes: 'El comentario admite hasta 500 caracteres.',
};

/** El cliente acepta la cotización desde su link (RPC `accept_public_quote`, 0028). */
export async function acceptPublicQuoteAction(input: {
  token: string;
  notes?: string;
}): Promise<ActionResult<{ status: 'aceptada' | 'confirmada' }>> {
  const parsed = acceptSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsFromZod(parsed.error);
    return fail(fieldErrors.notes ?? CUSTOMER_MESSAGE.quote_not_found!, fieldErrors);
  }
  const { token, notes } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('accept_public_quote', {
    p_token: token,
    p_notes: notes || undefined,
  });
  if (error) {
    return fail(
      CUSTOMER_MESSAGE[error.message] ?? 'No pudimos registrar tu respuesta. Intenta de nuevo.',
    );
  }

  const status =
    data && typeof data === 'object' && !Array.isArray(data) && data.status === 'confirmada'
      ? 'confirmada'
      : 'aceptada';
  revalidatePath(`/c/${token}`);
  revalidatePath('/pedidos');
  revalidatePath('/cotizaciones');
  return ok({ status });
}
