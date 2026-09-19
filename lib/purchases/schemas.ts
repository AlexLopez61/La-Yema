import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';
import { isValidIsoDate } from '@/lib/utils/dateWindow';

const purchaseLineSchema = z.object({
  presentationId: z.uuid('Elige una presentación'),
  qty: positiveNumber('Cantidad'),
  unitPrice: nonNegativeNumber('Precio'),
});

export const purchaseSchema = z
  .object({
    supplierId: z.uuid('Elige un proveedor'),
    warehouseId: z.uuid('Elige el almacén que recibe'),
    date: z.string().refine((v) => isValidIsoDate(v), 'Elige una fecha válida'),
    paymentMethod: z.enum(['efectivo', 'transferencia', 'tarjeta'], 'Elige la forma de pago'),
    notes: optionalText(500, 'Notas'),
    lines: z.array(purchaseLineSchema).min(1, 'Agrega al menos una línea'),
  })
  .superRefine((v, ctx) => {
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

export type PurchaseInput = z.input<typeof purchaseSchema>;
