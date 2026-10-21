import { z } from 'zod';

import {
  optionalPhone,
  optionalPostalCode,
  optionalText,
  optionalUrl,
  positiveNumber,
} from '@/lib/forms';
import { LOST_REASONS } from '@/lib/quotes/model';
import { quoteFields } from '@/lib/quotes/schemas';

/**
 * Cotización o pedido del portal. Sin precio ni descuento por renglón: el
 * servidor pone el precio del cliente (`resolve_price`). Con `ordered` (el
 * cliente dijo que sí) se exige cómo lo recibe y, a domicilio, el día y la
 * dirección.
 */
export const portalQuoteSchema = z
  .object({
    id: quoteFields.id,
    customerId: quoteFields.customerId,
    ordered: z.boolean(),
    proposedPayment: quoteFields.proposedPayment,
    notes: quoteFields.notes,
    lines: z
      .array(
        z.object({
          presentationId: z.uuid('Elige una presentación'),
          qty: positiveNumber('Cantidad'),
        }),
      )
      .min(1, 'Agrega al menos un producto'),
    location: quoteFields.location,
    address: quoteFields.address,
    deliveryReferences: quoteFields.deliveryReferences,
    deliveryKind: quoteFields.deliveryKind,
    deliveryDate: quoteFields.deliveryDate,
    deliveryAddressId: quoteFields.deliveryAddressId,
    deliveryZoneId: quoteFields.deliveryZoneId,
    saveAddressLabel: quoteFields.saveAddressLabel,
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.lines.forEach((line, index) => {
      if (seen.has(line.presentationId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['lines', index, 'presentationId'],
          message: 'Esa presentación ya está en el pedido',
        });
      }
      seen.add(line.presentationId);
    });
    if (!v.ordered) return;
    if (!v.deliveryKind) {
      ctx.addIssue({ code: 'custom', path: ['deliveryKind'], message: 'Elige cómo lo recibe' });
      return;
    }
    if (v.deliveryKind !== 'domicilio') return;
    if (!v.deliveryDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['deliveryDate'],
        message: 'Elige el día de la entrega',
      });
    }
    if (!v.deliveryAddressId && !v.address && !v.location) {
      ctx.addIssue({
        code: 'custom',
        path: ['address'],
        message: 'Elige o escribe la dirección de la entrega',
      });
    }
  });

export type PortalQuoteInput = z.input<typeof portalQuoteSchema>;

/** Alta rápida de un cliente desde el portal: lo básico para venderle ya. */
export const portalCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Escribe el nombre del negocio, de al menos 2 caracteres')
    .max(120, 'Máximo 120 caracteres'),
  contactName: optionalText(120, 'Encargado'),
  phone: optionalPhone,
  address: optionalText(200, 'Dirección'),
  postalCode: optionalPostalCode,
  mapsUrl: optionalUrl,
  customerTypeId: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
  zoneId: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
});

export type PortalCustomerInput = z.input<typeof portalCustomerSchema>;

export const portalLostSchema = z
  .object({
    id: z.uuid(),
    reason: z.enum(LOST_REASONS, { message: 'Elige por qué se cancela' }),
    notes: optionalText(300, 'Nota'),
  })
  .refine((v) => v.reason !== 'otro' || Boolean(v.notes), {
    path: ['notes'],
    message: 'Cuenta qué pasó',
  });
