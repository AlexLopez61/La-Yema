import { z } from 'zod';

const price = z.coerce
  .number({ message: 'Escribe un precio' })
  .gt(0, 'El precio debe ser mayor que cero')
  .max(99_999_999, 'El precio es demasiado grande');

const optionalAmount = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce
    .number({ message: 'Escribe un número' })
    .min(0, 'No puede ser negativo')
    .max(99_999_999, 'Es demasiado grande')
    .nullable(),
);

/** Precios de un cliente desde su ficha; `price` null = vuelve al precio de lista. */
export const customerPricesSchema = z.object({
  customerId: z.uuid(),
  prices: z
    .array(z.object({ presentationId: z.uuid(), price: price.nullable() }))
    .max(500, 'Demasiados precios en un solo guardado'),
});
export type CustomerPricesInput = z.input<typeof customerPricesSchema>;

/**
 * «Ajustar precios» de un producto: costo por unidad (null = no cambia), lista
 * de cada presentación revisada y precios de los clientes elegidos.
 */
export const adjustPricesSchema = z.object({
  productId: z.uuid(),
  mode: z.enum(['monto', 'porcentaje']),
  unitCost: optionalAmount,
  presentations: z.array(
    z.object({
      presentationId: z.uuid(),
      listPrice: optionalAmount,
    }),
  ),
  prices: z
    .array(z.object({ customerId: z.uuid(), presentationId: z.uuid(), price }))
    .max(5000, 'Demasiados precios en un solo ajuste'),
});
export type AdjustPricesInput = z.input<typeof adjustPricesSchema>;
