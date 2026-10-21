'use client';

/**
 * M8 · Alta y edición de una presentación: `NajaModal` md con dos `StepCard`
 * (Presentación · Precio) e inputs recesados. Lleva su propia foto (opcional:
 * sin ella se muestra la del producto) y marcarla como predeterminada desmarca
 * la anterior (RPC `save_presentation`). El costo no se captura: es el costo
 * por unidad del producto × lo que trae (0025). El precio va en orden Costo →
 * Ganancia % → Precio de lista (0026): escribir el % llena el precio y cambiar
 * el precio con un % puesto lo recalcula; el % vacío = precio a mano.
 */

import * as React from 'react';
import { useForm, useWatch, Controller, type Resolver } from 'react-hook-form';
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
import { formatCurrency, formatNumber, formatUnitCost } from '@/lib/i18n/formatters';
import { profitOf } from '@/lib/pricing/model';
import { savePresentationAction } from '@/lib/products/actions';
import {
  markupOf,
  markupPrice,
  presentationCost,
  unitLabel,
  type PresentationRow,
  type ProductRow,
} from '@/lib/products/model';
import { cn } from '@/lib/utils';
import { presentationSchema } from '@/lib/products/schemas';

const FORM_ID = 'presentation-form';

type FormValues = {
  name: string;
  factor: string;
  generalPrice: string;
  /** % de ganancia sobre el costo; vacío = precio a mano. */
  markupPct: string;
  isDefault: boolean;
};

/** Número de un campo; vacío o inválido = null. */
function fieldNumber(value: string | undefined): number | null {
  const v = (value ?? '').trim();
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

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

/**
 * Cómo sale el costo: «30 × $1.00 por pieza · gana $45.00». Sin costo por
 * unidad todavía, dónde se captura.
 */
function costNote(
  product: ProductRow,
  factor: number,
  cost: number | null,
  profit: number | null,
  price: number,
): string {
  const unit = unitLabel(product.baseUnit, 1);
  if (!(product.unitCost > 0)) {
    return `${product.name} todavía no tiene costo por ${unit}: captúralo al editar el producto o registra una compra.`;
  }
  if (cost === null)
    return `El costo es ${formatUnitCost(product.unitCost)} por ${unit} × lo que trae.`;
  const result =
    profit === null
      ? ''
      : profit < 0
        ? ` · pierde ${formatCurrency(-profit)}`
        : ` · gana ${formatCurrency(profit)}`;
  const pct = cost !== null ? markupOf(price, cost) : null;
  const pctText =
    profit !== null && pct !== null ? ` (${formatNumber(Math.round(pct * 10) / 10)} %)` : '';
  return `Costo: ${formatNumber(factor)} × ${formatUnitCost(product.unitCost)} por ${unit}${result}${pctText}. Cambia con el costo por ${unit} del producto.`;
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
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(presentationSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: presentation?.name ?? '',
      factor: presentation ? String(presentation.factor) : '',
      generalPrice: presentation ? String(presentation.generalPrice) : '0',
      markupPct: presentation?.markupPct != null ? String(presentation.markupPct) : '',
      isDefault: presentation?.isDefault ?? product.presentations.length === 0,
    },
  });

  const [factorValue, priceValue] = useWatch({ control, name: ['factor', 'generalPrice'] });
  const factor = Number(factorValue);
  const price = Number(priceValue);
  const cost = factorValue !== '' && factor > 0 ? presentationCost(product.unitCost, factor) : null;
  const profit =
    cost !== null && priceValue !== '' && Number.isFinite(price) ? profitOf(price, cost) : null;

  // Costo → % → precio: el % llena el precio; con un % puesto, el precio lo recalcula.
  const costOf = (factorText: string) => {
    const n = fieldNumber(factorText);
    return n !== null && n > 0 ? presentationCost(product.unitCost, n) : null;
  };
  const priceFromMarkup = (factorText: string, markupText: string) => {
    const c = costOf(factorText);
    const m = fieldNumber(markupText);
    if (c === null || !(c > 0) || m === null || m < 0) return;
    setValue('generalPrice', markupPrice(c, m).toFixed(2), { shouldValidate: true });
  };
  const factorField = register('factor', {
    onChange: (e) => priceFromMarkup(e.target.value, getValues('markupPct')),
  });
  const markupField = register('markupPct', {
    onChange: (e) => priceFromMarkup(getValues('factor'), e.target.value),
  });
  const priceField = register('generalPrice', {
    onChange: (e) => {
      if (getValues('markupPct').trim() === '') return;
      const c = costOf(getValues('factor'));
      const p = fieldNumber(e.target.value);
      const m = c !== null && p !== null ? markupOf(p, c) : null;
      if (m !== null && m >= 0) setValue('markupPct', String(m));
    },
  });
  const canMarkup = product.unitCost > 0;

  async function submit(values: FormValues) {
    if (image.compressing) return;
    onPending(true);
    setAlert({ status: 'success' });

    const formData = new FormData();
    formData.set('productId', product.id);
    if (presentation) formData.set('id', presentation.id);
    formData.set('name', values.name);
    formData.set('factor', values.factor);
    formData.set('generalPrice', values.generalPrice);
    // El resolver devuelve los valores parseados: un % vacío llega como null.
    formData.set('markupPct', values.markupPct == null ? '' : String(values.markupPct));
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
              className="bg-recessed"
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
              {...factorField}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="360"
              className="bg-recessed tabular-nums"
              aria-invalid={Boolean(errors.factor)}
            />
          </Field>
        </div>
      </StepCard>

      <StepCard
        step={2}
        title="Precio"
        hint="Por presentación, en pesos. Cada cliente puede tener el suyo."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <p className="text-soft-foreground text-xs">Costo</p>
            <p className="text-foreground flex h-9 items-center text-sm tabular-nums">
              {cost !== null ? formatCurrency(cost) : '—'}
            </p>
          </div>
          <Field label="Ganancia" error={errors.markupPct?.message}>
            <div className="relative">
              <Input
                {...markupField}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder={canMarkup ? 'A mano' : '—'}
                disabled={!canMarkup}
                aria-label="Ganancia sobre el costo, en porcentaje"
                className="bg-recessed pr-7 tabular-nums"
                aria-invalid={Boolean(errors.markupPct)}
              />
              <span
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm"
              >
                %
              </span>
            </div>
          </Field>
          <Field label="Precio de lista" error={errors.generalPrice?.message}>
            <Input
              {...priceField}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className="bg-recessed tabular-nums"
              aria-invalid={Boolean(errors.generalPrice)}
            />
          </Field>
        </div>
        <p
          className={cn(
            'text-xs tabular-nums',
            profit !== null && profit < 0 ? 'text-destructive' : 'text-muted-foreground',
          )}
          role="status"
        >
          {costNote(product, factor, cost, profit, price)}
        </p>
        <Field
          label="Predeterminada"
          hint="Representa al producto en la lista y en su ficha"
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
                <span className="text-soft-foreground">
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
