import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';
import { DEBT_PAYMENT_METHODS, FAILED_REASONS, ROUTE_EXPENSE_KINDS } from '@/lib/deliveries/model';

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

/** Asignar pedidos a una camioneta (null = de regreso al buzón) y, si se quiere, otro día. */
export const assignDeliveriesSchema = z.object({
  saleIds: z.array(z.uuid()).min(1, 'Elige al menos un pedido').max(500),
  vehicleId: z.uuid('Elige quién lo entrega').nullable(),
  date: z.preprocess((v) => (v === '' ? undefined : v), isoDate.optional()),
});
export type AssignDeliveriesInput = z.input<typeof assignDeliveriesSchema>;

/** Fondo de cambio de una ruta (0 = sin fondo). */
export const routeFloatSchema = routeKeySchema.extend({
  amount: nonNegativeNumber('Fondo').max(1_000_000, 'Fondo: escribe un monto menor'),
});
export type RouteFloatInput = z.input<typeof routeFloatSchema>;

/** Campos del gasto en ruta (el ticket llega aparte en el FormData). */
export const routeExpenseSchema = routeKeySchema
  .extend({
    amount: positiveNumber('Monto').max(100_000, 'Monto: escribe un monto menor'),
    kind: z.enum(ROUTE_EXPENSE_KINDS, 'Elige en qué se gastó'),
    notes: optionalText(300, 'Nota'),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'otro' && !v.notes) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Escribe en qué se gastó' });
    }
  });

export const voidRouteExpenseSchema = z.object({
  expenseId: z.uuid(),
  reason: z.string().trim().min(3, 'Explica por qué se quita').max(300),
});
export type VoidRouteExpenseInput = z.input<typeof voidRouteExpenseSchema>;

export const driverDebtPaymentSchema = z
  .object({
    driverId: z.uuid(),
    amount: positiveNumber('Monto'),
    method: z.enum(DEBT_PAYMENT_METHODS, 'Elige cómo paga'),
    notes: optionalText(300, 'Nota'),
  })
  .superRefine((v, ctx) => {
    if (v.method === 'perdon' && (!v.notes || v.notes.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Explica por qué se le perdona' });
    }
  });
export type DriverDebtPaymentInput = z.input<typeof driverDebtPaymentSchema>;

export const voidDebtPaymentSchema = z.object({
  id: z.uuid(),
  reason: z.string().trim().min(3, 'Explica por qué se quita').max(300),
});
export type VoidDebtPaymentInput = z.input<typeof voidDebtPaymentSchema>;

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
