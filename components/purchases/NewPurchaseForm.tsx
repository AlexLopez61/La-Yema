'use client';

/**
 * M7 · Nueva compra en página enfocada: topbar sticky (← Volver · título ·
 * [Cancelar] [Registrar compra]) y `SettingsCard`s apiladas (Proveedor y
 * destino · Productos · Resumen). Desviación del molde: sin tiles de pasos,
 * porque una compra se captura de una sola pasada (proveedor, líneas, total)
 * y partirla en pasos solo agrega clics.
 *
 * El precio de cada línea se precarga con el último pagado a ese proveedor
 * (`supplier_last_prices`) y, si no hay, con el precio de compra vigente de
 * la presentación. react-hook-form + Zod (`purchaseSchema`). Si la compra
 * cambió un costo y el usuario ajusta precios (`precios.editar`), el aviso de
 * éxito ofrece «Ajustar precios» con el producto ya elegido.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { useInventoryEnabled, usePermissions } from '@/components/providers/PermissionsProvider';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  lineSubtotal,
  MONEY_METHOD_LABEL,
  MONEY_METHODS,
  roundMoney,
  type MoneyMethod,
} from '@/lib/finance/money';
import { formatCurrency, formatDate, formatNumber, formatUnitCost } from '@/lib/i18n/formatters';
import { WAREHOUSE_KIND_LABEL, type WarehouseRow } from '@/lib/inventory/model';
import { unitLabel, type ProductRow } from '@/lib/products/model';
import { receivePurchaseAction } from '@/lib/purchases/actions';
import type { SupplierLastPrice } from '@/lib/purchases/model';
import { purchaseSchema } from '@/lib/purchases/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'purchase-form';
const BACK: Route = '/compras';

const LINE_GRID = 'sm:grid-cols-[minmax(0,1fr)_104px_132px_116px_32px]';

export type PurchaseSupplierOption = {
  id: string;
  folio: string;
  name: string;
  productIds: string[];
};

type LineValues = {
  presentationId: string;
  qty: string;
  unitPrice: string;
  /** Último precio sugerido: si el usuario no lo tocó, se vuelve a sugerir al cambiar de proveedor. */
  suggested: string;
};

type FormValues = {
  supplierId: string;
  warehouseId: string;
  date: string;
  paymentMethod: MoneyMethod | '';
  notes: string;
  lines: LineValues[];
};

const EMPTY_LINE: LineValues = { presentationId: '', qty: '', unitPrice: '', suggested: '' };

type PresentationOption = {
  id: string;
  label: string;
  productId: string;
  productName: string;
  baseUnit: string;
  factor: number;
  purchasePrice: number;
};

export function NewPurchaseForm({
  suppliers,
  warehouses,
  products,
  lastPrices,
  today,
  initialSupplierId,
}: {
  /** Proveedores activos. */
  suppliers: PurchaseSupplierOption[];
  /** Almacenes activos. */
  warehouses: WarehouseRow[];
  /** Productos activos con sus presentaciones. */
  products: ProductRow[];
  lastPrices: SupplierLastPrice[];
  /** Hoy en la zona del negocio (YYYY-MM-DD). */
  today: string;
  initialSupplierId: string | null;
}) {
  const router = useRouter();
  const canAdjustPrices = usePermissions().has('precios.editar');
  // Con el control de inventario apagado (0039) la compra no suma existencia:
  // no se elige almacén (va el de siempre) ni se habla de lo que entra.
  const inventoryEnabled = useInventoryEnabled();
  const [pending, setPending] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const presentations = React.useMemo<PresentationOption[]>(
    () =>
      products.flatMap((p) =>
        p.presentations
          .filter((x) => x.isActive)
          .map((x) => ({
            id: x.id,
            label: `${p.name} · ${x.name}`,
            productId: p.id,
            productName: p.name,
            baseUnit: p.baseUnit,
            factor: x.factor,
            purchasePrice: x.purchasePrice,
          })),
      ),
    [products],
  );

  const bodega = warehouses.find((w) => w.kind === 'bodega') ?? warehouses[0];

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(purchaseSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      supplierId:
        initialSupplierId && suppliers.some((s) => s.id === initialSupplierId)
          ? initialSupplierId
          : suppliers.length === 1
            ? suppliers[0]!.id
            : '',
      warehouseId: bodega?.id ?? '',
      date: today,
      paymentMethod: '',
      notes: '',
      lines: [EMPTY_LINE],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const supplierId = useWatch({ control, name: 'supplierId' });
  const warehouseId = useWatch({ control, name: 'warehouseId' });
  const lines = useWatch({ control, name: 'lines' });

  const supplier = suppliers.find((s) => s.id === supplierId);
  const warehouse = warehouses.find((w) => w.id === warehouseId);

  function lastPriceFor(sId: string, presentationId: string): SupplierLastPrice | undefined {
    return lastPrices.find((p) => p.supplierId === sId && p.presentationId === presentationId);
  }

  function suggestedPrice(sId: string, presentationId: string): string {
    const last = lastPriceFor(sId, presentationId);
    if (last) return String(last.price);
    const current = presentations.find((x) => x.id === presentationId)?.purchasePrice ?? 0;
    return current > 0 ? String(current) : '';
  }

  function onPresentationChange(index: number, presentationId: string) {
    const price = suggestedPrice(getValues('supplierId'), presentationId);
    setValue(`lines.${index}.presentationId`, presentationId, { shouldValidate: true });
    setValue(`lines.${index}.unitPrice`, price);
    setValue(`lines.${index}.suggested`, price);
  }

  function onSupplierChange(nextSupplierId: string) {
    setValue('supplierId', nextSupplierId, { shouldValidate: true });
    getValues('lines').forEach((line, index) => {
      if (!line.presentationId) return;
      // Solo se vuelve a sugerir el precio que el usuario no ha tocado.
      if (line.unitPrice !== '' && line.unitPrice !== line.suggested) return;
      const price = suggestedPrice(nextSupplierId, line.presentationId);
      setValue(`lines.${index}.unitPrice`, price);
      setValue(`lines.${index}.suggested`, price);
    });
  }

  const computed = (lines ?? []).map((line) => {
    const option = presentations.find((x) => x.id === line.presentationId);
    const qty = Number(line.qty);
    const price = Number(line.unitPrice);
    const validQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
    return {
      option,
      qtyBase: option ? Math.round(validQty * option.factor * 1000) / 1000 : 0,
      subtotal: line.unitPrice === '' ? 0 : lineSubtotal(validQty, price),
    };
  });
  const total = roundMoney(computed.reduce((sum, c) => sum + c.subtotal, 0));
  const entries = new Map<string, { name: string; baseUnit: string; qty: number }>();
  for (const c of computed) {
    if (!c.option || c.qtyBase === 0) continue;
    const entry = entries.get(c.option.productId) ?? {
      name: c.option.productName,
      baseUnit: c.option.baseUnit,
      qty: 0,
    };
    entry.qty += c.qtyBase;
    entries.set(c.option.productId, entry);
  }

  /** Envío inválido: lleva al primer campo con error (en el celular queda fuera de pantalla). */
  function onInvalid() {
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  async function submit(values: FormValues) {
    setPending(true);
    setAlert({ status: 'success' });
    const res = await receivePurchaseAction({
      supplierId: values.supplierId,
      warehouseId: values.warehouseId,
      date: values.date,
      paymentMethod: values.paymentMethod as MoneyMethod,
      notes: values.notes,
      lines: values.lines.map((l) => ({
        presentationId: l.presentationId,
        qty: l.qty,
        unitPrice: l.unitPrice,
      })),
    });

    if (!res.ok) {
      setPending(false);
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        setError(field as Parameters<typeof setError>[0], { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(`Compra ${res.data.folio} registrada por ${formatCurrency(res.data.total)}`);
    const change = res.data.costChanges[0];
    if (change && canAdjustPrices) {
      const more = res.data.costChanges.length - 1;
      toast(
        `El costo por ${unitLabel(change.baseUnit, 1)} de ${change.productName} ${change.to > change.from ? 'subió' : 'bajó'} de ${formatUnitCost(change.from)} a ${formatUnitCost(change.to)}`,
        {
          description:
            more > 0
              ? `Y cambió el de ${more} ${more === 1 ? 'producto más' : 'productos más'}. Tus precios todavía no se mueven.`
              : 'Tus precios todavía no se mueven.',
          duration: 15000,
          action: {
            label: 'Ajustar precios',
            onClick: () => router.push(`/precios/ajustar?producto=${change.productId}` as Route),
          },
        },
      );
    }
    router.push(`/compras?ver=${res.data.id}` as Route);
  }

  if (suppliers.length === 0 || presentations.length === 0 || warehouses.length === 0) {
    const missing =
      suppliers.length === 0
        ? { what: 'proveedores activos', href: '/proveedores' as Route, cta: 'Ir a proveedores' }
        : presentations.length === 0
          ? {
              what: 'productos activos',
              href: '/inventario?tab=productos' as Route,
              cta: 'Ir a productos',
            }
          : {
              what: 'almacenes activos',
              href: '/configuracion/catalogos' as Route,
              cta: 'Ir a catálogos',
            };
    return (
      <>
        <Topbar pending={false} canSubmit={false} />
        <main className="mx-auto w-full max-w-[960px] px-6 pt-10 pb-24">
          <EmptyState
            icon={<ShoppingCart size={24} strokeWidth={1.5} />}
            title={`No hay ${missing.what}`}
            description="Para registrar una compra necesitas al menos un proveedor, un producto con presentación y un almacén."
            action={
              <Button variant="outline" size="sm" asChild>
                <Link href={missing.href}>{missing.cta}</Link>
              </Button>
            }
          />
        </main>
      </>
    );
  }

  const chosen = new Set((lines ?? []).map((l) => l.presentationId).filter(Boolean));
  const linesError = errors.lines?.root?.message ?? errors.lines?.message;

  return (
    <>
      <Topbar pending={pending} canSubmit />

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-8 pb-24 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10">
        <form
          id={FORM_ID}
          onSubmit={handleSubmit(submit, onInvalid)}
          className="space-y-6"
          noValidate
        >
          <SettingsCard
            title="Proveedor y destino"
            description="A quién se le compra, qué almacén recibe el producto y cómo se pagó."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Proveedor" required error={errors.supplierId?.message}>
                <Controller
                  control={control}
                  name="supplierId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={onSupplierChange}>
                      <SelectTrigger
                        className="w-full"
                        aria-label="Proveedor"
                        aria-invalid={Boolean(errors.supplierId)}
                      >
                        <SelectValue placeholder="Elige un proveedor" />
                      </SelectTrigger>
                      <SelectContent>
                        {suppliers.map((s) => (
                          <SelectItem key={s.id} value={s.id} textValue={s.name}>
                            {s.name}
                            <span className="text-muted-foreground tabular-nums text-xs">
                              {s.folio}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              {inventoryEnabled && (
                <Field label="Almacén que recibe" required error={errors.warehouseId?.message}>
                  <Controller
                    control={control}
                    name="warehouseId"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger
                          className="w-full"
                          aria-label="Almacén que recibe"
                          aria-invalid={Boolean(errors.warehouseId)}
                        >
                          <SelectValue placeholder="Elige un almacén" />
                        </SelectTrigger>
                        <SelectContent>
                          {warehouses.map((w) => (
                            <SelectItem key={w.id} value={w.id} textValue={w.name}>
                              {w.name}
                              <span className="text-muted-foreground text-xs">
                                {WAREHOUSE_KIND_LABEL[w.kind].toLowerCase()}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              )}
              <Field
                label="Fecha de la compra"
                htmlFor="purchase-date"
                required
                error={errors.date?.message}
              >
                <Controller
                  control={control}
                  name="date"
                  render={({ field }) => (
                    <DatePicker
                      id="purchase-date"
                      ref={field.ref}
                      value={field.value ?? ''}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      max={today}
                      aria-invalid={Boolean(errors.date)}
                    />
                  )}
                />
              </Field>
              <Field label="Forma de pago" required error={errors.paymentMethod?.message}>
                <Controller
                  control={control}
                  name="paymentMethod"
                  render={({ field }) => (
                    <div
                      className="flex flex-wrap gap-2"
                      role="radiogroup"
                      aria-label="Forma de pago"
                      aria-invalid={Boolean(errors.paymentMethod)}
                    >
                      {MONEY_METHODS.map((m) => {
                        const active = field.value === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => field.onChange(m)}
                            className={cn(
                              'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 rounded-md border px-3 text-sm transition-colors outline-none',
                              active ? CHIP_ACTIVE : CHIP_IDLE,
                            )}
                          >
                            {MONEY_METHOD_LABEL[m]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                />
              </Field>
            </div>
          </SettingsCard>

          <SettingsCard
            title="Productos"
            description={
              supplier
                ? `El precio se precarga con el último que le pagaste a ${supplier.name}.`
                : 'Elige la presentación, la cantidad y el precio unitario de cada línea.'
            }
            footer={
              linesError ? (
                <span className="text-destructive" role="alert">
                  {linesError}
                </span>
              ) : (
                `${fields.length} ${fields.length === 1 ? 'línea' : 'líneas'}`
              )
            }
            footerAction={
              chosen.size < presentations.length ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append(EMPTY_LINE)}
                >
                  <Plus className="size-3.5" strokeWidth={1.5} />
                  Agregar línea
                </Button>
              ) : undefined
            }
          >
            <div>
              <div
                className={cn(
                  'text-muted-foreground hidden gap-x-3 border-b pb-2 text-xs sm:grid',
                  LINE_GRID,
                )}
              >
                <span>Presentación</span>
                <span>Cantidad</span>
                <span>Precio unitario</span>
                <span className="text-right">Subtotal</span>
                <span className="sr-only">Quitar</span>
              </div>

              <ul className="divide-y">
                {fields.map((fieldItem, index) => {
                  const line = lines?.[index];
                  const lineErrors = errors.lines?.[index];
                  const c = computed[index];
                  const last =
                    line?.presentationId && supplierId
                      ? lastPriceFor(supplierId, line.presentationId)
                      : undefined;
                  const mine = presentations.filter(
                    (x) =>
                      supplier?.productIds.includes(x.productId) &&
                      (x.id === line?.presentationId || !chosen.has(x.id)),
                  );
                  const others = presentations.filter(
                    (x) =>
                      !supplier?.productIds.includes(x.productId) &&
                      (x.id === line?.presentationId || !chosen.has(x.id)),
                  );
                  return (
                    <li
                      key={fieldItem.id}
                      className={cn(
                        'grid grid-cols-2 gap-x-3 gap-y-2 py-3 sm:items-start',
                        LINE_GRID,
                      )}
                    >
                      <div className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
                        <Select
                          value={line?.presentationId ?? ''}
                          onValueChange={(v) => onPresentationChange(index, v)}
                        >
                          <SelectTrigger
                            className="w-full"
                            aria-label={`Presentación de la línea ${index + 1}`}
                            aria-invalid={Boolean(lineErrors?.presentationId)}
                          >
                            <SelectValue placeholder="Elige una presentación" />
                          </SelectTrigger>
                          <SelectContent>
                            {mine.length > 0 && (
                              <SelectGroup>
                                <SelectLabel>Surte este proveedor</SelectLabel>
                                {mine.map((x) => (
                                  <PresentationItem key={x.id} option={x} />
                                ))}
                              </SelectGroup>
                            )}
                            {others.length > 0 && (
                              <SelectGroup>
                                {mine.length > 0 && <SelectLabel>Otros productos</SelectLabel>}
                                {others.map((x) => (
                                  <PresentationItem key={x.id} option={x} />
                                ))}
                              </SelectGroup>
                            )}
                          </SelectContent>
                        </Select>
                        <LineHint
                          error={lineErrors?.presentationId?.message}
                          hint={
                            c?.option && c.qtyBase > 0
                              ? `Entran ${formatNumber(c.qtyBase)} ${unitLabel(c.option.baseUnit, c.qtyBase)}`
                              : undefined
                          }
                        />
                      </div>

                      <div className="space-y-1">
                        <Input
                          {...register(`lines.${index}.qty`)}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          placeholder="0"
                          aria-label={`Cantidad de la línea ${index + 1}`}
                          aria-invalid={Boolean(lineErrors?.qty)}
                          className="tabular-nums"
                        />
                        <LineHint error={lineErrors?.qty?.message} />
                      </div>

                      <div className="space-y-1">
                        <Input
                          {...register(`lines.${index}.unitPrice`)}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          placeholder="0.00"
                          aria-label={`Precio unitario de la línea ${index + 1}`}
                          aria-invalid={Boolean(lineErrors?.unitPrice)}
                          className="tabular-nums"
                        />
                        <LineHint
                          error={lineErrors?.unitPrice?.message}
                          hint={
                            last
                              ? `Último: ${formatCurrency(last.price)} · ${formatDate(last.date)}`
                              : c?.option && c.option.purchasePrice > 0
                                ? `Vigente: ${formatCurrency(c.option.purchasePrice)}`
                                : undefined
                          }
                        />
                      </div>

                      <div className="flex h-9 items-center justify-between gap-2 sm:justify-end">
                        <span className="text-muted-foreground text-xs sm:hidden">Subtotal</span>
                        <span className="text-foreground text-sm font-semibold tabular-nums">
                          {formatCurrency(c?.subtotal ?? 0)}
                        </span>
                      </div>

                      <div className="flex h-9 items-center justify-end">
                        {fields.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Quitar la línea ${index + 1}`}
                            onClick={() => remove(index)}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <Trash2 className="size-4" strokeWidth={1.5} />
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </SettingsCard>

          <SettingsCard
            title="Resumen"
            description={
              inventoryEnabled
                ? 'Revisa lo que entra al inventario y el total antes de registrar.'
                : 'Revisa lo que compras y el total antes de registrar.'
            }
            footer="Al registrar se crea el egreso «Compra de huevo» por el total y se actualiza el precio de compra de cada presentación."
          >
            <div className="grid gap-4 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <Field label="Notas" hint="Opcional: número de remisión, quién recibió…">
                  <Textarea
                    {...register('notes')}
                    placeholder="Ej. Remisión 4521, recibió Juan"
                    className="min-h-24"
                    aria-invalid={Boolean(errors.notes)}
                  />
                </Field>
              </div>
              <dl className="divide-y rounded-lg border text-sm sm:col-span-5">
                {[...entries.values()].map((e) => (
                  <div
                    key={e.name}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <dt className="text-muted-foreground min-w-0 truncate">
                      {e.name}
                      {inventoryEnabled && warehouse && ` → ${warehouse.name}`}
                    </dt>
                    <dd className="text-foreground shrink-0 font-semibold tabular-nums">
                      {formatNumber(e.qty)} {unitLabel(e.baseUnit, e.qty)}
                    </dd>
                  </div>
                ))}
                <div className="flex items-end justify-between gap-3 px-3.5 py-3">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                    {formatCurrency(total)}
                  </dd>
                </div>
              </dl>
            </div>
          </SettingsCard>

          <ActionErrorAlert state={alert} />
        </form>
      </main>
    </>
  );
}

function Topbar({ pending, canSubmit }: { pending: boolean; canSubmit: boolean }) {
  return (
    <header className="bg-background sticky top-0 z-20 grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-3 sm:px-4">
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href={BACK}>
            <ArrowLeft className="size-3.5" strokeWidth={1.5} />
            Volver
          </Link>
        </Button>
      </div>
      <h1 className="text-foreground text-sm font-semibold">Nueva compra</h1>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
          <Link href={BACK}>Cancelar</Link>
        </Button>
        {canSubmit && (
          <Button type="submit" form={FORM_ID} size="sm" disabled={pending}>
            {pending ? 'Registrando…' : 'Registrar compra'}
          </Button>
        )}
      </div>
    </header>
  );
}

function PresentationItem({ option }: { option: PresentationOption }) {
  return (
    <SelectItem value={option.id} textValue={option.label}>
      {option.label}
      <span className="text-muted-foreground text-xs tabular-nums">
        {formatNumber(option.factor)} {unitLabel(option.baseUnit, option.factor)}
      </span>
    </SelectItem>
  );
}

function LineHint({ error, hint }: { error?: string; hint?: string }) {
  if (error) {
    return (
      <p className="text-destructive text-xs" role="alert">
        {error}
      </p>
    );
  }
  if (hint) return <p className="text-muted-foreground text-xs">{hint}</p>;
  return null;
}
