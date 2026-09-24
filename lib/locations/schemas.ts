import { z } from 'zod';

export const locationSchema = z.object({
  customerId: z.uuid('Elige un cliente'),
  address: z.string().trim().max(200, 'Máximo 200 caracteres'),
  zoneId: z.uuid('Elige una colonia o zona').nullable(),
  // Omitted = keep the existing link; null = explicitly remove the point/link.
  coordinates: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .nullable()
    .optional(),
});
export type LocationInput = z.input<typeof locationSchema>;
