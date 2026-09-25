import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';
import { quoteFields, refineQuote } from '@/lib/quotes/schemas';

/** Vacío = 0 (sin descuento). */
const discountPct = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? 0 : v),
  z.coerce
    .number({ message: 'Descuento: escribe un número' })
    .min(0, 'Descuento: no puede ser negativo')
    .max(100, 'Descuento: máximo 100 %'),
);

/** Vacío = precio automático (lo resuelve el servidor). */
const optionalPrice = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  nonNegativeNumber('Precio').optional(),
);

const emptyToZero = (label: string) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : v),
    nonNegativeNumber(label),
  );

const moneyMethod = z.enum(['efectivo', 'transferencia', 'tarjeta']);

const saleLineSchema = z.object({
  presentationId: z.uuid('Elige una presentación'),
  qty: positiveNumber('Cantidad'),
  unitPrice: optionalPrice,
  lineDiscountPct: discountPct,
});

const lineFields = {
  globalDiscount: emptyToZero('Descuento global'),
  notes: optionalText(500, 'Notas'),
  lines: z.array(saleLineSchema).min(1, 'Agrega al menos una línea'),
};

function noDuplicateLines(v: { lines: { presentationId: string }[] }, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  v.lines.forEach((line, index) => {
    if (seen.has(line.presentationId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['lines', index, 'presentationId'],
        message: 'Esa presentación ya está en otra línea',
      });
    }
    seen.add(line.presentationId);
  });
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Elige la fecha');

/** Plan de pagos: fechas y montos que suman el total (el servidor lo valida). */
const scheduleSchema = z
  .array(z.object({ dueDate: isoDate, amount: positiveNumber('Monto') }))
  .min(1, 'Agrega al menos una fecha')
  .max(36, 'Máximo 36 pagos');

/** Cómo se entrega: mostrador (se la lleva) o a domicilio con una camioneta. */
export const deliveryFields = {
  deliveryKind: z.enum(['mostrador', 'domicilio']).optional(),
  vehicleId: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.uuid('Elige la camioneta').optional(),
  ),
  deliveryDate: z.preprocess((v) => (v === '' ? undefined : v), isoDate.optional()),
  deliveryAddress: optionalText(300, 'Dirección'),
  deliveryReferences: optionalText(300, 'Referencias'),
  deliveryLocation: optionalText(500, 'Ubicación'),
  /** Una dirección guardada del cliente; sin ella se usan los campos escritos. */
  deliveryAddressId: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
  /** Zona de una dirección escrita a mano. */
  deliveryZoneId: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
  /** Con nombre, la dirección escrita se guarda en el cliente. */
  saveAddressLabel: optionalText(60, 'Nombre de la dirección'),
};

function deliveryNeedsVehicle(
  v: { deliveryKind?: string; vehicleId?: string },
  ctx: z.RefinementCtx,
): void {
  if (v.deliveryKind === 'domicilio' && !v.vehicleId) {
    ctx.addIssue({
      code: 'custom',
      path: ['vehicleId'],
      message: 'Elige la camioneta que entrega',
    });
  }
}

/** Pago de una venta nueva o de una cotización que se convierte. */
const paymentFields = {
  paymentMethod: z.enum(
    ['efectivo', 'transferencia', 'tarjeta', 'credito'],
    'Elige la forma de pago',
  ),
  initialPayment: emptyToZero('Pago inicial'),
  initialPaymentMethod: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    moneyMethod.nullable(),
  ),
  /** El usuario con `ventas.exceder_credito` confirmó vender sobre el límite. */
  allowOverCredit: z.boolean().optional(),
  /** Crédito: un solo pago por el total, hoy, que todavía no se registra. */
  pendingPayment: z.boolean().optional(),
  /** Crédito: plan de pagos; sin él, un pago a fecha + días de crédito. */
  schedule: scheduleSchema.optional(),
};

function initialPaymentNeedsMethod(
  v: { paymentMethod: string; initialPayment: number; initialPaymentMethod: string | null },
  ctx: z.RefinementCtx,
): void {
  if (v.paymentMethod === 'credito' && v.initialPayment > 0 && !v.initialPaymentMethod) {
    ctx.addIssue({
      code: 'custom',
      path: ['initialPaymentMethod'],
      message: 'Elige cómo se recibió el pago inicial',
    });
  }
}

export const saleSchema = z
  .object({
    customerId: z.uuid('Elige un cliente'),
    warehouseId: z.uuid('Elige el almacén que entrega'),
    ...paymentFields,
    ...deliveryFields,
    ...lineFields,
  })
  .superRefine((v, ctx) => {
    noDuplicateLines(v, ctx);
    initialPaymentNeedsMethod(v, ctx);
    deliveryNeedsVehicle(v, ctx);
  });
export type SaleInput = z.input<typeof saleSchema>;

const optionalMoneyMethod = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  moneyMethod.nullable(),
);

/**
 * Si el total baja de lo cobrado, el servidor regresa la diferencia: pide
 * `reason` y, cuando toca devolución, `refundMethod`.
 */
export const updateSaleSchema = z
  .object({
    id: z.uuid(),
    ...lineFields,
    reason: optionalText(300, 'Motivo'),
    refundMethod: optionalMoneyMethod,
  })
  .superRefine((v, ctx) => noDuplicateLines(v, ctx));
export type UpdateSaleInput = z.input<typeof updateSaleSchema>;

export const convertQuoteSchema = z
  .object({
    quoteId: z.uuid(),
    warehouseId: z.uuid('Elige el almacén que entrega'),
    ...paymentFields,
    ...deliveryFields,
  })
  .superRefine((v, ctx) => {
    initialPaymentNeedsMethod(v, ctx);
    deliveryNeedsVehicle(v, ctx);
  });
export type ConvertQuoteInput = z.input<typeof convertQuoteSchema>;

/** La nota que se confirma como venta: cotización (nueva o guardada) + origen y pago. */
export const confirmNoteSchema = z
  .object({
    ...quoteFields,
    warehouseId: z.uuid('Elige el almacén que entrega'),
    ...paymentFields,
  })
  .superRefine((v, ctx) => {
    refineQuote(v, ctx);
    initialPaymentNeedsMethod(v, ctx);
    deliveryNeedsVehicle(v, ctx);
  });
export type ConfirmNoteInput = z.input<typeof confirmNoteSchema>;

export const rescheduleSchema = z.object({
  saleId: z.uuid(),
  schedule: scheduleSchema,
  reason: z
    .string()
    .trim()
    .min(3, 'Explica por qué se reprograma')
    .max(300, 'Máximo 300 caracteres'),
});
export type RescheduleInput = z.input<typeof rescheduleSchema>;

export const saleDeliverySchema = z
  .object({ saleId: z.uuid(), ...deliveryFields })
  .superRefine((v, ctx) => deliveryNeedsVehicle(v, ctx));
export type SaleDeliveryInput = z.input<typeof saleDeliverySchema>;

export const paymentSchema = z.object({
  saleId: z.uuid(),
  amount: positiveNumber('Monto'),
  method: z.enum(['efectivo', 'transferencia', 'tarjeta'], 'Elige cómo se recibió'),
  notes: optionalText(300, 'Notas'),
});
export type PaymentInput = z.input<typeof paymentSchema>;

export const cancelSaleSchema = z.object({
  saleId: z.uuid(),
  reason: z.string().trim().min(3, 'Explica por qué se cancela').max(300, 'Máximo 300 caracteres'),
  /** Cómo se le regresa el dinero; solo cuando la venta ya entró en un corte cerrado. */
  refundMethod: optionalMoneyMethod,
  /** El producto regresó dañado: sale como merma en el mismo paso. */
  damaged: z.boolean().optional(),
});
export type CancelSaleInput = z.input<typeof cancelSaleSchema>;
