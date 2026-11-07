'use client';

/**
 * M6 · Alta y edición de un material en drawer (`Sheet sm:max-w-md`): nombre,
 * unidad, costo por unidad y notas; en edición, qué presentaciones lo llevan
 * con cuánto queda costando cada una si cambia el costo (los precios no se
 * mueven solos: se revisan en «Ajustar precios») y, con
 * `productos.desactivar`, si está activo. react-hook-form + Zod; el body se
 * monta keyed por material para resetear sin `useEffect`.
 */

import * as React from 'react';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, NotebookPen, Package, Power } from 'lucide-react';
import { toast } from 'sonner';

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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { saveMaterialAction, setMaterialActiveAction } from '@/lib/materials/actions';
import { materialsCost, type MaterialRow } from '@/lib/materials/model';
import { materialSchema } from '@/lib/materials/schemas';
import { presentationCost, unitLabel, type ProductRow } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'material-form';

type FormValues = {
  name: string;
  unit: string;
  cost: string;
  notes: string;
};

export function MaterialFormSheet({
  open,
  material,
  products,
  canDeactivate,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  material: MaterialRow | null;
  products: ProductRow[];
  /** `productos.desactivar`: el interruptor de activo. */
  canDeactivate: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = material !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar material' : 'Nuevo material'}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? 'Si cambias su costo, cambia el de las presentaciones que lo llevan.'
              : 'Después lo pones en cada presentación desde la ficha del producto.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <MaterialForm
            key={material?.id ?? 'new'}
            material={material}
            products={products}
            canDeactivate={canDeactivate}
            onPending={setPending}
            onSaved={() => {
              onSaved();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear material'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function MaterialForm({
  material,
  products,
  canDeactivate,
  onPending,
  onSaved,
}: {
  material: MaterialRow | null;
  products: ProductRow[];
  canDeactivate: boolean;
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [active, setActive] = React.useState(material?.isActive ?? true);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(materialSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: material?.name ?? '',
      unit: material?.unit ?? 'pieza',
      cost: material ? String(material.cost) : '',
      notes: material?.notes ?? '',
    },
  });

  const [unitValue, costValue] = useWatch({ control, name: ['unit', 'cost'] });
  const unitName = (unitValue ?? '').trim() || 'pieza';
  const typedCost = costValue === '' ? null : Number(costValue);
  const nextCost =
    typedCost !== null && Number.isFinite(typedCost) && typedCost >= 0 ? typedCost : null;

  // Cuánto queda costando cada presentación que lo lleva, como lo calcula la base.
  const impact = (material?.usedBy ?? []).flatMap((u) => {
    const product = products.find((p) => p.presentations.some((x) => x.id === u.presentationId));
    const pres = product?.presentations.find((x) => x.id === u.presentationId);
    if (!product || !pres) return [];
    const next =
      nextCost === null
        ? pres.purchasePrice
        : presentationCost(
            product.unitCost,
            pres.factor,
            materialsCost(
              pres.materials.map((x) =>
                x.materialId === material?.id ? { ...x, cost: nextCost } : x,
              ),
            ),
          );
    return [{ ...u, current: pres.purchasePrice, next }];
  });
  const moving = impact.filter((x) => x.next !== x.current);

  async function submit(values: FormValues) {
    onPending(true);
    setAlert({ status: 'success' });
    // Sin cambios en los datos no se vuelven a mandar: si la lista todavía no se
    // refrescaba, se regresaría un costo viejo.
    if (!material || isDirty) {
      const res = await saveMaterialAction({
        id: material?.id ?? null,
        name: values.name,
        unit: values.unit,
        cost: values.cost,
        notes: values.notes,
      });
      if (!res.ok) {
        onPending(false);
        for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
          if (field in values) setError(field as keyof FormValues, { message });
        }
        setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
        return;
      }
    }
    // Activo es aparte: un material que lleva alguna presentación no se desactiva.
    if (material && canDeactivate && active !== material.isActive) {
      const r = await setMaterialActiveAction(material.id, active);
      if (!r.ok) {
        onPending(false);
        setAlert({ status: 'error', message: r.error });
        return;
      }
    }
    onPending(false);
    toast.success(
      material ? `${values.name} actualizado` : `Material ${values.name} creado`,
      isDirty && moving.length > 0
        ? {
            description: `Cambió el costo de ${moving.length} ${moving.length === 1 ? 'presentación' : 'presentaciones'}; sus precios no se mueven solos.`,
          }
        : undefined,
    );
    onSaved();
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={handleSubmit(submit)}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard
        icon={Package}
        title="Material"
        hint="Lo que lleva una presentación además del producto"
      >
        <Field label="Nombre" required error={errors.name?.message}>
          <Input
            {...register('name')}
            placeholder="Ej. Botella PET de 1 litro"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-recessed')}
            autoFocus
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Unidad"
            required
            hint="En qué se cuenta: pieza, metro…"
            error={errors.unit?.message}
          >
            <Input
              {...register('unit')}
              placeholder="pieza"
              autoComplete="off"
              className={cn(CONTROL_CLASS, 'bg-recessed')}
              aria-invalid={Boolean(errors.unit)}
            />
          </Field>
          <Field
            label={`Costo por ${unitName}`}
            required
            hint={`Lo que te cuesta 1 ${unitName}`}
            error={errors.cost?.message}
          >
            <Input
              {...register('cost')}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="0.00"
              className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums')}
              aria-invalid={Boolean(errors.cost)}
            />
          </Field>
        </div>
      </FormCard>

      {material && (
        <FormCard
          icon={Boxes}
          title="Lo llevan"
          hint={
            impact.length === 0
              ? 'Ninguna presentación todavía: ponlo desde la ficha del producto.'
              : 'Su costo es lo que trae del producto más sus materiales'
          }
        >
          {impact.length > 0 && (
            <ul className="divide-y text-sm" aria-label="Presentaciones que lo llevan">
              {impact.map((x) => (
                <li
                  key={x.presentationId}
                  className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <span className="min-w-0">
                    <span className="text-foreground block truncate">
                      {x.productName} · {x.presentationName}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      lleva {formatNumber(x.qty)} {unitLabel(material.unit, x.qty)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {x.next !== x.current ? (
                      <>
                        <span className="text-muted-foreground">
                          {formatCurrency(x.current)} →{' '}
                        </span>
                        <span className="text-foreground font-semibold">
                          {formatCurrency(x.next)}
                        </span>
                      </>
                    ) : (
                      <span className="text-soft-foreground">{formatCurrency(x.current)}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {moving.length > 0 && (
            <p className="text-muted-foreground text-xs" role="status">
              Su costo cambia al guardar; sus precios no se mueven solos: revísalos en «Ajustar
              precios» desde la ficha de cada producto.
            </p>
          )}
        </FormCard>
      )}

      <FormCard icon={NotebookPen} title="Notas" hint="Opcional">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Ej. Se compra en paquetes de 100"
            className={cn(TEXTAREA_CLASS, 'bg-recessed min-h-20')}
          />
        </Field>
      </FormCard>

      {material && canDeactivate && (
        <FormCard icon={Power} title="Estado">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <Switch checked={active} onCheckedChange={setActive} aria-label="Activo" />
            <span className="text-soft-foreground">
              {active ? 'Activo: se puede poner en las presentaciones' : 'Inactivo'}
            </span>
          </label>
          {material.usedBy.length > 0 && material.isActive && (
            <p className="text-muted-foreground text-xs">
              Para desactivarlo, primero quítaselo a las presentaciones que lo llevan.
            </p>
          )}
        </FormCard>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
