'use client';

/**
 * M6 · Alta y edición de cliente en drawer (`Sheet sm:max-w-xl`): cards
 * Identidad (con la foto del cliente, opcional) · Contacto · Ubicación ·
 * Condiciones · Observaciones, footer fijo con la única primaria.
 * react-hook-form + Zod (`customerSchema`); la foto viaja en el FormData.
 */

import * as React from 'react';
import { Controller, useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { HandCoins, MapPin, NotebookPen, Phone, Store } from 'lucide-react';
import { toast } from 'sonner';

import type { ActionResult } from '@/lib/actionResult';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ImageField, useImageField } from '@/components/shared/ImageField';
import {
  CONTROL_CLASS,
  Field,
  FormCard,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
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
import { Textarea } from '@/components/ui/textarea';
import type { CatalogItem } from '@/lib/catalogs/catalogs';
import { createCustomerAction, updateCustomerAction } from '@/lib/customers/actions';
import type { CustomerRow } from '@/lib/customers/queries';
import { customerSchema } from '@/lib/customers/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'customer-form';
const NONE = '__none__';

type FormValues = {
  name: string;
  businessName: string;
  phone: string;
  email: string;
  address: string;
  rfc: string;
  customerTypeId: string;
  zoneId: string;
  branch: string;
  creditLimit: string;
  creditDays: string;
  mapsUrl: string;
  notes: string;
};

export function CustomerFormSheet({
  open,
  customer,
  customerTypes,
  zones,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  customer: CustomerRow | null;
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = customer !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar cliente' : 'Nuevo cliente'}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? `${customer.folio} · los cambios aplican a ventas y cotizaciones nuevas.`
              : 'Con nombre y tipo basta; el resto se completa desde la ficha.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <CustomerForm
            key={customer?.id ?? 'new'}
            customer={customer}
            customerTypes={customerTypes}
            zones={zones}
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
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear cliente'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function CustomerForm({
  customer,
  customerTypes,
  zones,
  onPending,
  onSaved,
}: {
  customer: CustomerRow | null;
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  onPending: (p: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const image = useImageField(customer?.imageUrl ?? null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(customerSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: customer?.name ?? '',
      businessName: customer?.businessName ?? '',
      phone: customer?.phone ?? '',
      email: customer?.email ?? '',
      address: customer?.address ?? '',
      rfc: customer?.rfc ?? '',
      customerTypeId:
        customer?.customerTypeId ?? (customerTypes.length === 1 ? customerTypes[0]!.id : ''),
      zoneId: customer?.zoneId ?? '',
      branch: customer?.branch ?? '',
      creditLimit: customer ? String(customer.creditLimit) : '0',
      creditDays: customer ? String(customer.creditDays) : '0',
      mapsUrl: customer?.mapsUrl ?? '',
      notes: customer?.notes ?? '',
    },
  });

  async function submit(values: FormValues) {
    if (image.compressing) return;
    onPending(true);
    setAlert({ status: 'success' });

    const formData = new FormData();
    for (const [key, value] of Object.entries(values)) formData.set(key, value ?? '');
    image.appendTo(formData);

    let res: ActionResult<{ id: string }>;
    if (customer) {
      formData.set('id', customer.id);
      const r = await updateCustomerAction(formData);
      res = r.ok ? { ok: true, data: { id: customer.id } } : r;
    } else {
      res = await createCustomerAction(formData);
    }
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(customer ? 'Cliente actualizado' : `Cliente ${values.name} registrado`);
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
        <ImageField
          field={image}
          icon={Store}
          alt="Foto del cliente"
          label="Foto del cliente"
          hint="Opcional: logotipo o fachada del negocio. Se ve en la lista, en su ficha y al hacer una nota."
        />
        <Field label="Nombre" required error={errors.name?.message}>
          <Input
            {...register('name')}
            placeholder="Ej. María Pérez"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            autoFocus
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <Field label="Nombre del negocio" error={errors.businessName?.message}>
          <Input
            {...register('businessName')}
            placeholder="Ej. Abarrotes Doña Mary"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
          />
        </Field>
        <Field label="Tipo de cliente" required error={errors.customerTypeId?.message}>
          <Controller
            control={control}
            name="customerTypeId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  className={cn(SELECT_CLASS, 'bg-bg-base')}
                  aria-label="Tipo de cliente"
                  aria-invalid={Boolean(errors.customerTypeId)}
                >
                  <SelectValue placeholder="Elige un tipo" />
                </SelectTrigger>
                <SelectContent>
                  {customerTypes.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </FormCard>

      <FormCard icon={Phone} title="Contacto" hint="Teléfono y correo del cliente">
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
              placeholder="cliente@correo.com"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
        </div>
      </FormCard>

      <FormCard icon={MapPin} title="Ubicación" hint="Zona de reparto y dirección de entrega">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Zona" error={errors.zoneId?.message}>
            <Controller
              control={control}
              name="zoneId"
              render={({ field }) => (
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? '' : v)}
                >
                  <SelectTrigger className={cn(SELECT_CLASS, 'bg-bg-base')}>
                    <SelectValue placeholder="Sin zona" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sin zona</SelectItem>
                    {zones.map((z) => (
                      <SelectItem key={z.id} value={z.id}>
                        {z.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Sucursal" hint="Opcional, solo informativo" error={errors.branch?.message}>
            <Input
              {...register('branch')}
              placeholder="Ej. Matriz"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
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
        <Field label="Link de Google Maps" error={errors.mapsUrl?.message}>
          <Input
            {...register('mapsUrl')}
            type="url"
            inputMode="url"
            placeholder="https://maps.app.goo.gl/…"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            aria-invalid={Boolean(errors.mapsUrl)}
          />
        </Field>
      </FormCard>

      <FormCard icon={HandCoins} title="Condiciones" hint="Crédito y datos fiscales">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Límite de crédito"
            hint="0 = vende de contado"
            error={errors.creditLimit?.message}
          >
            <Input
              {...register('creditLimit')}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.creditLimit)}
            />
          </Field>
          <Field label="Días de crédito" error={errors.creditDays?.message}>
            <Input
              {...register('creditDays')}
              type="number"
              inputMode="numeric"
              min={0}
              max={365}
              step={1}
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.creditDays)}
            />
          </Field>
        </div>
        <Field label="RFC" hint="Opcional" error={errors.rfc?.message}>
          <Input
            {...register('rfc')}
            placeholder="XAXX010101000"
            maxLength={13}
            className={cn(CONTROL_CLASS, 'bg-bg-base font-mono uppercase')}
            aria-invalid={Boolean(errors.rfc)}
          />
        </Field>
      </FormCard>

      <FormCard icon={NotebookPen} title="Observaciones" hint="Notas internas sobre el cliente">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Horario de entrega, referencias, acuerdos…"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
