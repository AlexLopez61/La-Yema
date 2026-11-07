import { z } from 'zod';

import { optionalText } from '@/lib/forms';
import { optionalSatCode, rfcField, taxDataFields } from '@/lib/customers/schemas';
import { CANCEL_REASONS, FISCAL_UUID_RE, normalizeFiscalUuid } from '@/lib/invoices/sat';
import { isValidIsoDate } from '@/lib/utils/dateWindow';

/** Datos fiscales del cliente desde la nota, la ficha del pedido o Facturas. */
export const taxDataSchema = z.object({ customerId: z.uuid(), ...taxDataFields });
export type TaxDataInput = z.input<typeof taxDataSchema>;

const fiscalUuid = z
  .string()
  .transform((v) => normalizeFiscalUuid(v))
  .pipe(z.string().regex(FISCAL_UUID_RE, 'El folio fiscal son 36 caracteres: 8-4-4-4-12'));

/** Lo que viaja en el FormData de «Registrar factura», además de los archivos. */
export const registerInvoiceSchema = z.object({
  saleIds: z.array(z.uuid()).min(1, 'Elige al menos un pedido'),
  fiscalUuid,
  series: optionalText(25, 'Serie'),
  number: optionalText(40, 'Folio'),
  issuedOn: z.string().refine((v) => isValidIsoDate(v), 'Elige la fecha de la factura'),
  total: z.coerce
    .number({ message: 'Total: escribe un número' })
    .min(0, 'Total: no puede ser negativo'),
  paymentMethod: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.enum(['PUE', 'PPD']).optional(),
  ),
  paymentForm: optionalSatCode(/^\d{2}$/, 'Elige la forma de pago'),
  cfdiUse: optionalSatCode(/^[A-Z]{1,2}\d{2}$/, 'Elige el uso de la lista'),
  receiverRfc: rfcField,
  receiverName: optionalText(254, 'Razón social'),
  notes: optionalText(500, 'Notas'),
  saveTaxData: z.boolean().optional(),
  confirm: z.boolean().optional(),
});
export type RegisterInvoiceInput = z.input<typeof registerInvoiceSchema>;

export const cancelInvoiceSchema = z.object({
  id: z.uuid(),
  reason: z.enum(CANCEL_REASONS, 'Elige el motivo con el que se canceló en el SAT'),
  notes: optionalText(300, 'Notas'),
});
export type CancelInvoiceInput = z.input<typeof cancelInvoiceSchema>;
