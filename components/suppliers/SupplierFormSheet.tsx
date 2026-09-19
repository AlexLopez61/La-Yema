'use client';

/**
 * M6 · Alta y edición de proveedor en drawer (`Sheet sm:max-w-md`): cards
 * Identidad · Contacto · Observaciones y footer fijo con la única primaria.
 */

import * as React from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { NotebookPen, Phone } from 'lucide-react';
import { toast } from 'sonner';

import type { ActionResult } from '@/lib/actionResult';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CONTROL_CLASS, Field, FormCard, TEXTAREA_CLASS } from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { createSupplierAction, updateSupplierAction } from '@/lib/suppliers/actions';
import type { SupplierRow } from '@/lib/suppliers/queries';
import { supplierSchema } from '@/lib/suppliers/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'supplier-form';

type FormValues = {
  name: string;
  company: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
};

export function SupplierFormSheet({
  open,
  supplier,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  supplier: SupplierRow | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = supplier !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar proveedor' : 'Nuevo proveedor'}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? `${supplier.folio} · los productos que surte se editan desde la ficha.`
              : 'Con el nombre basta; los productos que surte se ligan desde la ficha.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <SupplierForm
            key={supplier?.id ?? 'new'}
            supplier={supplier}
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
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear proveedor'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function SupplierForm({
  supplier,
  onPending,
  onSaved,
}: {
  supplier: SupplierRow | null;
  onPending: (p: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(supplierSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: supplier?.name ?? '',
      company: supplier?.company ?? '',
      phone: supplier?.phone ?? '',
      email: supplier?.email ?? '',
      address: supplier?.address ?? '',
      notes: supplier?.notes ?? '',
    },
  });

  async function submit(values: FormValues) {
    onPending(true);
    setAlert({ status: 'success' });
    let res: ActionResult<{ id: string }>;
    if (supplier) {
      const r = await updateSupplierAction({ id: supplier.id, ...values });
      res = r.ok ? { ok: true, data: { id: supplier.id } } : r;
    } else {
      res = await createSupplierAction(values);
    }
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(supplier ? 'Proveedor actualizado' : `Proveedor ${values.name} registrado`);
    onSaved(res.data.id);
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={handleSubmit(submit)}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard>
        <Field label="Nombre" required error={errors.name?.message}>
          <Input
            {...register('name')}
            placeholder="Ej. Granja San Juan"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            autoFocus
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <Field
          label="Empresa"
          hint="Razón social o nombre comercial"
          error={errors.company?.message}
        >
          <Input
            {...register('company')}
            placeholder="Ej. Avícola San Juan SA de CV"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
          />
        </Field>
      </FormCard>

      <FormCard icon={Phone} title="Contacto" hint="Teléfono, correo y dirección">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Teléfono" error={errors.phone?.message}>
            <Input
              {...register('phone')}
              type="tel"
              inputMode="tel"
              placeholder="9991234567"
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.phone)}
            />
          </Field>
          <Field label="Correo" error={errors.email?.message}>
            <Input
              {...register('email')}
              type="email"
              inputMode="email"
              placeholder="ventas@proveedor.com"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
        </div>
        <Field label="Dirección" error={errors.address?.message}>
          <Input
            {...register('address')}
            placeholder="Calle, número, colonia"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
          />
        </Field>
      </FormCard>

      <FormCard icon={NotebookPen} title="Observaciones" hint="Condiciones, horarios, contactos">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Entrega los martes, pago a 8 días…"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
