'use client';

/**
 * M6 · Operaciones de inventario en drawer (`Sheet sm:max-w-xl`): Ajuste,
 * Traslado y Merma comparten producto, almacén, cantidad (en unidad base o en
 * una presentación) y notas; cambian el almacén destino, el sentido y el
 * motivo. react-hook-form + Zod con el esquema de cada operación; el servidor
 * convierte a unidad base y valida la existencia.
 */

import * as React from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Hash, NotebookPen, Warehouse } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  CHIP_ACTIVE,
  CHIP_CLASS,
  CHIP_IDLE,
  CONTROL_CLASS,
  Field,
  FormCard,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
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
import type { ActionResult } from '@/lib/actionResult';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import {
  adjustStockAction,
  registerShrinkageAction,
  transferStockAction,
} from '@/lib/inventory/actions';
import {
  ADJUST_REASONS,
  OTHER_REASON,
  SHRINKAGE_REASONS,
  WAREHOUSE_KIND_LABEL,
  type StockOperation,
  type StockRow,
  type WarehouseRow,
} from '@/lib/inventory/model';
import { adjustStockSchema, shrinkageSchema, transferStockSchema } from '@/lib/inventory/schemas';
import { defaultPresentation, unitLabel, type ProductRow } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'stock-operation-form';
const BASE_UNIT = '__base__';

const COPY: Record<
  StockOperation,
  { title: string; description: string; submit: string; pending: string }
> = {
  ajuste: {
    title: 'Ajuste de existencias',
    description:
      'Corrige la existencia de un almacén: inventario inicial, conteo físico o captura.',
    submit: 'Registrar ajuste',
    pending: 'Registrando…',
  },
  traslado: {
    title: 'Traslado entre almacenes',
    description: 'Mueve producto de la bodega a un vehículo, o de regreso. El total no cambia.',
    submit: 'Registrar traslado',
    pending: 'Trasladando…',
  },
  merma: {
    title: 'Registrar merma',
    description: 'Da de baja producto roto o caducado y genera el egreso por su costo.',
    submit: 'Registrar merma',
    pending: 'Registrando…',
  },
};

const DIRECTION_OPTIONS: SegmentedOption<'in' | 'out'>[] = [
  { value: 'in', label: 'Entrada (+)', tone: 'success' },
  { value: 'out', label: 'Salida (−)', tone: 'danger' },
];

type FormValues = {
  productId: string;
  warehouseId: string;
  toWarehouseId: string;
  direction: 'in' | 'out';
  qty: string;
  presentationId: string;
  reason: string;
  notes: string;
};

export type StockOperationContext = {
  /** Productos activos con sus presentaciones. */
  products: ProductRow[];
  /** Almacenes activos. */
  warehouses: WarehouseRow[];
  stock: StockRow[];
  /** Almacén por defecto del usuario actual. */
  defaultWarehouseId: string | null;
};

export function StockOperationSheet({
  open,
  operation,
  context,
  initialProductId,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  operation: StockOperation;
  context: StockOperationContext;
  /** Producto ya elegido (la ficha de existencias abre por un producto). */
  initialProductId?: string;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const copy = COPY[operation];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">{copy.title}</SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>

        {open && (
          <OperationForm
            key={`${operation}:${initialProductId ?? ''}`}
            operation={operation}
            context={context}
            initialProductId={initialProductId}
            onPending={setPending}
            onDone={() => {
              onDone();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? copy.pending : copy.submit}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function OperationForm({
  operation,
  context,
  initialProductId,
  onPending,
  onDone,
}: {
  operation: StockOperation;
  context: StockOperationContext;
  initialProductId?: string;
  onPending: (pending: boolean) => void;
  onDone: () => void;
}) {
  const { products, warehouses, stock, defaultWarehouseId } = context;
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const schema =
    operation === 'ajuste'
      ? adjustStockSchema
      : operation === 'traslado'
        ? transferStockSchema
        : shrinkageSchema;

  const bodega = warehouses.find((w) => w.kind === 'bodega') ?? warehouses[0];
  const mine = warehouses.find((w) => w.id === defaultWarehouseId);
  // Las camionetas no guardan inventario (solo reparten lo vendido): un traslado
  // siempre llega a una bodega; desde una camioneta solo se vacía lo heredado.
  const initialFrom = operation === 'traslado' ? bodega : (mine ?? bodega);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema) as unknown as Resolver<FormValues>,
    defaultValues: {
      productId:
        (initialProductId && products.some((p) => p.id === initialProductId)
          ? initialProductId
          : '') || (products.length === 1 ? products[0]!.id : ''),
      warehouseId: initialFrom?.id ?? '',
      toWarehouseId: '',
      direction: 'in',
      qty: '',
      presentationId: '',
      reason: '',
      notes: '',
    },
  });

  const [productId, warehouseId, toWarehouseId, direction, qtyText, presentationId, reason] =
    useWatch({
      control,
      name: [
        'productId',
        'warehouseId',
        'toWarehouseId',
        'direction',
        'qty',
        'presentationId',
        'reason',
      ],
    });

  const product = products.find((p) => p.id === productId);
  const presentations = product?.presentations.filter((x) => x.isActive) ?? [];
  const presentation = presentations.find((x) => x.id === presentationId);
  const baseUnit = product?.baseUnit ?? 'pieza';
  const qty = Number(qtyText);
  const qtyBase =
    Number.isFinite(qty) && qty > 0
      ? Math.round(qty * (presentation?.factor ?? 1) * 1000) / 1000
      : 0;

  const stockRow = stock.find((s) => s.productId === productId);
  const available = stockRow?.byWarehouse[warehouseId] ?? 0;
  const warehouse = warehouses.find((w) => w.id === warehouseId);
  const isOutflow = operation !== 'ajuste' || direction === 'out';

  const defaultPres = product ? defaultPresentation(product) : undefined;
  const estimatedCost =
    operation === 'merma' && defaultPres && defaultPres.factor > 0
      ? Math.round(((qtyBase * defaultPres.purchasePrice) / defaultPres.factor) * 100) / 100
      : 0;

  const reasons = operation === 'ajuste' ? ADJUST_REASONS : SHRINKAGE_REASONS;

  async function submit(values: FormValues) {
    onPending(true);
    setAlert({ status: 'success' });
    const common = {
      productId: values.productId,
      warehouseId: values.warehouseId,
      qty: values.qty,
      presentationId: values.presentationId || null,
      notes: values.notes,
    };

    let res: ActionResult<{ qtyBase: number; amount?: number }>;
    if (operation === 'ajuste') {
      res = await adjustStockAction({
        ...common,
        direction: values.direction,
        reason: values.reason,
      });
    } else if (operation === 'traslado') {
      res = await transferStockAction({ ...common, toWarehouseId: values.toWarehouseId });
    } else {
      res = await registerShrinkageAction({ ...common, reason: values.reason });
    }
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }

    const moved = Math.abs(res.data.qtyBase);
    const amountText = `${formatNumber(moved)} ${unitLabel(baseUnit, moved)}`;
    const name = product?.name ?? 'producto';
    if (operation === 'ajuste') {
      const sign = res.data.qtyBase > 0 ? '+' : '−';
      toast.success(`Ajuste registrado: ${sign}${amountText} de ${name} en ${warehouse?.name}`);
    } else if (operation === 'traslado') {
      const to = warehouses.find((w) => w.id === values.toWarehouseId);
      toast.success(`Traslado registrado: ${amountText} de ${warehouse?.name} a ${to?.name}`);
    } else {
      const amount = res.data.amount ?? 0;
      toast.success(
        amount > 0
          ? `Merma registrada: ${amountText} · egreso de ${formatCurrency(amount)}`
          : `Merma registrada: ${amountText} · sin egreso, el producto no tiene precio de compra`,
      );
    }
    onDone();
  }

  const warehouseOptions = (exclude?: string, onlyBodegas = false) =>
    warehouses
      .filter((w) => w.id !== exclude && (!onlyBodegas || w.kind === 'bodega'))
      .map((w) => (
        <SelectItem key={w.id} value={w.id} textValue={w.name}>
          {w.name}
          <span className="text-text-tertiary text-xs">
            {WAREHOUSE_KIND_LABEL[w.kind].toLowerCase()}
          </span>
        </SelectItem>
      ));

  return (
    <form
      id={FORM_ID}
      onSubmit={handleSubmit(submit)}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard>
        <Field label="Producto" required error={errors.productId?.message}>
          <Controller
            control={control}
            name="productId"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(v) => {
                  field.onChange(v);
                  setValue('presentationId', '');
                }}
              >
                <SelectTrigger
                  className={cn(SELECT_CLASS, 'bg-bg-base')}
                  aria-label="Producto"
                  aria-invalid={Boolean(errors.productId)}
                >
                  <SelectValue placeholder="Elige un producto" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id} textValue={p.name}>
                      {p.name}
                      <span className="text-text-tertiary tabular-nums text-xs">{p.folio}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        {operation === 'ajuste' && (
          <Field label="Sentido" required>
            <Controller
              control={control}
              name="direction"
              render={({ field }) => (
                <SegmentedControl
                  variant="tint"
                  aria-label="Sentido del ajuste"
                  options={DIRECTION_OPTIONS}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </Field>
        )}
      </FormCard>

      <FormCard
        icon={Warehouse}
        title={operation === 'traslado' ? '¿De dónde a dónde?' : '¿Dónde?'}
        hint={
          operation === 'traslado'
            ? 'Almacén que entrega y almacén que recibe'
            : 'Almacén donde está el producto'
        }
      >
        <div className={cn('grid gap-5', operation === 'traslado' && 'sm:grid-cols-2')}>
          <Field
            label={operation === 'traslado' ? 'Origen' : 'Almacén'}
            required
            error={errors.warehouseId?.message}
            hint={
              product && warehouse
                ? `Hay ${formatNumber(available)} ${unitLabel(baseUnit, available)}`
                : undefined
            }
          >
            <Controller
              control={control}
              name="warehouseId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger
                    className={cn(SELECT_CLASS, 'bg-bg-base')}
                    aria-label={operation === 'traslado' ? 'Origen' : 'Almacén'}
                    aria-invalid={Boolean(errors.warehouseId)}
                  >
                    <SelectValue placeholder="Elige un almacén" />
                  </SelectTrigger>
                  <SelectContent>{warehouseOptions()}</SelectContent>
                </Select>
              )}
            />
          </Field>
          {operation === 'traslado' && (
            <Field
              label="Destino"
              required
              error={errors.toWarehouseId?.message}
              hint={
                product && toWarehouseId
                  ? `Hay ${formatNumber(stockRow?.byWarehouse[toWarehouseId] ?? 0)} ${unitLabel(baseUnit, stockRow?.byWarehouse[toWarehouseId] ?? 0)}`
                  : undefined
              }
            >
              <Controller
                control={control}
                name="toWarehouseId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      className={cn(SELECT_CLASS, 'bg-bg-base')}
                      aria-label="Destino"
                      aria-invalid={Boolean(errors.toWarehouseId)}
                    >
                      <SelectValue placeholder="Elige el destino" />
                    </SelectTrigger>
                    <SelectContent>{warehouseOptions(warehouseId, true)}</SelectContent>
                  </Select>
                )}
              />
            </Field>
          )}
        </div>
      </FormCard>

      <FormCard icon={Hash} title="Cantidad" hint="En unidad base o en una presentación">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Cantidad" required error={errors.qty?.message}>
            <Input
              {...register('qty')}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="0"
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.qty)}
            />
          </Field>
          <Field label="Unidad" error={errors.presentationId?.message}>
            <Controller
              control={control}
              name="presentationId"
              render={({ field }) => (
                <Select
                  value={field.value || BASE_UNIT}
                  onValueChange={(v) => field.onChange(v === BASE_UNIT ? '' : v)}
                >
                  <SelectTrigger className={cn(SELECT_CLASS, 'bg-bg-base')} aria-label="Unidad">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={BASE_UNIT} textValue={unitLabel(baseUnit, 2)}>
                      {unitLabel(baseUnit, 2)}
                      <span className="text-text-tertiary text-xs">unidad base</span>
                    </SelectItem>
                    {presentations.map((x) => (
                      <SelectItem key={x.id} value={x.id} textValue={x.name}>
                        {x.name}
                        <span className="text-text-tertiary text-xs tabular-nums">
                          {formatNumber(x.factor)} {unitLabel(baseUnit, x.factor)}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </div>
        {qtyBase > 0 && product && (
          <dl className="border-border-subtle divide-border-subtle divide-y rounded-lg border text-sm">
            <SummaryRow
              label={isOutflow ? 'Sale' : 'Entra'}
              value={`${formatNumber(qtyBase)} ${unitLabel(baseUnit, qtyBase)}`}
            />
            {warehouse && (
              <SummaryRow
                label={`Quedará en ${warehouse.name}`}
                value={`${formatNumber(available + (isOutflow ? -qtyBase : qtyBase))} ${unitLabel(baseUnit, 2)}`}
                danger={isOutflow && qtyBase > available}
              />
            )}
            {operation === 'merma' && (
              <SummaryRow
                label="Egreso automático"
                value={estimatedCost > 0 ? formatCurrency(estimatedCost) : 'Sin precio de compra'}
              />
            )}
          </dl>
        )}
      </FormCard>

      <FormCard
        icon={NotebookPen}
        title={operation === 'traslado' ? 'Notas' : 'Motivo'}
        hint={
          operation === 'traslado'
            ? 'Opcional: ruta, quién recibe…'
            : 'Queda en el historial de movimientos'
        }
      >
        {operation !== 'traslado' && (
          <Field label="Motivo" required error={errors.reason?.message}>
            <Controller
              control={control}
              name="reason"
              render={({ field }) => (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Motivo">
                  {reasons.map((r) => {
                    const active = field.value === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => field.onChange(r)}
                        className={cn(CHIP_CLASS, active ? CHIP_ACTIVE : CHIP_IDLE)}
                      >
                        {r}
                      </button>
                    );
                  })}
                </div>
              )}
            />
          </Field>
        )}
        <Field
          label="Notas"
          required={operation !== 'traslado' && reason === OTHER_REASON}
          error={errors.notes?.message}
        >
          <Textarea
            {...register('notes')}
            placeholder={
              operation === 'merma'
                ? 'Qué pasó, quién lo reporta…'
                : operation === 'traslado'
                  ? 'Ej. Carga de la ruta norte'
                  : 'Detalle del ajuste'
            }
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
            aria-invalid={Boolean(errors.notes)}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}

function SummaryRow({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <dt className="text-text-secondary">{label}</dt>
      <dd
        className={cn(
          'font-semibold tabular-nums',
          danger ? 'text-danger-text' : 'text-text-primary',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
