'use client';

/**
 * M8 · Alta y edición de una presentación: `NajaModal` md con dos `StepCard`
 * (Presentación · Precios) e inputs recesados. Lleva su propia foto (opcional:
 * sin ella se muestra la del producto) y marcarla como predeterminada desmarca
 * la anterior (RPC `save_presentation`).
 */

import * as React from 'react';
import { useForm, Controller, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ImageField, useImageField } from '@/components/shared/ImageField';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import { Switch } from '@/components/ui/switch';
import { savePresentationAction } from '@/lib/products/actions';
import { unitLabel, type PresentationRow, type ProductRow } from '@/lib/products/model';
import { presentationSchema } from '@/lib/products/schemas';

const FORM_ID = 'presentation-form';

type FormValues = {
  name: string;
  factor: string;
  purchasePrice: string;
  generalPrice: string;
  isDefault: boolean;
};

export function PresentationModal({
  target,
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado; `presentation` null = alta. */
  target: { product: ProductRow; presentation: PresentationRow | null } | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = Boolean(target?.presentation);

  return (
    <NajaModal
      open={target !== null}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Boxes}
      title={isEdit ? 'Editar presentación' : 'Nueva presentación'}
      description={
        target
          ? `${target.product.name} · la existencia se lleva en ${unitLabel(target.product.baseUnit, 2)}`
          : undefined
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Agregar presentación'}
          </Button>
        </>
      }
    >
      {target && (
        <PresentationForm
          key={target.presentation?.id ?? `new-${target.product.id}`}
          product={target.product}
          presentation={target.presentation}
          onPending={setPending}
          onSaved={() => {
            onSaved();
            onOpenChange(false);
          }}
        />
      )}
    </NajaModal>
  );
}

function PresentationForm({
  product,
  presentation,
  onPending,
  onSaved,
}: {
  product: ProductRow;
  presentation: PresentationRow | null;
  onPending: (p: boolean) => void;
  onSaved: () => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const image = useImageField(presentation?.imageUrl ?? null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(presentationSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: presentation?.name ?? '',
      factor: presentation ? String(presentation.factor) : '',
      purchasePrice: presentation ? String(presentation.purchasePrice) : '0',
      generalPrice: presentation ? String(presentation.generalPrice) : '0',
      isDefault: presentation?.isDefault ?? product.presentations.length === 0,
    },
  });

  async function submit(values: FormValues) {
    if (image.compressing) return;
    onPending(true);
    setAlert({ status: 'success' });

    const formData = new FormData();
    formData.set('productId', product.id);
    if (presentation) formData.set('id', presentation.id);
    formData.set('name', values.name);
    formData.set('factor', values.factor);
    formData.set('purchasePrice', values.purchasePrice);
    formData.set('generalPrice', values.generalPrice);
    formData.set('isDefault', String(values.isDefault));
    image.appendTo(formData);

    const res = await savePresentationAction(formData);
    onPending(false);
    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(presentation ? `${values.name} actualizada` : `${values.name} agregada`);
    onSaved();
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      <StepCard step={1} title="Presentación" hint="Nombre, foto y cuántas unidades base trae">
        <ImageField
          field={image}
          icon={Boxes}
          alt={`Foto de ${product.name}`}
          label="Foto"
          hint="Opcional. Sin foto propia se usa la del producto."
          size="md"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre" required error={errors.name?.message}>
            <Input
              {...register('name')}
              placeholder="Ej. Caja"
              className="bg-bg-base"
              autoFocus
              aria-invalid={Boolean(errors.name)}
            />
          </Field>
          <Field
            label={`${unitLabel(product.baseUnit, 2)} por presentación`}
            required
            error={errors.factor?.message}
          >
            <Input
              {...register('factor')}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="360"
              className="bg-bg-base tabular-nums"
              aria-invalid={Boolean(errors.factor)}
            />
          </Field>
        </div>
      </StepCard>

      <StepCard
        step={2}
        title="Precios"
        hint="Por presentación, en pesos. Cada cliente puede tener el suyo."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Costo" error={errors.purchasePrice?.message}>
            <Input
              {...register('purchasePrice')}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className="bg-bg-base tabular-nums"
              aria-invalid={Boolean(errors.purchasePrice)}
            />
          </Field>
          <Field label="Precio de lista" error={errors.generalPrice?.message}>
            <Input
              {...register('generalPrice')}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className="bg-bg-base tabular-nums"
              aria-invalid={Boolean(errors.generalPrice)}
            />
          </Field>
        </div>
        <Field
          label="Predeterminada"
          hint="Es la que se propone al vender y cotizar"
          error={errors.isDefault?.message}
        >
          <Controller
            control={control}
            name="isDefault"
            render={({ field }) => (
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  disabled={presentation?.isDefault === true}
                  aria-label="Predeterminada"
                />
                <span className="text-text-secondary">
                  {presentation?.isDefault
                    ? 'Ya es la predeterminada; elige otra desde la lista para cambiarla'
                    : 'Usar como presentación predeterminada'}
                </span>
              </label>
            )}
          />
        </Field>
      </StepCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
