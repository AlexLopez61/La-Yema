import { z } from 'zod';

/** Utilidades Zod compartidas por los formularios de catálogos. */

/** Texto opcional: recorta y convierte vacío en `undefined`. */
export const optionalText = (max: number, label = 'Este campo') =>
  z
    .string()
    .trim()
    .max(max, `${label}: máximo ${max} caracteres`)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Teléfono opcional: dígitos, espacios, guiones, paréntesis y +; de 7 a 20 caracteres. */
export const optionalPhone = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(
    z
      .string()
      .regex(/^[+\d][\d\s().-]{6,19}$/, 'Escribe un teléfono válido (7 a 20 caracteres)')
      .optional(),
  );

/** Correo opcional (vacío = sin correo). */
export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.email('Escribe un correo válido').optional());

/** Código postal opcional (México): cinco dígitos; vacío = sin código. */
export const optionalPostalCode = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(
    z
      .string()
      .regex(/^\d{5}$/, 'El código postal lleva 5 dígitos')
      .optional(),
  );

/** URL opcional (vacío = sin enlace). */
export const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.url({ message: 'Escribe un enlace válido (https://…)' }).optional());

/** Monto o cantidad no negativa desde un input de texto o número. */
export const nonNegativeNumber = (label: string) =>
  z.coerce
    .number({ message: `${label}: escribe un número` })
    .min(0, `${label}: no puede ser negativo`);

/** Cantidad estrictamente positiva. */
export const positiveNumber = (label: string) =>
  z.coerce
    .number({ message: `${label}: escribe un número` })
    .gt(0, `${label}: debe ser mayor que cero`);

/** Número positivo opcional (vacío = sin valor). */
export const optionalPositiveNumber = (label: string) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    positiveNumber(label).optional(),
  );

export function toNull<T>(value: T | undefined): T | null {
  return value === undefined ? null : value;
}
