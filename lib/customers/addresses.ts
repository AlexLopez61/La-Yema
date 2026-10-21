/**
 * Libreta de direcciones del cliente (`customer_addresses`): tipos compartidos
 * por servidor y cliente. La principal va sincronizada con `customers.address`,
 * `maps_url`, `zone_id` (triggers de la 0013) y `postal_code` (0023).
 */

import { z } from 'zod';

import { optionalPostalCode, optionalText, optionalUrl } from '@/lib/forms';

export type CustomerAddress = {
  id: string;
  customerId: string;
  label: string;
  address: string | null;
  postalCode: string | null;
  references: string | null;
  location: string | null;
  zone: { id: string; name: string } | null;
  isDefault: boolean;
};

export const addressSchema = z
  .object({
    id: z.uuid().optional(),
    customerId: z.uuid(),
    label: z
      .string()
      .trim()
      .min(1, 'Ponle un nombre (Tienda, Bodega…)')
      .max(60, 'Máximo 60 caracteres'),
    address: optionalText(200, 'Dirección'),
    /** Sin la llave, la RPC conserva el código que ya tenía la dirección. */
    postalCode: optionalPostalCode,
    references: optionalText(200, 'Referencias'),
    location: optionalUrl,
    zoneId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
    isDefault: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.address || v.location), {
    path: ['address'],
    message: 'Escribe la dirección o pega el link de Maps',
  });
export type AddressInput = z.input<typeof addressSchema>;

/** «Calle 60 #123 · Zona Centro» para listas y selectores. */
export function addressLine(a: Pick<CustomerAddress, 'address' | 'location' | 'zone'>): string {
  return [a.address ?? (a.location ? 'Ubicación en Maps' : ''), a.zone?.name]
    .filter(Boolean)
    .join(' · ');
}
