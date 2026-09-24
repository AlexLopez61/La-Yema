import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';
import { FAILED_REASONS } from '@/lib/deliveries/model';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Elige la fecha');
const moneyMethod = z.enum(['efectivo', 'transferencia', 'tarjeta'], 'Elige cómo se recibió');

/** Ubicación del teléfono al marcar (opcional: sin permiso de ubicación no llega). */
export const pointSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy: z.number().min(0).optional(),
  })
  .optional();
export type PointInput = z.input<typeof pointSchema>;

export const deliveryStatusSchema = z
  .object({
    saleId: z.uuid(),
    status: z.enum(['en_camino', 'no_entregada', 'por_entregar']),
    reason: z.enum(FAILED_REASONS).optional(),
    notes: optionalText(300, 'Notas'),
    point: pointSchema,
  })
  .superRefine((v, ctx) => {
    if (v.status !== 'no_entregada') return;
    if (!v.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Elige qué pasó' });
    else if (v.reason === 'otro' && !v.notes) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Cuenta brevemente qué pasó' });
    }
  });
export type DeliveryStatusInput = z.input<typeof deliveryStatusSchema>;

/** Campos de texto del formulario de entrega (las imágenes llegan aparte en el FormData). */
export const completeDeliverySchema = z.object({
  saleId: z.uuid(),
  receivedBy: optionalText(120, 'Quién recibe'),
  notes: optionalText(300, 'Notas'),
  paymentAmount: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    nonNegativeNumber('Monto').optional(),
  ),
  paymentMethod: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    moneyMethod.optional(),
  ),
  lat: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().optional()),
  lng: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().optional()),
  accuracy: z.preprocess(
    (v) => (v === '' || v == null ? undefined : v),
    z.coerce.number().optional(),
  ),
});

export const collectPaymentSchema = z.object({
  saleId: z.uuid(),
  amount: positiveNumber('Monto'),
  method: moneyMethod,
  notes: optionalText(300, 'Notas'),
});
export type CollectPaymentInput = z.input<typeof collectPaymentSchema>;

export const rescheduleDeliverySchema = z.object({
  saleId: z.uuid(),
  date: isoDate,
  vehicleId: z.uuid('Elige la camioneta'),
  reason: optionalText(300, 'Motivo'),
});
export type RescheduleDeliveryInput = z.input<typeof rescheduleDeliverySchema>;

export const routeKeySchema = z.object({ date: isoDate, vehicleId: z.uuid() });
export type RouteKeyInput = z.input<typeof routeKeySchema>;

export const routeOrderSchema = routeKeySchema.extend({ saleIds: z.array(z.uuid()).max(500) });
export type RouteOrderInput = z.input<typeof routeOrderSchema>;

export const routeDriverSchema = routeKeySchema.extend({ driverId: z.uuid().nullable() });
export type RouteDriverInput = z.input<typeof routeDriverSchema>;

export const settleRouteSchema = routeKeySchema.extend({
  counted: nonNegativeNumber('Efectivo entregado'),
  notes: optionalText(300, 'Notas'),
});
export type SettleRouteInput = z.input<typeof settleRouteSchema>;

export const vehicleSchema = z.object({
  id: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
  name: z.string().trim().min(2, 'Escribe un nombre de al menos 2 caracteres').max(60),
  brand: optionalText(40, 'Marca'),
  model: optionalText(40, 'Modelo'),
  year: z.preprocess(
    (v) => (v === '' || v == null ? undefined : v),
    z.coerce
      .number({ message: 'Año: escribe un número' })
      .int('Año: escribe un número entero')
      .min(1950, 'Escribe un año entre 1950 y 2100')
      .max(2100, 'Escribe un año entre 1950 y 2100')
      .optional(),
  ),
  plates: optionalText(15, 'Placas'),
  color: optionalText(30, 'Color'),
  driverId: z.preprocess((v) => (v === '' || v === 'none' ? undefined : v), z.uuid().optional()),
  notes: optionalText(300, 'Notas'),
  isActive: z.preprocess((v) => v === 'true' || v === true, z.boolean()),
});
export type VehicleInput = z.input<typeof vehicleSchema>;

export const deliverySettingsSchema = z.object({
  photoRequired: z.boolean(),
  signatureRequired: z.boolean(),
});
export type DeliverySettingsInput = z.input<typeof deliverySettingsSchema>;
