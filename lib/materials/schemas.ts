import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';

/** Material del catálogo (0031): nombre, unidad, costo por unidad y notas. */
export const materialSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: z
    .string()
    .trim()
    .min(2, 'Escribe un nombre de al menos 2 caracteres')
    .max(80, 'Máximo 80 caracteres'),
  unit: z
    .string()
    .trim()
    .min(1, 'Escribe la unidad (pieza, metro…)')
    .max(20, 'Máximo 20 caracteres'),
  cost: nonNegativeNumber('Costo').max(1_000_000, 'Costo: es demasiado grande'),
  notes: optionalText(300, 'Notas'),
});
export type MaterialInput = z.input<typeof materialSchema>;

/** Los materiales de una presentación: cada uno una vez y con cantidad. */
export const presentationMaterialsSchema = z
  .array(
    z.object({
      materialId: z.uuid('Elige el material'),
      qty: positiveNumber('Cantidad').max(100_000, 'Cantidad: es demasiado grande'),
    }),
  )
  .max(30, 'Máximo 30 materiales por presentación')
  .refine((list) => new Set(list.map((m) => m.materialId)).size === list.length, {
    message: 'Un material aparece dos veces',
  });
