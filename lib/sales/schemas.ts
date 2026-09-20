import { z } from 'zod';

import { nonNegativeNumber, optionalText, positiveNumber } from '@/lib/forms';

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
    ...lineFields,
  })
  .superRefine((v, ctx) => {
    noDuplicateLines(v, ctx);
    initialPaymentNeedsMethod(v, ctx);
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
  })
  .superRefine((v, ctx) => initialPaymentNeedsMethod(v, ctx));
export type ConvertQuoteInput = z.input<typeof convertQuoteSchema>;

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
