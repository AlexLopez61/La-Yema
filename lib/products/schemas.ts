import { z } from 'zod';

import {
  nonNegativeNumber,
  optionalPositiveNumber,
  optionalText,
  positiveNumber,
} from '@/lib/forms';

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

/** Presentación: nombre, factor (unidades base por presentación) y precios. */
export const presentationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Escribe el nombre de la presentación')
    .max(40, 'Máximo 40 caracteres'),
  factor: positiveNumber('Factor'),
  purchasePrice: nonNegativeNumber('Precio de compra'),
  generalPrice: nonNegativeNumber('Precio general'),
  wholesalePrice: nonNegativeNumber('Precio de mayoreo'),
  wholesaleMinQty: optionalPositiveNumber('Cantidad mínima de mayoreo'),
  isDefault: z.boolean().default(false),
});
export type PresentationInput = z.input<typeof presentationSchema>;

export const createProductSchema = z.object({
  name: productName,
  baseUnit,
  minStock: nonNegativeNumber('Stock mínimo'),
  notes: optionalText(500, 'Notas'),
  presentation: presentationSchema,
});
export type CreateProductInput = z.input<typeof createProductSchema>;

export const updateProductSchema = z.object({
  id: z.uuid(),
  name: productName,
  baseUnit,
  minStock: nonNegativeNumber('Stock mínimo'),
  notes: optionalText(500, 'Notas'),
});
export type UpdateProductInput = z.input<typeof updateProductSchema>;

export const savePresentationSchema = presentationSchema.extend({
  productId: z.uuid(),
  id: z.uuid().nullable().optional(),
});
export type SavePresentationInput = z.input<typeof savePresentationSchema>;
