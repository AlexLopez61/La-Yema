'use client';

/**
 * M6 · Alta y edición de usuario en drawer: `Sheet sm:max-w-md`, header
 * fijo, body de `FormCard`s (Datos · Acceso · Reparto) y footer fijo [Cancelar]
 * [Crear usuario | Guardar cambios]. react-hook-form + Zod; el body se monta
 * keyed por usuario para resetear sin `useEffect`.
 */

import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Truck, UserRound } from 'lucide-react';
import { toast } from 'sonner';

import type { RoleOption } from '@/components/access/UsersView';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CONTROL_CLASS, Field, FormCard, SELECT_CLASS } from '@/components/shared/FormPrimitives';
import { PasswordField } from '@/components/shared/PasswordField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { UserRow } from '@/lib/access/queries';
import type { ActionResult } from '@/lib/actionResult';
import { createUserSchema, updateUserSchema } from '@/lib/access/schemas';
import { createUserAction, updateUserAction } from '@/lib/access/users.actions';
import { WAREHOUSE_KIND_LABEL, type WarehouseRow } from '@/lib/inventory/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'user-form';
const NONE = '__none__';

const CreateSchema = createUserSchema.omit({ defaultWarehouseId: true });
const EditSchema = updateUserSchema.omit({ defaultWarehouseId: true });

type FormValues = {
  fullName: string;
  email: string;
  roleId: string;
  password: string;
  defaultWarehouseId: string;
};

export function UserFormSheet({
  open,
  user,
  roles,
  warehouses,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  user: UserRow | null;
  /** Roles asignables (nivel inferior al del usuario actual). */
  roles: RoleOption[];
  /** Almacenes activos (más el que ya tenga el usuario, aunque esté inactivo). */
  warehouses: WarehouseRow[];
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = user !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar usuario' : 'Nuevo usuario'}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? 'Cambia el nombre, el rol o el almacén. El correo no se modifica desde aquí.'
              : 'La cuenta queda activa de inmediato con la contraseña inicial que definas.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <UserForm
            key={user?.id ?? 'new'}
            user={user}
            roles={roles}
            warehouses={warehouses}
            onPending={setPending}
            onSaved={(id) => {
              onSaved(id);
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function UserForm({
  user,
  roles,
  warehouses,
  onPending,
  onSaved,
}: {
  user: UserRow | null;
  roles: RoleOption[];
  warehouses: WarehouseRow[];
  onPending: (pending: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const isEdit = user !== null;
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const schema = React.useMemo(
    () =>
      isEdit
        ? z.object({
            fullName: EditSchema.shape.fullName,
            roleId: EditSchema.shape.roleId,
            email: z.string(),
            password: z.string(),
            defaultWarehouseId: z.string(),
          })
        : z.object({
            fullName: CreateSchema.shape.fullName,
            email: CreateSchema.shape.email,
            roleId: CreateSchema.shape.roleId,
            password: CreateSchema.shape.password,
            defaultWarehouseId: z.string(),
          }),
    [isEdit],
  );

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      roleId: user?.roleId ?? (roles.length === 1 ? roles[0]!.id : ''),
      password: '',
      defaultWarehouseId: user?.defaultWarehouseId ?? '',
    },
  });

  async function submit(values: FormValues) {
    onPending(true);
    setAlert({ status: 'success' });
    let res: ActionResult<{ id: string }>;
    if (isEdit) {
      const r = await updateUserAction({
        id: user.id,
        fullName: values.fullName,
        roleId: values.roleId,
        defaultWarehouseId: values.defaultWarehouseId || null,
      });
      res = r.ok ? { ok: true, data: { id: user.id } } : r;
    } else {
      res = await createUserAction({
        fullName: values.fullName,
        email: values.email,
        roleId: values.roleId,
        password: values.password,
        defaultWarehouseId: values.defaultWarehouseId || null,
      });
    }
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }

    toast.success(isEdit ? 'Usuario actualizado' : `Cuenta creada para ${values.fullName}`);
    onSaved(res.data.id);
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={handleSubmit(submit)}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard icon={UserRound} title="Datos" hint="Cómo aparece en el sistema">
        <Field label="Nombre completo" required error={errors.fullName?.message}>
          <Input
            {...register('fullName')}
            placeholder="Ej. María Pérez"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            autoFocus
            aria-invalid={Boolean(errors.fullName)}
          />
        </Field>
        {isEdit ? (
          <Field label="Correo">
            <Input value={user.email} readOnly className={cn(CONTROL_CLASS, 'bg-bg-base')} />
          </Field>
        ) : (
          <Field label="Correo" required error={errors.email?.message}>
            <Input
              {...register('email')}
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="persona@correo.com"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
        )}
      </FormCard>

      <FormCard icon={KeyRound} title="Acceso" hint="Rol y contraseña inicial">
        <Field label="Rol" required error={errors.roleId?.message}>
          <Controller
            control={control}
            name="roleId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  className={cn(SELECT_CLASS, 'bg-bg-base')}
                  aria-invalid={Boolean(errors.roleId)}
                >
                  <SelectValue placeholder="Elige un rol" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.id} textValue={r.name}>
                      {r.name}
                      <span className="text-text-tertiary text-xs tabular-nums">
                        nivel {r.level}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        {!isEdit && (
          <Field
            label="Contraseña inicial"
            required
            hint="Entrégasela a la persona; podrá usarla desde ahora."
            error={errors.password?.message}
          >
            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <PasswordField
                  id="user-password"
                  value={field.value}
                  onChange={field.onChange}
                  error={Boolean(errors.password)}
                  showGenerate
                />
              )}
            />
          </Field>
        )}
      </FormCard>

      <FormCard icon={Truck} title="Reparto" hint="De dónde descuentan sus ventas">
        <Field
          label="Almacén por defecto"
          hint="Se preselecciona al vender o trasladar; siempre se puede cambiar."
          error={errors.defaultWarehouseId?.message}
        >
          <Controller
            control={control}
            name="defaultWarehouseId"
            render={({ field }) => (
              <Select
                value={field.value || NONE}
                onValueChange={(v) => field.onChange(v === NONE ? '' : v)}
              >
                <SelectTrigger className={cn(SELECT_CLASS, 'bg-bg-base')}>
                  <SelectValue placeholder="Sin almacén" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sin almacén</SelectItem>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id} textValue={w.name}>
                      {w.name}
                      <span className="text-text-tertiary text-xs">
                        {WAREHOUSE_KIND_LABEL[w.kind].toLowerCase()}
                        {!w.isActive && ' · inactivo'}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
