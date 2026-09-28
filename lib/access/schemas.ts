import { z } from 'zod';

/** Esquemas Zod de usuarios y roles. Se validan en la Server Action antes de tocar Supabase. */

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Escribe un nombre de al menos 2 caracteres')
  .max(80, 'Máximo 80 caracteres');

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Escribe un correo válido'));

/** Regla única de contraseña: alta de usuario, reset del admin y recuperación. */
export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(72, 'Máximo 72 caracteres');

const optionalUuid = z.uuid().nullable().optional();

export const createUserSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  roleId: z.uuid('Elige un rol'),
  password: passwordSchema,
  defaultWarehouseId: optionalUuid,
});
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z.object({
  id: z.uuid(),
  fullName: fullNameSchema,
  roleId: z.uuid('Elige un rol'),
  defaultWarehouseId: optionalUuid,
});
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({
  id: z.uuid(),
  password: passwordSchema,
});
export type ResetPasswordInput = z.input<typeof resetPasswordSchema>;

export const roleSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: z
    .string()
    .trim()
    .min(2, 'Escribe un nombre de al menos 2 caracteres')
    .max(40, 'Máximo 40 caracteres'),
  level: z.coerce
    .number({ message: 'Escribe un nivel' })
    .int('El nivel debe ser un entero')
    .min(1, 'El nivel mínimo es 1')
    .max(999, 'El nivel máximo es 999'),
  permissionKeys: z.array(z.string()),
});
export type RoleInput = z.input<typeof roleSchema>;
