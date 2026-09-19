import { z } from 'zod';

import { optionalEmail, optionalPhone, optionalText } from '@/lib/forms';

export const supplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Escribe un nombre de al menos 2 caracteres')
    .max(120, 'Máximo 120 caracteres'),
  company: optionalText(120, 'Empresa'),
  phone: optionalPhone,
  email: optionalEmail,
  address: optionalText(200, 'Dirección'),
  notes: optionalText(500, 'Observaciones'),
});
export type SupplierInput = z.input<typeof supplierSchema>;

export const updateSupplierSchema = supplierSchema.extend({ id: z.uuid() });
export type UpdateSupplierInput = z.input<typeof updateSupplierSchema>;

export const supplierProductsSchema = z.object({
  supplierId: z.uuid(),
  productIds: z.array(z.uuid()),
});
export type SupplierProductsInput = z.input<typeof supplierProductsSchema>;
