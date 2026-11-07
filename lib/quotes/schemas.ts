import { z } from 'zod';

import { nonNegativeNumber, optionalText, optionalUrl, positiveNumber } from '@/lib/forms';
import { isValidIsoDate } from '@/lib/utils/dateWindow';

const isoDate = (message: string) => z.string().refine((v) => isValidIsoDate(v), message);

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

const emptyToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

const quoteLineSchema = z.object({
  presentationId: z.uuid('Elige una presentación'),
  qty: positiveNumber('Cantidad'),
  unitPrice: optionalPrice,
  lineDiscountPct: discountPct,
});

/**
 * Campos de la nota: los de la cotización y su entrega. La entrega es opcional
 * mientras sea cotización; al confirmar la venta la exige el formulario.
 */
export const quoteFields = {
  id: z.uuid().nullable().optional(),
  customerId: z.uuid('Elige un cliente'),
  date: isoDate('Elige una fecha válida'),
  validUntil: isoDate('Elige hasta cuándo es válida'),
  proposedPayment: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.enum(['efectivo', 'transferencia', 'tarjeta', 'credito']).nullable(),
  ),
  globalDiscount: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : v),
    nonNegativeNumber('Descuento global'),
  ),
  location: optionalUrl,
  address: optionalText(300, 'Dirección'),
  deliveryReferences: optionalText(300, 'Referencias'),
  notes: optionalText(500, 'Observaciones'),
  /** El cliente pide factura (0035); sin el campo, el servidor sigue lo del cliente. */
  requiresInvoice: z.boolean().optional(),
  lines: z.array(quoteLineSchema).min(1, 'Agrega al menos una línea'),
  deliveryKind: z.preprocess(emptyToUndefined, z.enum(['mostrador', 'domicilio']).optional()),
  vehicleId: z.preprocess(emptyToUndefined, z.uuid('Elige la camioneta').optional()),
  deliveryDate: z.preprocess(emptyToUndefined, isoDate('Elige la fecha de entrega').optional()),
  /** Una dirección guardada del cliente; sin ella se usan los campos escritos. */
  deliveryAddressId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  /** Zona de una dirección escrita a mano. */
  deliveryZoneId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  /** Con nombre, la dirección escrita se guarda en el cliente. */
  saveAddressLabel: optionalText(60, 'Nombre de la dirección'),
};

export function refineQuote(
  v: { date: string; validUntil: string; lines: { presentationId: string }[] },
  ctx: z.RefinementCtx,
): void {
  if (v.validUntil < v.date) {
    ctx.addIssue({
      code: 'custom',
      path: ['validUntil'],
      message: 'La vigencia no puede terminar antes de la fecha',
    });
  }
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

export const quoteSchema = z.object(quoteFields).superRefine(refineQuote);

export type QuoteInput = z.input<typeof quoteSchema>;
type QuoteOutput = z.output<typeof quoteSchema>;

/**
 * Entrega de la nota en el payload de `save_quote` y `confirm_note`. Con una
 * dirección guardada el servidor copia sus datos; «se la lleva» no guarda
 * dirección; sin elegir se conserva la dirección escrita (cotizaciones viejas).
 */
export function quoteDeliveryPayload(
  v: Pick<
    QuoteOutput,
    | 'deliveryKind'
    | 'vehicleId'
    | 'deliveryDate'
    | 'deliveryAddressId'
    | 'deliveryZoneId'
    | 'saveAddressLabel'
    | 'location'
    | 'address'
    | 'deliveryReferences'
  >,
) {
  if (v.deliveryKind === 'mostrador') return { delivery_kind: 'mostrador' };
  const written = {
    location: v.location ?? null,
    address: v.address ?? null,
    delivery_references: v.deliveryReferences ?? null,
  };
  if (v.deliveryKind !== 'domicilio') return written;
  return {
    delivery_kind: 'domicilio',
    vehicle_id: v.vehicleId ?? null,
    delivery_date: v.deliveryDate ?? null,
    ...(v.deliveryAddressId
      ? { delivery_address_id: v.deliveryAddressId }
      : {
          ...written,
          delivery_zone_id: v.deliveryZoneId ?? null,
          save_address_label: v.saveAddressLabel ?? null,
        }),
  };
}
