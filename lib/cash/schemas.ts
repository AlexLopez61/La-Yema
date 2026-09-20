import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';

const moneyMethod = z.enum(['efectivo', 'transferencia', 'tarjeta'], 'Elige la forma de pago');

/** Fecha opcional del movimiento (vacía = hoy); el servidor rechaza fechas futuras. */
const optionalDate = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.iso.date('Escribe una fecha válida').optional(),
);

const entryFields = {
  date: optionalDate,
  concept: z
    .string()
    .trim()
    .min(2, 'Escribe un concepto de al menos 2 caracteres')
    .max(120, 'Máximo 120 caracteres'),
  categoryId: z.uuid('Elige una categoría'),
  amount: positiveNumber('Monto'),
  method: moneyMethod,
  notes: optionalText(300, 'Notas'),
};

export const incomeSchema = z.object({
  ...entryFields,
  reference: optionalText(80, 'Referencia'),
});
export type IncomeInput = z.input<typeof incomeSchema>;

export const expenseSchema = z.object({
  ...entryFields,
  supplierId: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.uuid('Elige un proveedor').nullable(),
  ),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

export const voidEntrySchema = z.object({
  kind: z.enum(['income', 'expense']),
  id: z.uuid(),
  reason: z.string().trim().min(3, 'Explica por qué se anula').max(300, 'Máximo 300 caracteres'),
});
export type VoidEntryInput = z.input<typeof voidEntrySchema>;

export const closeCashSchema = z.object({
  date: z.iso.date('Elige la fecha del corte'),
  openingCash: nonNegativeNumber('Caja inicial'),
  countedCash: nonNegativeNumber('Efectivo contado'),
  notes: optionalText(500, 'Notas'),
});
export type CloseCashInput = z.input<typeof closeCashSchema>;
