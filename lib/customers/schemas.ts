import { z } from 'zod';

import {
  nonNegativeNumber,
  optionalEmail,
  optionalPhone,
  optionalPostalCode,
  optionalText,
  optionalUrl,
} from '@/lib/forms';

export const rfcField = z
  .string()
  .trim()
  .toUpperCase()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(
    z
      .string()
      .regex(/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/, 'Escribe un RFC válido (12 o 13 caracteres)')
      .optional(),
  );

export const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Escribe el nombre del negocio, de al menos 2 caracteres')
    .max(120, 'Máximo 120 caracteres'),
  contactName: optionalText(120, 'Encargado'),
  phone: optionalPhone,
  email: optionalEmail,
  address: optionalText(200, 'Dirección'),
  postalCode: optionalPostalCode,
  rfc: rfcField,
  customerTypeId: z.uuid('Elige el tipo de cliente'),
  // «Sin zona» llega del formulario como cadena vacía.
  zoneId: z.preprocess(
    (v) => (v === '' ? null : v),
    z.uuid('Elige una zona de la lista').nullable().optional(),
  ),
  branch: optionalText(80, 'Sucursal'),
  creditLimit: nonNegativeNumber('Límite de crédito'),
  creditDays: z.coerce
    .number({ message: 'Días de crédito: escribe un número' })
    .int('Días de crédito: debe ser un entero')
    .min(0, 'Días de crédito: no puede ser negativo')
    .max(365, 'Días de crédito: máximo 365'),
  mapsUrl: optionalUrl,
  notes: optionalText(500, 'Observaciones'),
});
export type CustomerInput = z.input<typeof customerSchema>;

export const updateCustomerSchema = customerSchema.extend({ id: z.uuid() });
export type UpdateCustomerInput = z.input<typeof updateCustomerSchema>;
