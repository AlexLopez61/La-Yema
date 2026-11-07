'use client';

/**
 * M6 · Alta y edición de producto en drawer (`Sheet sm:max-w-xl`). Abre con la
 * foto del producto (`ImageField`, opcional, se puede cambiar o quitar). Sigue
 * el costo por unidad base (0025): el de cada presentación sale de ahí, así
 * que en alta la presentación inicial muestra su costo calculado y su
 * ganancia (Costo → Ganancia % → Precio de lista, 0026: el % llena el precio),
 * y en edición la card lista cuánto queda costando cada
 * presentación. En alta incluye la presentación inicial con su propia foto
 * (queda como predeterminada); las demás se agregan desde la ficha.
 */

import * as React from 'react';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, HandCoins, NotebookPen, Package } from 'lucide-react';
import { toast } from 'sonner';

import type { ActionResult } from '@/lib/actionResult';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CONTROL_CLASS, Field, FormCard, TEXTAREA_CLASS } from '@/components/shared/FormPrimitives';
import { ImageField, useImageField } from '@/components/shared/ImageField';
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
import { formatCurrency, formatNumber, formatUnitCost } from '@/lib/i18n/formatters';
import { materialsCost } from '@/lib/materials/model';
import { profitOf } from '@/lib/pricing/model';
import { createProductAction, updateProductAction } from '@/lib/products/actions';
import {
  markupOf,
  markupPrice,
  presentationCost,
  unitLabel,
  type ProductRow,
} from '@/lib/products/model';
import { createProductSchema } from '@/lib/products/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'product-form';

type FormValues = {
  name: string;
  baseUnit: string;
  minStock: string;
  unitCost: string;
  notes: string;
  presentation: {
    name: string;
    factor: string;
    generalPrice: string;
    /** % de ganancia sobre el costo; vacío = precio a mano. */
    markupPct: string;
    isDefault: boolean;
  };
};

/** Número de un campo del formulario; vacío o inválido = null. */
function fieldNumber(value: string | undefined): number | null {
  const v = (value ?? '').trim();
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const editSchema = createProductSchema.omit({ presentation: true });

export function ProductFormSheet({
  open,
  product,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  product: ProductRow | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = product !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar producto' : 'Nuevo producto'}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? `${product.folio} · las presentaciones se editan desde la ficha.`
              : 'La existencia se lleva en la unidad base; cada presentación dice cuántas unidades trae.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <ProductForm
            key={product?.id ?? 'new'}
            product={product}
            onPending={setPending}
            onSaved={(id) => {
              onSaved(id);
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear producto'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function ProductForm({
  product,
  onPending,
  onSaved,
}: {
  product: ProductRow | null;
  onPending: (p: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const isEdit = product !== null;
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const image = useImageField(product?.imageUrl ?? null);
  const presentationImage = useImageField(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(
      isEdit ? editSchema : createProductSchema,
    ) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: product?.name ?? '',
      baseUnit: product?.baseUnit ?? 'pieza',
      minStock: product ? String(product.minStock) : '0',
      unitCost: product && product.unitCost > 0 ? String(product.unitCost) : '',
      notes: product?.notes ?? '',
      presentation: {
        name: '',
        factor: '',
        generalPrice: '0',
        markupPct: '',
        isDefault: true,
      },
    },
  });

  const [baseUnitValue, unitCostValue, presName, presFactor, presPrice] = useWatch({
    control,
    name: [
      'baseUnit',
      'unitCost',
      'presentation.name',
      'presentation.factor',
      'presentation.generalPrice',
    ],
  });
  const unitName = baseUnitValue?.trim() || 'unidad';
  const unit = fieldNumber(unitCostValue);
  const unitValue = unit !== null && unit >= 0 ? unit : null;

  // Alta: costo y ganancia de la presentación inicial, en vivo.
  const factor = fieldNumber(presFactor);
  const listPrice = fieldNumber(presPrice);
  const initialCost =
    unitValue !== null && factor !== null && factor > 0
      ? presentationCost(unitValue, factor)
      : null;
  const initialProfit =
    initialCost !== null && listPrice !== null ? profitOf(listPrice, initialCost) : null;
  const initialLabel = presName?.trim() || 'la presentación';
  const initialPct =
    initialCost !== null && listPrice !== null ? markupOf(listPrice, initialCost) : null;

  // Costo → % → precio: el % llena el precio; con un % puesto, cambiar el costo
  // o las unidades lo recalcula y cambiar el precio recalcula el %.
  const initialCostOf = (unitText: string, factorText: string) => {
    const u = fieldNumber(unitText);
    const n = fieldNumber(factorText);
    return u !== null && u > 0 && n !== null && n > 0 ? presentationCost(u, n) : null;
  };
  const priceFromMarkup = (unitText: string, factorText: string, markupText: string) => {
    const c = initialCostOf(unitText, factorText);
    const m = fieldNumber(markupText);
    if (c === null || m === null || m < 0) return;
    setValue('presentation.generalPrice', markupPrice(c, m).toFixed(2), { shouldValidate: true });
  };
  const unitCostField = register('unitCost', {
    onChange: (e) =>
      priceFromMarkup(
        e.target.value,
        getValues('presentation.factor'),
        getValues('presentation.markupPct'),
      ),
  });
  const factorField = register('presentation.factor', {
    onChange: (e) =>
      priceFromMarkup(getValues('unitCost'), e.target.value, getValues('presentation.markupPct')),
  });
  const markupField = register('presentation.markupPct', {
    onChange: (e) =>
      priceFromMarkup(getValues('unitCost'), getValues('presentation.factor'), e.target.value),
  });
  const priceField = register('presentation.generalPrice', {
    onChange: (e) => {
      if (getValues('presentation.markupPct').trim() === '') return;
      const c = initialCostOf(getValues('unitCost'), getValues('presentation.factor'));
      const p = fieldNumber(e.target.value);
      const m = c !== null && p !== null ? markupOf(p, c) : null;
      if (m !== null && m >= 0) setValue('presentation.markupPct', String(m));
    },
  });

  // Edición: cuánto queda costando cada presentación con el costo nuevo (más sus materiales).
  const changedCost = product !== null && unitValue !== null && unitValue !== product.unitCost;
  const presentationCosts = (product?.presentations ?? [])
    .filter((p) => p.isActive)
    .map((p) => ({
      presentation: p,
      next:
        unitValue !== null
          ? presentationCost(unitValue, p.factor, materialsCost(p.materials))
          : p.purchasePrice,
    }));

  async function submit(values: FormValues) {
    if (image.compressing || presentationImage.compressing) return;
    onPending(true);
    setAlert({ status: 'success' });

    const formData = new FormData();
    formData.set('name', values.name);
    formData.set('baseUnit', values.baseUnit);
    formData.set('minStock', values.minStock);
    formData.set('unitCost', values.unitCost);
    // El resolver devuelve los valores ya parseados: unas notas vacías llegan como undefined.
    formData.set('notes', values.notes ?? '');
    image.appendTo(formData);

    let res: ActionResult<{ id: string }>;
    if (product) {
      formData.set('id', product.id);
      const r = await updateProductAction(formData);
      res = r.ok ? { ok: true, data: { id: product.id } } : r;
    } else {
      formData.set('presentation.name', values.presentation.name);
      formData.set('presentation.factor', values.presentation.factor);
      formData.set('presentation.generalPrice', values.presentation.generalPrice);
      // Parseado por el resolver: un % vacío llega como null.
      formData.set(
        'presentation.markupPct',
        values.presentation.markupPct == null ? '' : String(values.presentation.markupPct),
      );
      presentationImage.appendTo(formData, 'presentation.image');
      res = await createProductAction(formData);
    }
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(
      product ? 'Producto actualizado' : `Producto ${values.name} creado`,
      changedCost
        ? {
            description:
              'El costo de sus presentaciones ya cambió; los precios de venta se mueven en «Ajustar precios».',
          }
        : undefined,
    );
    onSaved(res.data.id);
  }

  const p = errors.presentation;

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
          icon={Package}
          alt="Foto del producto"
          label="Foto del producto"
          hint="Opcional. Es la del producto base: se ve en la lista, arriba de su ficha y en Existencias. Cada presentación lleva la suya."
        />
        <Field label="Nombre" required error={errors.name?.message}>
          <Input
            {...register('name')}
            placeholder="Ej. Huevo blanco"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-recessed')}
            autoFocus
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Unidad base"
            required
            hint="En qué se cuenta la existencia"
            error={errors.baseUnit?.message}
          >
            <Input
              {...register('baseUnit')}
              placeholder="pieza"
              className={cn(CONTROL_CLASS, 'bg-recessed')}
              aria-invalid={Boolean(errors.baseUnit)}
            />
          </Field>
          <Field
            label="Stock mínimo"
            hint="Avisa cuando la existencia baje de aquí"
            error={errors.minStock?.message}
          >
            <Input
              {...register('minStock')}
              type="number"
              inputMode="decimal"
              min={0}
              step="1"
              className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums')}
              aria-invalid={Boolean(errors.minStock)}
            />
          </Field>
        </div>
      </FormCard>

      <FormCard
        icon={HandCoins}
        title="Costo"
        hint={`Lo que te cuesta 1 ${unitName}. El costo de cada presentación sale de aquí.`}
      >
        <Field
          label={`Costo por ${unitName}`}
          hint={
            changedCost
              ? 'Se recalcula el costo de cada presentación; los precios de venta no se mueven solos.'
              : isEdit
                ? 'Las compras lo actualizan solas.'
                : 'Si todavía no lo sabes, déjalo vacío: la primera compra lo calcula.'
          }
          error={errors.unitCost?.message}
        >
          <Input
            {...unitCostField}
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            placeholder="0.00"
            aria-label={`Costo por ${unitName}`}
            className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums sm:max-w-56')}
            aria-invalid={Boolean(errors.unitCost)}
          />
        </Field>
        {presentationCosts.length > 0 && (
          <ul className="divide-y text-sm" aria-label="Costo de cada presentación">
            {presentationCosts.map(({ presentation: p, next }) => (
              <li
                key={p.id}
                className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <span className="text-foreground min-w-0 truncate">
                  {p.name}
                  <span className="text-muted-foreground tabular-nums">
                    {' '}
                    · {formatNumber(p.factor)} {unitLabel(unitName, p.factor)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">
                  {next !== p.purchasePrice ? (
                    <>
                      <span className="text-muted-foreground">
                        {formatCurrency(p.purchasePrice)} →{' '}
                      </span>
                      <span className="text-foreground font-semibold">{formatCurrency(next)}</span>
                    </>
                  ) : (
                    <span className="text-soft-foreground">{formatCurrency(next)}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </FormCard>

      {!isEdit && (
        <FormCard
          icon={Boxes}
          title="Presentación inicial"
          hint="Queda como predeterminada; después puedes agregar más desde la ficha"
        >
          <ImageField
            field={presentationImage}
            icon={Boxes}
            alt="Foto de la presentación"
            label="Foto de la presentación"
            hint="Opcional. Es la de esta presentación (la caja, la reja…), aparte de la del producto."
            size="md"
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre" required error={p?.name?.message}>
              <Input
                {...register('presentation.name')}
                placeholder="Ej. Cono"
                className={cn(CONTROL_CLASS, 'bg-recessed')}
                aria-invalid={Boolean(p?.name)}
              />
            </Field>
            <Field
              label="Unidades por presentación"
              required
              hint="Ej. un cono trae 30 piezas"
              error={p?.factor?.message}
            >
              <Input
                {...factorField}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="30"
                className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums')}
                aria-invalid={Boolean(p?.factor)}
              />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <div className="space-y-2.5">
              <p className="text-foreground text-base font-semibold">Costo</p>
              <p className="text-foreground flex h-11 items-center text-base tabular-nums">
                {initialCost !== null ? formatCurrency(initialCost) : '—'}
              </p>
              <p className="text-muted-foreground text-sm tabular-nums">
                {initialCost === null || unitValue === null || factor === null
                  ? `Unidades × costo por ${unitName}`
                  : `${formatNumber(factor)} × ${formatUnitCost(unitValue)}`}
              </p>
            </div>
            <Field
              label="Ganancia"
              hint="Sobre el costo; vacío = a mano"
              error={p?.markupPct?.message}
            >
              <div className="relative">
                <Input
                  {...markupField}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  placeholder="A mano"
                  aria-label="Ganancia sobre el costo, en porcentaje"
                  className={cn(CONTROL_CLASS, 'bg-recessed pr-8 tabular-nums')}
                  aria-invalid={Boolean(p?.markupPct)}
                />
                <span
                  aria-hidden
                  className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-base"
                >
                  %
                </span>
              </div>
            </Field>
            <Field
              label="Precio de lista"
              hint="Lo paga quien no tiene precio propio"
              error={p?.generalPrice?.message}
            >
              <Input
                {...priceField}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums')}
                aria-invalid={Boolean(p?.generalPrice)}
              />
            </Field>
          </div>
          {initialProfit !== null && initialCost !== null && initialCost > 0 && (
            <p
              className={cn(
                'text-sm tabular-nums',
                initialProfit < 0 ? 'text-destructive' : 'text-soft-foreground',
              )}
              role="status"
            >
              {initialProfit < 0
                ? `Vendida a ${formatCurrency(listPrice ?? 0)}, ${initialLabel} pierde ${formatCurrency(-initialProfit)}.`
                : `Vendida a ${formatCurrency(listPrice ?? 0)}, ${initialLabel} gana ${formatCurrency(initialProfit)}${initialPct !== null ? ` (${formatNumber(Math.round(initialPct * 10) / 10)} %)` : ''}.`}
            </p>
          )}
        </FormCard>
      )}

      <FormCard icon={NotebookPen} title="Observaciones" hint="Notas internas del producto">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Proveedor habitual, calibre, empaque…"
            className={cn(TEXTAREA_CLASS, 'bg-recessed min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
