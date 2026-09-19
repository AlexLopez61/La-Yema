import { z } from 'zod';

import { optionalText, positiveNumber } from '@/lib/forms';
import { OTHER_REASON } from '@/lib/inventory/model';

/**
 * Esquemas de las operaciones de inventario. La cantidad se captura en la
 * unidad base o en una presentación (`presentationId`); el servidor la
 * convierte a unidad base con el factor de la base de datos.
 */

const presentationId = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.uuid().nullable(),
);

const base = {
  productId: z.uuid('Elige un producto'),
  warehouseId: z.uuid('Elige un almacén'),
  qty: positiveNumber('Cantidad'),
  presentationId,
  notes: optionalText(300, 'Notas'),
};

const NOTES_REQUIRED = 'Explica el motivo en las notas';

export const adjustStockSchema = z
  .object({
    ...base,
    direction: z.enum(['in', 'out']),
    reason: z.string().trim().min(2, 'Elige un motivo').max(80, 'Máximo 80 caracteres'),
  })
  .refine((v) => v.reason !== OTHER_REASON || Boolean(v.notes), {
    path: ['notes'],
    message: NOTES_REQUIRED,
  });
export type AdjustStockInput = z.input<typeof adjustStockSchema>;

export const transferStockSchema = z
  .object({
    ...base,
    toWarehouseId: z.uuid('Elige el almacén destino'),
  })
  .refine((v) => v.warehouseId !== v.toWarehouseId, {
    path: ['toWarehouseId'],
    message: 'El destino debe ser distinto del origen',
  });
export type TransferStockInput = z.input<typeof transferStockSchema>;

export const shrinkageSchema = z
  .object({
    ...base,
    reason: z.string().trim().min(2, 'Elige un motivo').max(80, 'Máximo 80 caracteres'),
  })
  .refine((v) => v.reason !== OTHER_REASON || Boolean(v.notes), {
    path: ['notes'],
    message: NOTES_REQUIRED,
  });
export type ShrinkageInput = z.input<typeof shrinkageSchema>;
