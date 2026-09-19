import { z } from 'zod';

import { optionalText, positiveNumber } from '@/lib/forms';
import { isValidIsoDate } from '@/lib/utils/dateWindow';

const optionalDate = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z
    .string()
    .refine((v) => isValidIsoDate(v), 'Elige una fecha válida')
    .nullable(),
);

const fields = {
  presentationId: z.uuid('Elige una presentación'),
  price: positiveNumber('Precio especial'),
  startsAt: optionalDate,
  endsAt: optionalDate,
  notes: optionalText(300, 'Observaciones'),
};

const rangeIssue = {
  path: ['endsAt'],
  message: 'El vencimiento no puede ser anterior al inicio',
};

function validRange(v: { startsAt: string | null; endsAt: string | null }): boolean {
  return !v.startsAt || !v.endsAt || v.endsAt >= v.startsAt;
}

/** Lo que captura el drawer (el cliente y el id los pone quien lo abre). */
export const customerPriceFormSchema = z.object(fields).refine(validRange, rangeIssue);

export const customerPriceSchema = z
  .object({ id: z.uuid().nullable().optional(), customerId: z.uuid(), ...fields })
  .refine(validRange, rangeIssue);

export type CustomerPriceInput = z.input<typeof customerPriceSchema>;
