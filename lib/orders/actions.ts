'use server';

import { z } from 'zod';

import { fail, INVALID_DATA_MESSAGE, ok, type ActionResult } from '@/lib/actionResult';
import { requireAnyPermission } from '@/lib/auth/requirePermission';
import type { TimelineEvent } from '@/lib/orders/model';
import { getOrderTimeline } from '@/lib/orders/queries';
import type { QuoteRow } from '@/lib/quotes/model';
import { getQuote } from '@/lib/quotes/queries';
import type { SaleRow } from '@/lib/sales/model';
import { getSale } from '@/lib/sales/queries';

export type OrderDetail = {
  sale: SaleRow | null;
  quote: QuoteRow | null;
  timeline: TimelineEvent[];
};

const inputSchema = z.object({
  quoteId: z.uuid().nullable(),
  saleId: z.uuid().nullable(),
});

/**
 * Ficha de un pedido bajo demanda: la venta (si la hay y es visible), la
 * cotización (solo si no hay venta: su ficha manda) y el historial.
 */
export async function getOrderDetailAction(input: {
  quoteId: string | null;
  saleId: string | null;
}): Promise<ActionResult<OrderDetail>> {
  const auth = await requireAnyPermission(['ventas.ver', 'cotizaciones.ver']);
  if (!auth.ok) return auth;
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success || (!parsed.data.quoteId && !parsed.data.saleId)) {
    return fail(INVALID_DATA_MESSAGE);
  }
  const { quoteId, saleId } = parsed.data;

  try {
    const [sale, timeline] = await Promise.all([
      saleId ? getSale(saleId) : null,
      getOrderTimeline(quoteId, saleId),
    ]);
    const quote = !sale && quoteId ? await getQuote(quoteId) : null;
    if (!sale && !quote) return fail('No encontramos este pedido o no tienes permiso para verlo.');
    return ok({ sale, quote, timeline });
  } catch {
    return fail('No pudimos cargar el pedido. Intenta de nuevo.');
  }
}
