import { z } from 'zod';

import { CATALOG_KINDS } from '@/lib/catalogs/catalogs';

export const catalogItemSchema = z.object({
  kind: z.enum(CATALOG_KINDS),
  id: z.uuid().nullable().optional(),
  name: z
    .string()
    .trim()
    .min(2, 'Escribe un nombre de al menos 2 caracteres')
    .max(60, 'Máximo 60 caracteres'),
  defaultPriceTier: z.enum(['general', 'mayoreo']).optional(),
  warehouseKind: z.enum(['bodega', 'vehiculo']).optional(),
});

export type CatalogItemInput = z.input<typeof catalogItemSchema>;
