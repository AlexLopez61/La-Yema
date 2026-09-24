'use client';

/**
 * M6 · Precio especial de un cliente en drawer (`Sheet sm:max-w-md`):
 * presentación (con su precio normal a la vista), precio especial, vigencia
 * opcional y observaciones. En edición ofrece Desactivar / Reactivar (borrado
 * lógico). react-hook-form + Zod (`customerPriceSchema`).
 */

import * as React from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarRange, NotebookPen } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  CONTROL_CLASS,
  Field,
  FormCard,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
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
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { saveCustomerPriceAction, setCustomerPriceActiveAction } from '@/lib/pricing/actions';
import type { CustomerPriceRow, PresentationOption } from '@/lib/pricing/model';
import { customerPriceFormSchema } from '@/lib/pricing/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'customer-price-form';

type FormValues = {
  presentationId: string;
  price: string;
  startsAt: string;
  endsAt: string;
  notes: string;
};

export function CustomerPriceSheet({
  open,
  customer,
  price,
  presentations,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  customer: { id: string; name: string } | null;
  /** null = alta. */
  price: CustomerPriceRow | null;
  presentations: PresentationOption[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = price !== null;
  const inactive = price?.status === 'inactivo';

  async function toggleActive() {
    if (!price) return;
    setPending(true);
    const res = await setCustomerPriceActiveAction(price.id, inactive);
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(inactive ? 'Precio especial reactivado' : 'Precio especial desactivado');
    onSaved();
    onOpenChange(false);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar precio especial' : 'Nuevo precio especial'}
          </SheetTitle>
          <SheetDescription>
            {customer
              ? `Para ${customer.name}. Mientras esté vigente gana al mayoreo y al precio general.`
              : ''}
          </SheetDescription>
        </SheetHeader>

        {open && customer && (
          <PriceForm
            key={price?.id ?? 'new'}
            customerId={customer.id}
            price={price}
            presentations={presentations}
            onPending={setPending}
            onSaved={() => {
              onSaved();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center gap-2 border-t px-6 py-4">
          {isEdit && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => void toggleActive()}
              className={cn('mr-auto', !inactive && 'text-danger-text hover:text-danger-text')}
            >
              {inactive ? 'Reactivar' : 'Desactivar'}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className={cn(!isEdit && 'ml-auto')}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Guardar precio'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function PriceForm({
  customerId,
  price,
  presentations,
  onPending,
  onSaved,
}: {
  customerId: string;
  price: CustomerPriceRow | null;
  presentations: PresentationOption[];
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(customerPriceFormSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      presentationId:
        price?.presentationId ?? (presentations.length === 1 ? presentations[0]!.id : ''),
      price: price ? String(price.price) : '',
      startsAt: price?.startsAt ?? '',
      endsAt: price?.endsAt ?? '',
      notes: price?.notes ?? '',
    },
  });

  const presentationId = useWatch({ control, name: 'presentationId' });
  const option = presentations.find((p) => p.id === presentationId);

  async function submit(values: FormValues) {
    onPending(true);
    setAlert({ status: 'success' });
    const res = await saveCustomerPriceAction({
      id: price?.id ?? null,
      customerId,
      presentationId: values.presentationId,
      price: values.price,
      startsAt: values.startsAt,
      endsAt: values.endsAt,
      notes: values.notes,
    });
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(price ? 'Precio especial actualizado' : 'Precio especial guardado');
    onSaved();
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={handleSubmit(submit)}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard>
        <Field label="Presentación" required error={errors.presentationId?.message}>
          <Controller
            control={control}
            name="presentationId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  className={cn(SELECT_CLASS, 'bg-bg-base')}
                  aria-label="Presentación"
                  aria-invalid={Boolean(errors.presentationId)}
                >
                  <SelectValue placeholder="Elige una presentación" />
                </SelectTrigger>
                <SelectContent>
                  {presentations.map((p) => (
                    <SelectItem key={p.id} value={p.id} textValue={p.label}>
                      {p.label}
                      <span className="text-text-tertiary text-xs tabular-nums">
                        {formatCurrency(p.generalPrice)}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field
          label="Precio especial"
          required
          error={errors.price?.message}
          hint={
            option
              ? `Precio normal ${formatCurrency(option.generalPrice)}${
                  option.wholesalePrice > 0
                    ? ` · mayoreo ${formatCurrency(option.wholesalePrice)}${
                        option.wholesaleMinQty
                          ? ` desde ${formatNumber(option.wholesaleMinQty)}`
                          : ''
                      }`
                    : ''
                }`
              : undefined
          }
        >
          <Input
            {...register('price')}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            placeholder="0.00"
            className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
            aria-invalid={Boolean(errors.price)}
          />
        </Field>
      </FormCard>

      <FormCard
        icon={CalendarRange}
        title="Vigencia"
        hint="Vacío = sin límite. Al vencer, el cliente regresa a su precio normal."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Inicio" htmlFor="price-starts-at" error={errors.startsAt?.message}>
            <Controller
              control={control}
              name="startsAt"
              render={({ field }) => (
                <DatePicker
                  id="price-starts-at"
                  ref={field.ref}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  clearable
                  placeholder="Desde ya"
                  className={cn(CONTROL_CLASS, 'bg-bg-base')}
                  aria-invalid={Boolean(errors.startsAt)}
                />
              )}
            />
          </Field>
          <Field label="Vencimiento" htmlFor="price-ends-at" error={errors.endsAt?.message}>
            <Controller
              control={control}
              name="endsAt"
              render={({ field }) => (
                <DatePicker
                  id="price-ends-at"
                  ref={field.ref}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  clearable
                  placeholder="Sin vencimiento"
                  className={cn(CONTROL_CLASS, 'bg-bg-base')}
                  aria-invalid={Boolean(errors.endsAt)}
                />
              )}
            />
          </Field>
        </div>
      </FormCard>

      <FormCard icon={NotebookPen} title="Observaciones" hint="Por qué se acordó este precio">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Ej. Acordado por volumen mensual"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
