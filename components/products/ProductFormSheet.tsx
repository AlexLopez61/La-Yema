'use client';

/**
 * M6 · Alta y edición de producto en drawer (`Sheet sm:max-w-xl`). Abre con la
 * foto del producto (`ImageField`, opcional, se puede cambiar o quitar). En
 * alta incluye la presentación inicial con su propia foto (queda como
 * predeterminada); las demás se agregan desde la ficha. En edición, los datos
 * base y la foto.
 */

import * as React from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, NotebookPen, Package } from 'lucide-react';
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
import { createProductAction, updateProductAction } from '@/lib/products/actions';
import type { ProductRow } from '@/lib/products/model';
import { createProductSchema } from '@/lib/products/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'product-form';

type FormValues = {
  name: string;
  baseUnit: string;
  minStock: string;
  notes: string;
  presentation: {
    name: string;
    factor: string;
    purchasePrice: string;
    generalPrice: string;
    isDefault: boolean;
  };
};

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
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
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

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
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
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(
      isEdit ? editSchema : createProductSchema,
    ) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: product?.name ?? '',
      baseUnit: product?.baseUnit ?? 'pieza',
      minStock: product ? String(product.minStock) : '0',
      notes: product?.notes ?? '',
      presentation: {
        name: '',
        factor: '',
        purchasePrice: '0',
        generalPrice: '0',
        isDefault: true,
      },
    },
  });

  async function submit(values: FormValues) {
    if (image.compressing || presentationImage.compressing) return;
    onPending(true);
    setAlert({ status: 'success' });

    const formData = new FormData();
    formData.set('name', values.name);
    formData.set('baseUnit', values.baseUnit);
    formData.set('minStock', values.minStock);
    formData.set('notes', values.notes);
    image.appendTo(formData);

    let res: ActionResult<{ id: string }>;
    if (product) {
      formData.set('id', product.id);
      const r = await updateProductAction(formData);
      res = r.ok ? { ok: true, data: { id: product.id } } : r;
    } else {
      formData.set('presentation.name', values.presentation.name);
      formData.set('presentation.factor', values.presentation.factor);
      formData.set('presentation.purchasePrice', values.presentation.purchasePrice);
      formData.set('presentation.generalPrice', values.presentation.generalPrice);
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
    toast.success(product ? 'Producto actualizado' : `Producto ${values.name} creado`);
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
          hint="Opcional. Se ve en la lista, en la ficha y al capturar una nota."
        />
        <Field label="Nombre" required error={errors.name?.message}>
          <Input
            {...register('name')}
            placeholder="Ej. Huevo blanco"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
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
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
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
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.minStock)}
            />
          </Field>
        </div>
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
            hint="Opcional. Sin foto propia se muestra la del producto."
            size="md"
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre" required error={p?.name?.message}>
              <Input
                {...register('presentation.name')}
                placeholder="Ej. Cono"
                className={cn(CONTROL_CLASS, 'bg-bg-base')}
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
                {...register('presentation.factor')}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="30"
                className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
                aria-invalid={Boolean(p?.factor)}
              />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Costo" hint="Lo actualizan las compras" error={p?.purchasePrice?.message}>
              <Input
                {...register('presentation.purchasePrice')}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
                aria-invalid={Boolean(p?.purchasePrice)}
              />
            </Field>
            <Field
              label="Precio de lista"
              hint="Lo paga quien no tiene precio propio"
              error={p?.generalPrice?.message}
            >
              <Input
                {...register('presentation.generalPrice')}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
                aria-invalid={Boolean(p?.generalPrice)}
              />
            </Field>
          </div>
        </FormCard>
      )}

      <FormCard icon={NotebookPen} title="Observaciones" hint="Notas internas del producto">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Proveedor habitual, calibre, empaque…"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
