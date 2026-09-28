import { z } from 'zod';

import { optionalText } from '@/lib/forms';

const point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/**
 * Guardar la ubicación de una dirección. Sin `addressId` crea la dirección (el
 * cliente todavía no tiene ninguna); `point: null` la deja «por ubicar».
 */
export const addressPointSchema = z.object({
  customerId: z.uuid('Elige un cliente'),
  addressId: z.uuid().optional(),
  label: z
    .string()
    .trim()
    .min(1, 'Ponle un nombre (Tienda, Bodega…)')
    .max(60, 'Máximo 60 caracteres'),
  address: optionalText(200, 'Dirección'),
  references: optionalText(200, 'Referencias'),
  zoneId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
  isDefault: z.boolean().optional(),
  point: point.nullable(),
  source: z.enum(['link', 'mapa', 'gps', 'entrega', 'busqueda']),
});
export type AddressPointInput = z.input<typeof addressPointSchema>;

/** Lo que el usuario pega: un link de Maps o un par de coordenadas. */
export const mapLinkSchema = z
  .string()
  .trim()
  .min(1, 'Pega el link de Maps o las coordenadas')
  .max(2000, 'Ese texto es demasiado largo');

export const placeQuerySchema = z
  .string()
  .trim()
  .min(4, 'Escribe al menos cuatro letras')
  .max(120, 'Máximo 120 caracteres');
