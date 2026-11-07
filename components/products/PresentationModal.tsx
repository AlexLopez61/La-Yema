'use client';

/**
 * M8 · Alta y edición de una presentación: `NajaModal` md con tres `StepCard`
 * (Presentación · Envase y materiales · Precio) e inputs recesados. Lleva su
 * propia foto, aparte de la del producto (opcional: sin ella se ve sin foto),
 * y marcarla como predeterminada desmarca la anterior (RPC
 * `save_presentation`). El costo no se captura: es el costo por unidad del
 * producto × lo que trae (0025) más sus materiales (0031: botella, tapa,
 * etiqueta… del catálogo de Inventario › Materiales, con su cantidad). El
 * precio va en orden Costo → Ganancia % → Precio de lista (0026): escribir el
 * % llena el precio y cambiar el precio con un % puesto lo recalcula; el %
 * vacío = precio a mano. Los materiales solo viajan si cambiaron.
 */

import * as React from 'react';
import Link from 'next/link';
import { useForm, useWatch, Controller, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, Plus, X } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ImageField, useImageField } from '@/components/shared/ImageField';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatCurrency, formatNumber, formatUnitCost } from '@/lib/i18n/formatters';
import { materialsCost, type MaterialRow } from '@/lib/materials/model';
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
  materials = [],
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado; `presentation` null = alta. */
  target: { product: ProductRow; presentation: PresentationRow | null } | null;
  /** Catálogo de materiales (0031); los activos se pueden poner. */
  materials?: MaterialRow[];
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
          materials={materials}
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
 * Cómo sale el costo: «30 × $1.00 por pieza + $3.50 de materiales · gana
 * $45.00». Sin costo por unidad ni materiales todavía, dónde se captura.
 */
function costNote(
  product: ProductRow,
  factor: number,
  cost: number | null,
  profit: number | null,
  price: number,
  materials: number,
): string {
  const unit = unitLabel(product.baseUnit, 1);
  const withMaterials = materials > 0;
  if (!(product.unitCost > 0) && !withMaterials) {
    return `${product.name} todavía no tiene costo por ${unit}: captúralo al editar el producto o registra una compra.`;
  }
  const materialsText = withMaterials ? ` + ${formatCurrency(materials)} de materiales` : '';
  if (cost === null) {
    return `El costo es ${formatUnitCost(product.unitCost)} por ${unit} × lo que trae${materialsText}.`;
  }
  const result =
    profit === null
      ? ''
      : profit < 0
        ? ` · pierde ${formatCurrency(-profit)}`
        : ` · gana ${formatCurrency(profit)}`;
  const pct = cost !== null ? markupOf(price, cost) : null;
  const pctText =
    profit !== null && pct !== null ? ` (${formatNumber(Math.round(pct * 10) / 10)} %)` : '';
  return `Costo: ${formatNumber(factor)} × ${formatUnitCost(product.unitCost)} por ${unit}${materialsText}${result}${pctText}. Cambia con el costo por ${unit} del producto${withMaterials ? ' y el de sus materiales' : ''}.`;
}

/** Un renglón de materiales del formulario: lo elegido y la cantidad como texto. */
type MaterialLine = { key: string; materialId: string; qty: string };

/** Llave de los renglones que se agregan (los que ya traía usan su material). */
let newLineSeq = 0;

function PresentationForm({
  product,
  presentation,
  materials,
  onPending,
  onSaved,
}: {
  product: ProductRow;
  presentation: PresentationRow | null;
  materials: MaterialRow[];
  onPending: (p: boolean) => void;
  onSaved: () => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const image = useImageField(presentation?.imageUrl ?? null);

  // --- Envase y materiales (0031) ---------------------------------------------
  const catalog = React.useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const initialMaterials = presentation?.materials ?? [];
  const [lines, setLines] = React.useState<MaterialLine[]>(() =>
    initialMaterials.map((m) => ({
      key: `m-${m.materialId}`,
      materialId: m.materialId,
      qty: String(m.qty),
    })),
  );
  const [materialsError, setMaterialsError] = React.useState<string | null>(null);
  const linesCost = (list: MaterialLine[]) =>
    materialsCost(
      list.flatMap((l) => {
        const m = catalog.get(l.materialId);
        const q = fieldNumber(l.qty);
        return m && q !== null && q > 0 ? [{ cost: m.cost, qty: q }] : [];
      }),
    );
  const matCost = linesCost(lines);
  // Activos que todavía no lleva; el ya elegido en el renglón también se ofrece.
  const available = (current: string) =>
    materials.filter(
      (m) =>
        (m.isActive || m.id === current) &&
        (m.id === current || !lines.some((l) => l.materialId === m.id)),
    );
  const canAddLine = materials.some((m) => m.isActive && !lines.some((l) => l.materialId === m.id));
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
  const cost =
    factorValue !== '' && factor > 0 ? presentationCost(product.unitCost, factor, matCost) : null;
  const profit =
    cost !== null && priceValue !== '' && Number.isFinite(price) ? profitOf(price, cost) : null;

  // Costo → % → precio: el % llena el precio; con un % puesto, el precio lo recalcula.
  const costOf = (factorText: string, materialsTotal = matCost) => {
    const n = fieldNumber(factorText);
    return n !== null && n > 0 ? presentationCost(product.unitCost, n, materialsTotal) : null;
  };
  const priceFromMarkup = (factorText: string, markupText: string, materialsTotal = matCost) => {
    const c = costOf(factorText, materialsTotal);
    const m = fieldNumber(markupText);
    if (c === null || !(c > 0) || m === null || m < 0) return;
    setValue('generalPrice', markupPrice(c, m).toFixed(2), { shouldValidate: true });
  };
  /** Cambiar los materiales mueve el costo: con un % puesto, también el precio. */
  function updateLines(next: MaterialLine[]) {
    setLines(next);
    setMaterialsError(null);
    priceFromMarkup(getValues('factor'), getValues('markupPct'), linesCost(next));
  }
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
  const canMarkup = product.unitCost > 0 || matCost > 0;

  async function submit(values: FormValues) {
    if (image.compressing) return;
    // Cada renglón con su material y una cantidad mayor que cero.
    if (lines.some((l) => !l.materialId || !((fieldNumber(l.qty) ?? 0) > 0))) {
      setMaterialsError('Elige el material y su cantidad en cada renglón, o quita el renglón.');
      return;
    }
    const nextMaterials = lines.map((l) => ({ materialId: l.materialId, qty: Number(l.qty) }));
    const signature = (list: { materialId: string; qty: number }[]) =>
      JSON.stringify(list.map((m) => `${m.materialId}:${m.qty}`).sort());
    const materialsChanged = signature(nextMaterials) !== signature(initialMaterials);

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
    // Sin cambios no viajan: la base los deja como están.
    if (materialsChanged) formData.set('materials', JSON.stringify(nextMaterials));
    image.appendTo(formData);

    const res = await savePresentationAction(formData);
    onPending(false);
    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field === 'materials') setMaterialsError(message);
        else if (field in values) setError(field as keyof FormValues, { message });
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
          alt="Foto de la presentación"
          label="Foto"
          hint="Opcional. Es solo de esta presentación; la del producto se cambia al editar el producto."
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
        title="Envase y materiales"
        hint="Lo que le pones además del producto; su costo se suma al de la presentación"
      >
        {materials.length === 0 && lines.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Todavía no hay materiales. Da de alta botellas, tapas o cartones en{' '}
            <Link
              href="/inventario?tab=materiales"
              className="text-link focus-visible:shadow-focus rounded-sm underline outline-none"
            >
              Inventario › Materiales
            </Link>{' '}
            y aquí eliges cuáles lleva.
          </p>
        ) : (
          <>
            {lines.length > 0 && (
              <ul className="space-y-3 sm:space-y-2" aria-label="Materiales de la presentación">
                {lines.map((line, i) => {
                  const material = catalog.get(line.materialId);
                  const q = fieldNumber(line.qty);
                  const lineCost = material && q !== null && q > 0 ? material.cost * q : null;
                  return (
                    // En celular, el material a todo lo ancho y debajo cantidad, importe y quitar.
                    <li
                      key={line.key}
                      className="grid grid-cols-[76px_minmax(0,1fr)_28px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_76px_80px_28px]"
                    >
                      <Select
                        value={line.materialId || undefined}
                        onValueChange={(v) =>
                          updateLines(lines.map((l, j) => (j === i ? { ...l, materialId: v } : l)))
                        }
                      >
                        <SelectTrigger
                          className="bg-recessed col-span-3 w-full min-w-0 sm:col-span-1"
                          aria-label={`Material ${i + 1}`}
                        >
                          <SelectValue placeholder="Elige el material" />
                        </SelectTrigger>
                        <SelectContent>
                          {available(line.materialId).map((m) => (
                            <SelectItem key={m.id} value={m.id} textValue={m.name}>
                              {m.name}
                              {/* En la lista ayuda a elegir; en el recuadro ya está su importe. */}
                              <span className="text-muted-foreground text-xs tabular-nums in-data-[slot=select-value]:hidden">
                                {formatUnitCost(m.cost)} / {m.unit}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={line.qty}
                        onChange={(e) =>
                          updateLines(
                            lines.map((l, j) => (j === i ? { ...l, qty: e.target.value } : l)),
                          )
                        }
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        aria-label={`Cantidad de ${material?.name ?? `material ${i + 1}`}`}
                        className="bg-recessed tabular-nums"
                      />
                      <span className="text-soft-foreground text-right text-sm tabular-nums">
                        {lineCost !== null ? formatCurrency(lineCost) : '—'}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Quitar ${material?.name ?? `material ${i + 1}`}`}
                        onClick={() => updateLines(lines.filter((_, j) => j !== i))}
                      >
                        <X />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {canAddLine ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    updateLines([...lines, { key: `n-${newLineSeq++}`, materialId: '', qty: '1' }])
                  }
                >
                  <Plus className="size-3.5" strokeWidth={1.5} />
                  Agregar material
                </Button>
              ) : (
                <span className="text-muted-foreground text-xs">
                  {lines.length === 0
                    ? 'No hay materiales activos.'
                    : 'Ya lleva todos los activos.'}
                </span>
              )}
              <span className="text-sm tabular-nums">
                <span className="text-muted-foreground">Materiales: </span>
                <span className="text-foreground font-semibold">{formatCurrency(matCost)}</span>
              </span>
            </div>
          </>
        )}
        {materialsError && (
          <p className="text-destructive text-xs" role="alert">
            {materialsError}
          </p>
        )}
      </StepCard>

      <StepCard
        step={3}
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
          {costNote(product, factor, cost, profit, price, matCost)}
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
