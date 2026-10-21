import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';

const productName = z
  .string()
  .trim()
  .min(2, 'Escribe un nombre de al menos 2 caracteres')
  .max(80, 'Máximo 80 caracteres');

const baseUnit = z
  .string()
  .trim()
  .min(1, 'Escribe la unidad base (pieza, kilo…)')
  .max(20, 'Máximo 20 caracteres');

/** Costo de una unidad base: el de cada presentación sale de aquí (0025). */
const unitCost = nonNegativeNumber('Costo por unidad');

/** % de ganancia sobre el costo (0026); vacío = precio a mano. */
const markupPct = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce
    .number({ message: 'Ganancia: escribe un número' })
    .min(0, 'Ganancia: no puede ser negativa')
    .max(10000, 'Ganancia: es demasiado grande')
    .nullable(),
);

/**
 * Presentación: nombre, factor (unidades base por presentación), precio de
 * lista y, opcional, su % de ganancia sobre el costo. El costo no se captura:
 * es el costo por unidad × el factor.
 */
export const presentationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Escribe el nombre de la presentación')
    .max(40, 'Máximo 40 caracteres'),
  factor: positiveNumber('Factor'),
  generalPrice: nonNegativeNumber('Precio de lista'),
  markupPct,
  isDefault: z.boolean().default(false),
});
export type PresentationInput = z.input<typeof presentationSchema>;

export const createProductSchema = z.object({
  name: productName,
  baseUnit,
  minStock: nonNegativeNumber('Stock mínimo'),
  unitCost,
  notes: optionalText(500, 'Notas'),
  presentation: presentationSchema,
});
export type CreateProductInput = z.input<typeof createProductSchema>;

export const updateProductSchema = z.object({
  id: z.uuid(),
  name: productName,
  baseUnit,
  minStock: nonNegativeNumber('Stock mínimo'),
  unitCost,
  notes: optionalText(500, 'Notas'),
});
export type UpdateProductInput = z.input<typeof updateProductSchema>;

export const savePresentationSchema = presentationSchema.extend({
  productId: z.uuid(),
  id: z.uuid().nullable().optional(),
});
export type SavePresentationInput = z.input<typeof savePresentationSchema>;
