'use client';

/**
 * M7 · Venta en página enfocada, mobile-first (alta y edición): topbar sticky,
 * `SettingsCard`s apiladas (Cliente y entrega · Productos · Pago y total) y,
 * en el celular, una barra inferior fija con el total y la única primaria.
 * Desviación del molde, igual que Nueva compra: sin tiles de pasos.
 *
 * Precios automáticos con `resolve_prices` (la única fuente del precio); el
 * precio solo se edita con `ventas.cambiar_precio`. Avisa en vivo si la venta
 * rebasa el límite de crédito o la existencia del almacén; el servidor decide:
 * bloquea sin `ventas.exceder_credito` y, con el permiso, pide confirmar.
 * En edición el cliente, el almacén y la forma de pago no cambian.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  Check,
  ChevronsUpDown,
  HandCoins,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { MONEY_METHOD_LABEL, MONEY_METHODS, roundMoney } from '@/lib/finance/money';
import { documentTotals, lineTotal, PRICE_SOURCE_LABEL } from '@/lib/finance/pricing';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { WAREHOUSE_KIND_LABEL, type WarehouseRow } from '@/lib/inventory/model';
import { resolvePricesAction } from '@/lib/pricing/actions';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import {
  SALE_PAYMENT_METHOD_LABEL,
  SALE_PAYMENT_METHODS,
  type SalePaymentMethod,
} from '@/lib/quotes/model';
import { registerSaleAction, updateSaleAction } from '@/lib/sales/actions';
import { EMPTY_SALE_LINE, type SaleFormValues } from '@/lib/sales/formValues';
import type { RefundMode } from '@/lib/sales/model';
import { saleSchema } from '@/lib/sales/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'sale-form';
const BACK: Route = '/pedidos';
const LINE_GRID = 'sm:grid-cols-[minmax(0,1fr)_88px_124px_76px_108px_32px]';
const CHIP =
  'focus-visible:border-ring/50 focus-visible:shadow-focus h-10 rounded-md border px-3.5 text-sm transition-colors outline-none sm:h-9 sm:px-3';

export type SaleCustomerOption = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  typeName: string;
  zoneName: string | null;
  creditLimit: number;
  creditDays: number;
  /** Saldo actual a crédito (vista `customer_balances`). */
  balance: number;
  overdueBalance: number;
};

export function SaleForm({
  sale,
  customers,
  warehouses,
  presentations,
  stock,
  canChangePrice,
  canExceedCredit,
  initialValues,
}: {
  /**
   * null = venta nueva. En edición el total es libre: si baja de lo cobrado
   * se regresa la diferencia (anulación o devolución según `refundMode`, con
   * `ventas.cancelar`); si sube en una venta de contado se cobra.
   */
  sale: {
    id: string;
    folio: string;
    paidAmount: number;
    paymentMethod: SalePaymentMethod;
    refundMode: RefundMode;
    canRefund: boolean;
  } | null;
  customers: SaleCustomerOption[];
  /** Almacenes activos (más el de la venta que se edita). */
  warehouses: WarehouseRow[];
  /** Catálogo, más lo que la venta lleva y ya salió de él (`retired`). */
  presentations: PresentationOption[];
  /** productId → almacénId → existencia en unidad base (vacío sin `inventario.ver`). */
  stock: Record<string, Record<string, number>>;
  canChangePrice: boolean;
  canExceedCredit: boolean;
  initialValues: SaleFormValues;
}) {
  const router = useRouter();
  const isEdit = sale !== null;
  const [pending, setPending] = React.useState(false);
  const [resolving, setResolving] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [creditConfirm, setCreditConfirm] = React.useState<{
    values: SaleFormValues;
    available: number;
    owed: number;
    limit: number;
  } | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<SaleFormValues>({
    resolver: zodResolver(saleSchema) as unknown as Resolver<SaleFormValues>,
    defaultValues: initialValues,
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const customerId = useWatch({ control, name: 'customerId' });
  const warehouseId = useWatch({ control, name: 'warehouseId' });
  const paymentMethod = useWatch({ control, name: 'paymentMethod' });
  const initialPayment = useWatch({ control, name: 'initialPayment' });
  const lines = useWatch({ control, name: 'lines' });
  const globalDiscount = useWatch({ control, name: 'globalDiscount' });
  const customer = customers.find((c) => c.id === customerId);
  const warehouse = warehouses.find((w) => w.id === warehouseId);

  // --- Precios automáticos -------------------------------------------------
  const priceKey = JSON.stringify([
    customerId,
    (lines ?? []).map((l) => [l.presentationId, l.qty]),
  ]);
  const requestRef = React.useRef(0);

  React.useEffect(() => {
    const [cId, pairs] = JSON.parse(priceKey) as [string, [string, string][]];
    const wanted = pairs
      .map(([presentationId, qty], index) => ({ index, presentationId, qty: Number(qty) }))
      .filter((l) => l.presentationId);
    if (wanted.length === 0) return;

    const request = ++requestRef.current;
    const timer = window.setTimeout(async () => {
      setResolving(true);
      const res = await resolvePricesAction(
        cId || null,
        wanted.map((l) => ({
          presentationId: l.presentationId,
          qty: Number.isFinite(l.qty) && l.qty > 0 ? l.qty : 1,
        })),
      );
      if (request !== requestRef.current) return;
      setResolving(false);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      res.data.forEach((resolved, i) => {
        const target = wanted[i];
        if (!target) return;
        const current = getValues(`lines.${target.index}`);
        if (!current || current.presentationId !== resolved.presentationId) return;
        const auto = String(resolved.price);
        setValue(`lines.${target.index}.autoPrice`, auto);
        if (!current.manual) {
          setValue(`lines.${target.index}.autoSource`, resolved.source);
          setValue(`lines.${target.index}.unitPrice`, auto);
        }
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [priceKey, getValues, setValue]);

  function onPriceInput(index: number, value: string) {
    const auto = getValues(`lines.${index}.autoPrice`);
    setValue(`lines.${index}.unitPrice`, value);
    setValue(`lines.${index}.manual`, value !== '' && Number(value) !== Number(auto));
  }

  function resetPrice(index: number) {
    setValue(`lines.${index}.unitPrice`, getValues(`lines.${index}.autoPrice`));
    setValue(`lines.${index}.manual`, false);
  }

  // --- Totales, crédito y existencia en vivo -------------------------------
  const totals = documentTotals(
    (lines ?? []).map((l) => ({
      qty: Number(l.qty),
      unitPrice: Number(l.unitPrice),
      lineDiscountPct: Number(l.lineDiscountPct),
    })),
    Number(globalDiscount),
  );
  const onCredit = paymentMethod === 'credito';
  const initial = onCredit ? Math.max(Number(initialPayment) || 0, 0) : 0;
  const owed = onCredit ? roundMoney(Math.max(totals.total - initial, 0)) : 0;
  const creditAvailable = customer ? roundMoney(customer.creditLimit - customer.balance) : 0;
  const overCredit = !isEdit && onCredit && customer !== undefined && owed > creditAvailable;
  // Edición: dinero que se regresa (< 0) o se cobra de más (> 0) respecto a lo pagado.
  const moneyDelta = sale ? roundMoney(totals.total - sale.paidAmount) : 0;
  const refunds = sale !== null && moneyDelta < 0;
  const charges = sale !== null && sale.paymentMethod !== 'credito' && moneyDelta > 0;
  const needsRefundMethod = refunds && sale.refundMode === 'devolucion';

  const neededByProduct = new Map<string, number>();
  for (const l of lines ?? []) {
    const option = presentations.find((x) => x.id === l.presentationId);
    const qty = Number(l.qty);
    if (!option || !Number.isFinite(qty) || qty <= 0) continue;
    neededByProduct.set(
      option.productId,
      (neededByProduct.get(option.productId) ?? 0) + qty * option.factor,
    );
  }
  const hasStockInfo = Object.keys(stock).length > 0;

  async function submit(values: SaleFormValues, allowOverCredit = false) {
    setPending(true);
    setAlert({ status: 'success' });
    const live = getValues('lines');
    const lineInputs = values.lines.map((l, index) => ({
      presentationId: l.presentationId,
      qty: l.qty,
      lineDiscountPct: l.lineDiscountPct,
      unitPrice: live[index]?.manual ? live[index]!.unitPrice : undefined,
    }));

    if (sale) {
      // El resolver de saleSchema recorta reason y refundMethod: se leen en vivo.
      const reason = getValues('reason') ?? '';
      const refundMethod = getValues('refundMethod') ?? '';
      if (refunds && reason.trim().length < 3) {
        setError('reason', { message: 'Explica por qué se regresa dinero' });
        setPending(false);
        onInvalid();
        return;
      }
      if (needsRefundMethod && !refundMethod) {
        setError('refundMethod', { message: 'Elige cómo se regresa el dinero' });
        setPending(false);
        onInvalid();
        return;
      }
      const res = await updateSaleAction({
        id: sale.id,
        globalDiscount: values.globalDiscount,
        notes: values.notes,
        reason: refunds ? reason : '',
        refundMethod: needsRefundMethod ? refundMethod : null,
        lines: lineInputs,
      });
      if (!res.ok) return showFailure(res.error, res.fieldErrors);
      const money =
        res.data.refund.mode === 'devolucion'
          ? ` · devolución de ${formatCurrency(res.data.refund.refunded)}`
          : res.data.refund.mode === 'anulacion'
            ? ` · se anularon ${formatCurrency(res.data.refund.refunded)} del cobro`
            : res.data.charged > 0
              ? ` · se cobraron ${formatCurrency(res.data.charged)} de diferencia`
              : '';
      toast.success(
        `Venta ${sale.folio} actualizada · total ${formatCurrency(res.data.total)}${money}`,
      );
      router.push(`/pedidos?ver=${sale.id}` as Route);
      return;
    }

    const res = await registerSaleAction({
      customerId: values.customerId,
      warehouseId: values.warehouseId,
      paymentMethod: values.paymentMethod as Exclude<SaleFormValues['paymentMethod'], ''>,
      initialPayment: values.initialPayment,
      initialPaymentMethod: values.initialPaymentMethod,
      globalDiscount: values.globalDiscount,
      notes: values.notes,
      allowOverCredit,
      lines: lineInputs,
    });
    if (!res.ok) return showFailure(res.error, res.fieldErrors);
    if (res.data.status === 'confirm_credit') {
      setPending(false);
      setCreditConfirm({
        values,
        available: res.data.available,
        owed: res.data.owed,
        limit: res.data.limit,
      });
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `Venta ${res.data.folio} registrada · ${formatCurrency(res.data.balance)} a crédito`
        : `Venta ${res.data.folio} registrada por ${formatCurrency(res.data.total)}`,
    );
    router.push(`/pedidos?ver=${res.data.id}` as Route);
  }

  /** Envío inválido: lleva al primer campo con error (en el celular queda fuera de pantalla). */
  function onInvalid() {
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  function showFailure(error: string, fieldErrors?: Record<string, string>) {
    setPending(false);
    setCreditConfirm(null);
    for (const [field, message] of Object.entries(fieldErrors ?? {})) {
      setError(field as Parameters<typeof setError>[0], { message });
    }
    setAlert({ status: 'error', message: error, fieldErrors });
    document.querySelector('[data-scroll-root]')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const title = sale ? `Editar ${sale.folio}` : 'Nueva venta';
  const submitLabel = sale ? 'Guardar cambios' : 'Registrar venta';

  if (customers.length === 0 || presentations.length === 0 || warehouses.length === 0) {
    const missing =
      customers.length === 0
        ? { what: 'clientes activos', href: '/clientes' as Route, cta: 'Ir a clientes' }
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
        <Topbar title={title} submitLabel={submitLabel} pending={false} canSubmit={false} />
        <main className="mx-auto w-full max-w-[960px] px-6 pt-10 pb-24">
          <EmptyState
            icon={<Receipt size={24} strokeWidth={1.5} />}
            title={`No hay ${missing.what}`}
            description="Para vender necesitas al menos un cliente, un producto con presentación y un almacén."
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
  // Lo que salió del catálogo se queda en el renglón que ya lo traía, sin ofrecerse.
  const canAddMore = presentations.some((x) => !x.retired && !chosen.has(x.id));
  const linesError = errors.lines?.root?.message ?? errors.lines?.message;

  return (
    <>
      <Topbar title={title} submitLabel={submitLabel} pending={pending} canSubmit />

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-6 pb-36 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10 sm:pb-24">
        <form
          id={FORM_ID}
          onSubmit={handleSubmit((values) => submit(values), onInvalid)}
          className="space-y-4 sm:space-y-6"
          noValidate
        >
          <ActionErrorAlert state={alert} />

          <SettingsCard
            title="Cliente y entrega"
            description={
              isEdit
                ? 'El cliente y el almacén de una venta registrada no cambian.'
                : 'El cliente define los precios; la venta descuenta del almacén que entrega.'
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cliente" required error={errors.customerId?.message}>
                {isEdit ? (
                  <ReadOnlyValue>{customer?.name ?? '—'}</ReadOnlyValue>
                ) : (
                  <CustomerCombobox
                    customers={customers}
                    value={customerId}
                    invalid={Boolean(errors.customerId)}
                    onChange={(c) => setValue('customerId', c.id, { shouldValidate: true })}
                  />
                )}
                {customer && (
                  <p className="text-muted-foreground mt-1.5 text-xs">
                    {customer.typeName}
                    {customer.zoneName && ` · zona ${customer.zoneName}`}
                  </p>
                )}
              </Field>
              <Field label="Almacén que entrega" required error={errors.warehouseId?.message}>
                {isEdit ? (
                  <ReadOnlyValue>{warehouse?.name ?? '—'}</ReadOnlyValue>
                ) : (
                  <Controller
                    control={control}
                    name="warehouseId"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger
                          className="h-10 w-full sm:h-9"
                          aria-label="Almacén que entrega"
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
                )}
              </Field>
            </div>
          </SettingsCard>

          <SettingsCard
            title="Productos"
            description={
              canChangePrice
                ? 'El precio sale solo del cliente y la cantidad; si lo cambias queda marcado como manual.'
                : 'El precio sale solo del cliente y la cantidad.'
            }
            footer={
              linesError ? (
                <span className="text-destructive" role="alert">
                  {linesError}
                </span>
              ) : resolving ? (
                'Calculando precios…'
              ) : (
                `${fields.length} ${fields.length === 1 ? 'línea' : 'líneas'}`
              )
            }
            footerAction={
              canAddMore ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append(EMPTY_SALE_LINE)}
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
                <span>Desc. %</span>
                <span className="text-right">Importe</span>
                <span className="sr-only">Quitar</span>
              </div>

              <ul className="divide-y">
                {fields.map((fieldItem, index) => {
                  const line = lines?.[index];
                  const lineErrors = errors.lines?.[index];
                  const option = presentations.find((x) => x.id === line?.presentationId);
                  const amount = lineTotal({
                    qty: Number(line?.qty),
                    unitPrice: Number(line?.unitPrice),
                    lineDiscountPct: Number(line?.lineDiscountPct),
                  });
                  const available = option ? (stock[option.productId]?.[warehouseId] ?? 0) : 0;
                  const needed = option ? (neededByProduct.get(option.productId) ?? 0) : 0;
                  const short =
                    !isEdit && hasStockInfo && option !== undefined && needed > available;
                  const options = presentations.filter(
                    (x) => x.id === line?.presentationId || (!chosen.has(x.id) && !x.retired),
                  );
                  const priceDiffers =
                    Boolean(line?.autoPrice) && Number(line?.autoPrice) !== Number(line?.unitPrice);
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
                          onValueChange={(v) => {
                            setValue(`lines.${index}.presentationId`, v, { shouldValidate: true });
                            setValue(`lines.${index}.manual`, false);
                            setValue(`lines.${index}.unitPrice`, '');
                            setValue(`lines.${index}.autoPrice`, '');
                            setValue(`lines.${index}.autoSource`, '');
                          }}
                        >
                          <SelectTrigger
                            className="h-10 w-full sm:h-9"
                            aria-label={`Presentación de la línea ${index + 1}`}
                            aria-invalid={Boolean(lineErrors?.presentationId)}
                          >
                            <SelectValue placeholder="Elige una presentación" />
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((x) => (
                              <SelectItem key={x.id} value={x.id} textValue={x.label}>
                                {x.label}
                                <span className="text-muted-foreground text-xs tabular-nums">
                                  {formatNumber(x.factor)} {unitLabel(x.baseUnit, x.factor)}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {lineErrors?.presentationId?.message ? (
                          <LineHint error={lineErrors.presentationId.message} />
                        ) : option?.retired ? (
                          <LineHint hint="Ya no está en el catálogo" />
                        ) : option && hasStockInfo && warehouse && !isEdit ? (
                          <p
                            className={cn(
                              'text-xs tabular-nums',
                              short ? 'text-destructive' : 'text-muted-foreground',
                            )}
                          >
                            {short ? 'No alcanza: hay ' : 'Hay '}
                            {formatNumber(available)} {unitLabel(option.baseUnit, available)} en{' '}
                            {warehouse.name}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <Input
                          {...register(`lines.${index}.qty`)}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          placeholder="Cant."
                          aria-label={`Cantidad de la línea ${index + 1}`}
                          aria-invalid={Boolean(lineErrors?.qty)}
                          className="h-10 tabular-nums sm:h-9"
                        />
                        <LineHint error={lineErrors?.qty?.message} />
                      </div>

                      <div className="space-y-1">
                        {canChangePrice ? (
                          <Input
                            value={line?.unitPrice ?? ''}
                            onChange={(e) => onPriceInput(index, e.target.value)}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            placeholder="Precio"
                            aria-label={`Precio unitario de la línea ${index + 1}`}
                            aria-invalid={Boolean(lineErrors?.unitPrice)}
                            className="h-10 tabular-nums sm:h-9"
                          />
                        ) : (
                          <p
                            className="text-foreground flex h-10 items-center text-sm font-semibold tabular-nums sm:h-9"
                            aria-label={`Precio unitario de la línea ${index + 1}`}
                          >
                            {line?.unitPrice ? formatCurrency(Number(line.unitPrice)) : '—'}
                          </p>
                        )}
                        {lineErrors?.unitPrice?.message ? (
                          <LineHint error={lineErrors.unitPrice.message} />
                        ) : line?.manual && priceDiffers ? (
                          <button
                            type="button"
                            onClick={() => resetPrice(index)}
                            className="text-muted-foreground hover:text-foreground focus-visible:shadow-focus inline-flex cursor-pointer items-center gap-1 rounded-sm text-left text-xs transition-colors outline-none"
                          >
                            <RotateCcw className="size-3 shrink-0" strokeWidth={1.5} />
                            {isEdit && line.autoSource !== '' ? 'Precio de la venta' : 'Manual'} ·
                            usar {formatCurrency(Number(line.autoPrice))}
                          </button>
                        ) : (
                          <LineHint
                            hint={
                              line?.autoSource ? PRICE_SOURCE_LABEL[line.autoSource] : undefined
                            }
                          />
                        )}
                      </div>

                      <div className="space-y-1">
                        <Input
                          {...register(`lines.${index}.lineDiscountPct`)}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step="0.01"
                          placeholder="Desc. %"
                          aria-label={`Descuento de la línea ${index + 1}`}
                          aria-invalid={Boolean(lineErrors?.lineDiscountPct)}
                          className="h-10 tabular-nums sm:h-9"
                        />
                        <LineHint error={lineErrors?.lineDiscountPct?.message} />
                      </div>

                      <div className="flex h-10 items-center justify-between gap-2 sm:h-9 sm:justify-end">
                        <span className="text-muted-foreground text-xs sm:hidden">Importe</span>
                        <span className="text-foreground text-sm font-semibold tabular-nums">
                          {formatCurrency(amount)}
                        </span>
                      </div>

                      <div className="col-span-2 flex items-center justify-end sm:col-span-1 sm:h-9">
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
            title="Pago y total"
            description={
              isEdit
                ? `La forma de pago no cambia. Ya cobrado: ${formatCurrency(sale.paidAmount)}.`
                : 'De contado se cobra completo ahora; a crédito entra a cuentas por cobrar.'
            }
          >
            <div className="grid gap-4 sm:grid-cols-12">
              <div className="space-y-4 sm:col-span-7">
                <Field label="Forma de pago" required error={errors.paymentMethod?.message}>
                  {isEdit ? (
                    <ReadOnlyValue>
                      {paymentMethod ? SALE_PAYMENT_METHOD_LABEL[paymentMethod] : '—'}
                    </ReadOnlyValue>
                  ) : (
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
                          {SALE_PAYMENT_METHODS.map((m) => {
                            const active = field.value === m;
                            return (
                              <button
                                key={m}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => field.onChange(m)}
                                className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
                              >
                                {SALE_PAYMENT_METHOD_LABEL[m]}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    />
                  )}
                </Field>

                {sale && moneyDelta !== 0 && (
                  <div
                    role={refunds && !sale.canRefund ? 'alert' : undefined}
                    className={cn(
                      'flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm',
                      refunds && !sale.canRefund
                        ? 'border-warning/40 bg-warning-subtle text-warning-text'
                        : 'text-muted-foreground',
                    )}
                  >
                    {refunds ? (
                      <Undo2 className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                    ) : (
                      <HandCoins className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                    )}
                    <p className="tabular-nums">
                      {refunds ? (
                        <>
                          El total queda {formatCurrency(-moneyDelta)} por debajo de lo cobrado.{' '}
                          {!sale.canRefund
                            ? 'Regresar dinero al cliente requiere el permiso de cancelar ventas.'
                            : sale.refundMode === 'anulacion'
                              ? 'Como el cobro todavía no entra a un corte de caja, se anula esa parte del cobro.'
                              : 'Como el cobro ya está en un corte cerrado, se registra hoy una devolución al cliente por esa diferencia.'}
                        </>
                      ) : charges ? (
                        <>
                          Se cobra la diferencia de {formatCurrency(moneyDelta)} en{' '}
                          {SALE_PAYMENT_METHOD_LABEL[sale.paymentMethod].toLowerCase()}.
                        </>
                      ) : (
                        <>El saldo a crédito quedará en {formatCurrency(moneyDelta)}.</>
                      )}
                    </p>
                  </div>
                )}

                {refunds && sale.canRefund && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className={needsRefundMethod ? undefined : 'sm:col-span-2'}>
                      <Field label="Motivo" required error={errors.reason?.message}>
                        <Textarea
                          {...register('reason')}
                          placeholder="Ej. Regresó dos conos rotos"
                          className="min-h-20"
                          aria-invalid={Boolean(errors.reason)}
                        />
                      </Field>
                    </div>
                    {needsRefundMethod && (
                      <Field
                        label="¿Cómo se regresa el dinero?"
                        required
                        error={errors.refundMethod?.message}
                      >
                        <Controller
                          control={control}
                          name="refundMethod"
                          render={({ field }) => (
                            <div
                              className="flex flex-wrap gap-2"
                              role="radiogroup"
                              aria-label="Forma de devolución"
                              aria-invalid={Boolean(errors.refundMethod)}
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
                                    className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
                                  >
                                    {MONEY_METHOD_LABEL[m]}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        />
                      </Field>
                    )}
                  </div>
                )}

                {onCredit && !isEdit && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Pago inicial"
                      hint="Opcional"
                      error={errors.initialPayment?.message}
                    >
                      <Input
                        {...register('initialPayment')}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        aria-invalid={Boolean(errors.initialPayment)}
                        className="h-10 tabular-nums sm:h-9"
                      />
                    </Field>
                    {initial > 0 && (
                      <Field
                        label="¿Cómo se recibió?"
                        required
                        error={errors.initialPaymentMethod?.message}
                      >
                        <Controller
                          control={control}
                          name="initialPaymentMethod"
                          render={({ field }) => (
                            <div
                              className="flex flex-wrap gap-2"
                              role="radiogroup"
                              aria-label="Forma del pago inicial"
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
                                    className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
                                  >
                                    {MONEY_METHOD_LABEL[m]}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        />
                      </Field>
                    )}
                  </div>
                )}

                {onCredit && !isEdit && customer && (
                  <div
                    role={overCredit ? 'alert' : undefined}
                    className={cn(
                      'flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm',
                      overCredit
                        ? 'border-warning/40 bg-warning-subtle text-warning-text'
                        : 'text-muted-foreground',
                    )}
                  >
                    {overCredit ? (
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                    ) : (
                      <HandCoins className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                    )}
                    <p className="tabular-nums">
                      {overCredit ? (
                        <>
                          Rebasa el límite de crédito por{' '}
                          {formatCurrency(roundMoney(owed - Math.max(creditAvailable, 0)))}.{' '}
                          {canExceedCredit
                            ? 'Podrás continuar después de confirmarlo.'
                            : 'Cobra un pago inicial o pide que la autorice alguien con permiso.'}{' '}
                        </>
                      ) : null}
                      Límite {formatCurrency(customer.creditLimit)} · debe{' '}
                      {formatCurrency(customer.balance)} · disponible{' '}
                      {formatCurrency(Math.max(creditAvailable, 0))} · {customer.creditDays}{' '}
                      {customer.creditDays === 1 ? 'día' : 'días'} de crédito
                      {customer.overdueBalance > 0 &&
                        ` · vencido ${formatCurrency(customer.overdueBalance)}`}
                    </p>
                  </div>
                )}

                <Field label="Notas" error={errors.notes?.message}>
                  <Textarea
                    {...register('notes')}
                    placeholder="Ej. Entregar en la puerta trasera"
                    className="min-h-20"
                  />
                </Field>
              </div>

              <dl className="divide-y self-start rounded-lg border text-sm sm:col-span-5">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="text-foreground font-semibold tabular-nums">
                    {formatCurrency(totals.subtotal)}
                  </dd>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">
                      <label htmlFor="sale-global-discount">Descuento global ($)</label>
                    </dt>
                    <dd>
                      <Input
                        id="sale-global-discount"
                        {...register('globalDiscount')}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        aria-invalid={
                          Boolean(errors.globalDiscount) || totals.discountExceedsSubtotal
                        }
                        className="h-9 w-28 text-right tabular-nums"
                      />
                    </dd>
                  </div>
                  {(errors.globalDiscount?.message || totals.discountExceedsSubtotal) && (
                    <p className="text-destructive mt-1 text-right text-xs" role="alert">
                      {errors.globalDiscount?.message ??
                        'El descuento no puede ser mayor que el subtotal'}
                    </p>
                  )}
                </div>
                {onCredit && !isEdit && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Queda a crédito</dt>
                    <dd className="text-foreground font-semibold tabular-nums">
                      {formatCurrency(owed)}
                    </dd>
                  </div>
                )}
                <div className="flex items-end justify-between gap-3 px-3.5 py-3">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                    {formatCurrency(totals.total)}
                  </dd>
                </div>
              </dl>
            </div>
          </SettingsCard>
        </form>
      </main>

      {/* Celular: total y primaria siempre a la mano (la de la topbar se oculta). */}
      <div className="bg-background fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t px-4 py-3 sm:hidden">
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">Total</p>
          <p className="text-foreground truncate text-lg font-semibold tabular-nums">
            {formatCurrency(totals.total)}
          </p>
        </div>
        <Button type="submit" form={FORM_ID} size="lg" disabled={pending}>
          {pending ? 'Guardando…' : submitLabel}
        </Button>
      </div>

      <ConfirmActionModal
        open={creditConfirm !== null}
        icon={TriangleAlert}
        tone="brand"
        title="¿Vender por encima del límite de crédito?"
        description={
          creditConfirm
            ? `Al cliente le quedan ${formatCurrency(creditConfirm.available)} de ${formatCurrency(creditConfirm.limit)} y esta venta deja ${formatCurrency(creditConfirm.owed)} a crédito.`
            : undefined
        }
        confirmLabel="Sí, registrar la venta"
        busyLabel="Registrando…"
        busy={pending}
        onOpenChange={(o) => {
          if (!o) setCreditConfirm(null);
        }}
        onConfirm={async () => {
          if (creditConfirm) await submit(creditConfirm.values, true);
        }}
      />
    </>
  );
}

function Topbar({
  title,
  submitLabel,
  pending,
  canSubmit,
}: {
  title: string;
  submitLabel: string;
  pending: boolean;
  canSubmit: boolean;
}) {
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
      <h1 className="text-foreground truncate text-sm font-semibold">{title}</h1>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
          <Link href={BACK}>Cancelar</Link>
        </Button>
        {canSubmit && (
          <Button
            type="submit"
            form={FORM_ID}
            size="sm"
            disabled={pending}
            className="hidden sm:inline-flex"
          >
            {pending ? 'Guardando…' : submitLabel}
          </Button>
        )}
      </div>
    </header>
  );
}

function ReadOnlyValue({ children }: { children: React.ReactNode }) {
  return (
    <p className="bg-muted/40 text-foreground flex h-10 items-center rounded-md border px-3 text-sm sm:h-9">
      {children}
    </p>
  );
}

function CustomerCombobox({
  customers,
  value,
  invalid,
  onChange,
}: {
  customers: SaleCustomerOption[];
  value: string;
  invalid: boolean;
  onChange: (customer: SaleCustomerOption) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const selected = customers.find((c) => c.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Cliente"
          aria-invalid={invalid}
          className="h-10 w-full justify-between px-3 font-normal sm:h-9"
        >
          <span className={cn('truncate', !selected && 'text-text-disabled')}>
            {selected ? selected.name : 'Busca por negocio, encargado o teléfono'}
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.5} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command>
          <CommandInput placeholder="Buscar cliente…" />
          <CommandList className="max-h-72">
            <CommandEmpty>Sin clientes con ese nombre.</CommandEmpty>
            <CommandGroup>
              {customers.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`${c.name} ${c.contactName ?? ''} ${c.phone ?? ''} ${c.folio}`}
                  onSelect={() => {
                    onChange(c);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn('size-4', c.id === value ? 'opacity-100' : 'opacity-0')}
                    strokeWidth={1.5}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{c.name}</span>
                    <span className="text-muted-foreground block truncate text-xs tabular-nums">
                      {c.typeName}
                      {c.balance > 0 && ` · debe ${formatCurrency(c.balance)}`}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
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
