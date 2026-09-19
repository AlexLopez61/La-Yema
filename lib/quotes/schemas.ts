import { z } from 'zod';

import { nonNegativeNumber, optionalText, optionalUrl, positiveNumber } from '@/lib/forms';
import { isValidIsoDate } from '@/lib/utils/dateWindow';

const isoDate = (message: string) => z.string().refine((v) => isValidIsoDate(v), message);

/** Vacío = 0 (sin descuento). */
const discountPct = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? 0 : v),
  z.coerce
    .number({ message: 'Descuento: escribe un número' })
    .min(0, 'Descuento: no puede ser negativo')
    .max(100, 'Descuento: máximo 100 %'),
);

/** Vacío = precio automático (lo resuelve el servidor). */
const optionalPrice = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  nonNegativeNumber('Precio').optional(),
);

const quoteLineSchema = z.object({
  presentationId: z.uuid('Elige una presentación'),
  qty: positiveNumber('Cantidad'),
  unitPrice: optionalPrice,
  lineDiscountPct: discountPct,
});

export const quoteSchema = z
  .object({
    id: z.uuid().nullable().optional(),
    customerId: z.uuid('Elige un cliente'),
    date: isoDate('Elige una fecha válida'),
    validUntil: isoDate('Elige hasta cuándo es válida'),
    proposedPayment: z.preprocess(
      (v) => (v === '' || v === undefined ? null : v),
      z.enum(['efectivo', 'transferencia', 'tarjeta', 'credito']).nullable(),
    ),
    globalDiscount: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? 0 : v),
      nonNegativeNumber('Descuento global'),
    ),
    location: optionalUrl,
    address: optionalText(200, 'Dirección'),
    deliveryReferences: optionalText(300, 'Referencias'),
    notes: optionalText(500, 'Observaciones'),
    lines: z.array(quoteLineSchema).min(1, 'Agrega al menos una línea'),
  })
  .superRefine((v, ctx) => {
    if (v.validUntil < v.date) {
      ctx.addIssue({
        code: 'custom',
        path: ['validUntil'],
        message: 'La vigencia no puede terminar antes de la fecha',
      });
    }
    const seen = new Set<string>();
    v.lines.forEach((line, index) => {
      if (seen.has(line.presentationId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['lines', index, 'presentationId'],
          message: 'Esa presentación ya está en otra línea',
        });
      }
      seen.add(line.presentationId);
    });
  });

export type QuoteInput = z.input<typeof quoteSchema>;
