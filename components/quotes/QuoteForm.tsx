'use client';

/**
 * M7 · Cotización en página enfocada (alta, edición y duplicado): topbar
 * sticky y `SettingsCard`s apiladas (Cliente y condiciones · Productos ·
 * Entrega · Resumen). Desviación del molde, igual que Nueva compra: sin tiles
 * de pasos, porque se captura de una pasada.
 *
 * Precios: al elegir cliente o cambiar presentación/cantidad se consulta
 * `resolve_prices` (la única fuente del precio) y cada línea muestra de dónde
 * sale (especial · mayoreo · general). El precio solo se edita con
 * `ventas.cambiar_precio` y queda marcado «manual»; al guardar, el servidor
 * vuelve a resolver. Totales en vivo con `lib/finance/pricing`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Check, ChevronsUpDown, FileText, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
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
import { PRICE_TIER_LABEL, type PriceTier } from '@/lib/catalogs/catalogs';
import { documentTotals, lineTotal, PRICE_SOURCE_LABEL } from '@/lib/finance/pricing';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { resolvePricesAction } from '@/lib/pricing/actions';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import { saveQuoteAction } from '@/lib/quotes/actions';
import { EMPTY_QUOTE_LINE, type QuoteFormValues } from '@/lib/quotes/formValues';
import { SALE_PAYMENT_METHOD_LABEL, SALE_PAYMENT_METHODS } from '@/lib/quotes/model';
import { quoteSchema } from '@/lib/quotes/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'quote-form';
const BACK: Route = '/cotizaciones';
const LINE_GRID = 'sm:grid-cols-[minmax(0,1fr)_88px_124px_76px_108px_32px]';

export type QuoteCustomerOption = {
  id: string;
  folio: string;
  name: string;
  businessName: string | null;
  phone: string | null;
  typeName: string;
  priceTier: PriceTier;
  address: string | null;
  mapsUrl: string | null;
};

export function QuoteForm({
  quote,
  customers,
  presentations,
  canChangePrice,
  initialValues,
}: {
  /** null = alta (o duplicado). */
  quote: { id: string; folio: string } | null;
  /** Clientes activos (más el de la cotización que se edita). */
  customers: QuoteCustomerOption[];
  presentations: PresentationOption[];
  canChangePrice: boolean;
  initialValues: QuoteFormValues;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [resolving, setResolving] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<QuoteFormValues>({
    resolver: zodResolver(quoteSchema) as unknown as Resolver<QuoteFormValues>,
    defaultValues: initialValues,
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const customerId = useWatch({ control, name: 'customerId' });
  const lines = useWatch({ control, name: 'lines' });
  const globalDiscount = useWatch({ control, name: 'globalDiscount' });
  const customer = customers.find((c) => c.id === customerId);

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
        // La línea pudo cambiar mientras llegaba la respuesta.
        if (!current || current.presentationId !== resolved.presentationId) return;
        const auto = String(resolved.price);
        setValue(`lines.${target.index}.autoPrice`, auto);
        setValue(`lines.${target.index}.autoSource`, resolved.source);
        if (!current.manual) setValue(`lines.${target.index}.unitPrice`, auto);
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [priceKey, getValues, setValue]);

  function onCustomerChange(next: QuoteCustomerOption) {
    const previous = customers.find((c) => c.id === getValues('customerId'));
    setValue('customerId', next.id, { shouldValidate: true });
    // La entrega se prellena del cliente si el usuario no escribió otra cosa.
    const address = getValues('address');
    if (!address || address === (previous?.address ?? '')) setValue('address', next.address ?? '');
    const location = getValues('location');
    if (!location || location === (previous?.mapsUrl ?? '')) {
      setValue('location', next.mapsUrl ?? '');
    }
  }

  function onPriceInput(index: number, value: string) {
    const auto = getValues(`lines.${index}.autoPrice`);
    setValue(`lines.${index}.unitPrice`, value);
    setValue(`lines.${index}.manual`, value !== '' && Number(value) !== Number(auto));
  }

  function resetPrice(index: number) {
    setValue(`lines.${index}.unitPrice`, getValues(`lines.${index}.autoPrice`));
    setValue(`lines.${index}.manual`, false);
  }

  const numericLines = (lines ?? []).map((l) => ({
    qty: Number(l.qty),
    unitPrice: Number(l.unitPrice),
    lineDiscountPct: Number(l.lineDiscountPct),
  }));
  const totals = documentTotals(numericLines, Number(globalDiscount));

  /** Envío inválido: lleva al primer campo con error (en el celular queda fuera de pantalla). */
  function onInvalid() {
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  async function submit(values: QuoteFormValues) {
    setPending(true);
    setAlert({ status: 'success' });
    // `values` ya pasó por Zod (sin los campos auxiliares): los manuales salen del estado vivo.
    const live = getValues('lines');
    const res = await saveQuoteAction({
      id: quote?.id ?? null,
      customerId: values.customerId,
      date: values.date,
      validUntil: values.validUntil,
      proposedPayment: values.proposedPayment,
      globalDiscount: values.globalDiscount,
      location: values.location,
      address: values.address,
      deliveryReferences: values.deliveryReferences,
      notes: values.notes,
      lines: values.lines.map((l, index) => ({
        presentationId: l.presentationId,
        qty: l.qty,
        lineDiscountPct: l.lineDiscountPct,
        unitPrice: live[index]?.manual ? live[index]!.unitPrice : undefined,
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
    toast.success(
      quote
        ? `Cotización ${res.data.folio} actualizada`
        : `Cotización ${res.data.folio} guardada por ${formatCurrency(res.data.total)}`,
    );
    router.push(`/cotizaciones?ver=${res.data.id}` as Route);
  }

  const title = quote ? `Editar ${quote.folio}` : 'Nueva cotización';

  if (customers.length === 0 || presentations.length === 0) {
    const missing =
      customers.length === 0
        ? { what: 'clientes activos', href: '/clientes' as Route, cta: 'Ir a clientes' }
        : {
            what: 'productos activos',
            href: '/inventario?tab=productos' as Route,
            cta: 'Ir a productos',
          };
    return (
      <>
        <Topbar title={title} pending={false} canSubmit={false} />
        <main className="mx-auto w-full max-w-[960px] px-6 pt-10 pb-24">
          <EmptyState
            icon={<FileText size={24} strokeWidth={1.5} />}
            title={`No hay ${missing.what}`}
            description="Para cotizar necesitas al menos un cliente y un producto con presentación."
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
      <Topbar title={title} pending={pending} canSubmit />

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-8 pb-24 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10">
        <form
          id={FORM_ID}
          onSubmit={handleSubmit(submit, onInvalid)}
          className="space-y-6"
          noValidate
        >
          <SettingsCard
            title="Cliente y condiciones"
            description="El cliente define los precios: especial vigente, mayoreo por tipo o por cantidad, o general."
          >
            <Field label="Cliente" required error={errors.customerId?.message}>
              <CustomerCombobox
                customers={customers}
                value={customerId}
                invalid={Boolean(errors.customerId)}
                onChange={onCustomerChange}
              />
              {customer && (
                <p className="text-muted-foreground mt-1.5 text-xs">
                  {customer.typeName} · tarifa {PRICE_TIER_LABEL[customer.priceTier].toLowerCase()}
                  {customer.phone && ` · ${customer.phone}`}
                </p>
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fecha" required error={errors.date?.message}>
                <Input
                  {...register('date')}
                  type="date"
                  className="tabular-nums"
                  aria-invalid={Boolean(errors.date)}
                />
              </Field>
              <Field label="Válida hasta" required error={errors.validUntil?.message}>
                <Input
                  {...register('validUntil')}
                  type="date"
                  className="tabular-nums"
                  aria-invalid={Boolean(errors.validUntil)}
                />
              </Field>
            </div>
            <Field
              label="Forma de pago propuesta"
              hint="Opcional; se define al convertirla en venta."
              error={errors.proposedPayment?.message}
            >
              <Controller
                control={control}
                name="proposedPayment"
                render={({ field }) => (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Forma de pago">
                    {SALE_PAYMENT_METHODS.map((m) => {
                      const active = field.value === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={active}
                          onClick={() => field.onChange(active ? '' : m)}
                          className={cn(
                            'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 rounded-md border px-3 text-sm transition-colors outline-none',
                            active ? CHIP_ACTIVE : CHIP_IDLE,
                          )}
                        >
                          {SALE_PAYMENT_METHOD_LABEL[m]}
                        </button>
                      );
                    })}
                  </div>
                )}
              />
            </Field>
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
              chosen.size < presentations.length ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append(EMPTY_QUOTE_LINE)}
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
                  const qty = Number(line?.qty);
                  const amount = lineTotal({
                    qty,
                    unitPrice: Number(line?.unitPrice),
                    lineDiscountPct: Number(line?.lineDiscountPct),
                  });
                  const available = presentations.filter(
                    (x) => x.id === line?.presentationId || !chosen.has(x.id),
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
                          onValueChange={(v) => {
                            setValue(`lines.${index}.presentationId`, v, { shouldValidate: true });
                            setValue(`lines.${index}.manual`, false);
                            setValue(`lines.${index}.unitPrice`, '');
                            setValue(`lines.${index}.autoPrice`, '');
                            setValue(`lines.${index}.autoSource`, '');
                          }}
                        >
                          <SelectTrigger
                            className="w-full"
                            aria-label={`Presentación de la línea ${index + 1}`}
                            aria-invalid={Boolean(lineErrors?.presentationId)}
                          >
                            <SelectValue placeholder="Elige una presentación" />
                          </SelectTrigger>
                          <SelectContent>
                            {available.map((x) => (
                              <SelectItem key={x.id} value={x.id} textValue={x.label}>
                                {x.label}
                                <span className="text-muted-foreground text-xs tabular-nums">
                                  {formatNumber(x.factor)} {unitLabel(x.baseUnit, x.factor)}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <LineHint
                          error={lineErrors?.presentationId?.message}
                          hint={
                            option?.wholesaleMinQty && option.wholesalePrice > 0
                              ? `Mayoreo desde ${formatNumber(option.wholesaleMinQty)}: ${formatCurrency(option.wholesalePrice)}`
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
                        {canChangePrice ? (
                          <Input
                            value={line?.unitPrice ?? ''}
                            onChange={(e) => onPriceInput(index, e.target.value)}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            placeholder="0.00"
                            aria-label={`Precio unitario de la línea ${index + 1}`}
                            aria-invalid={Boolean(lineErrors?.unitPrice)}
                            className="tabular-nums"
                          />
                        ) : (
                          <p
                            className="text-foreground flex h-9 items-center text-sm font-medium tabular-nums"
                            aria-label={`Precio unitario de la línea ${index + 1}`}
                          >
                            {line?.unitPrice ? formatCurrency(Number(line.unitPrice)) : '—'}
                          </p>
                        )}
                        {lineErrors?.unitPrice?.message ? (
                          <LineHint error={lineErrors.unitPrice.message} />
                        ) : line?.manual ? (
                          <button
                            type="button"
                            onClick={() => resetPrice(index)}
                            className="text-muted-foreground hover:text-foreground focus-visible:shadow-focus inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors outline-none"
                          >
                            <RotateCcw className="size-3" strokeWidth={1.5} />
                            Manual · volver a {formatCurrency(Number(line.autoPrice))}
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
                          placeholder="0"
                          aria-label={`Descuento de la línea ${index + 1}`}
                          aria-invalid={Boolean(lineErrors?.lineDiscountPct)}
                          className="tabular-nums"
                        />
                        <LineHint error={lineErrors?.lineDiscountPct?.message} />
                      </div>

                      <div className="flex h-9 items-center justify-between gap-2 sm:justify-end">
                        <span className="text-muted-foreground text-xs sm:hidden">Importe</span>
                        <span className="text-foreground text-sm font-medium tabular-nums">
                          {formatCurrency(amount)}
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
            title="Entrega"
            badge="Opcional"
            description="Se prellena con los datos del cliente y sale impresa en la cotización."
          >
            <Field label="Dirección" error={errors.address?.message}>
              <Input {...register('address')} placeholder="Calle, número, colonia" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Referencias" error={errors.deliveryReferences?.message}>
                <Input
                  {...register('deliveryReferences')}
                  placeholder="Ej. Portón negro, junto a la farmacia"
                />
              </Field>
              <Field label="Ubicación (link de Google Maps)" error={errors.location?.message}>
                <Input
                  {...register('location')}
                  type="url"
                  inputMode="url"
                  placeholder="https://maps.app.goo.gl/…"
                  aria-invalid={Boolean(errors.location)}
                />
              </Field>
            </div>
          </SettingsCard>

          <SettingsCard
            title="Resumen"
            description="Descuento global en pesos y observaciones que verá el cliente."
            footer="El total se guarda en la base y es el mismo en pantalla, PDF y página pública."
          >
            <div className="grid gap-4 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <Field label="Observaciones" error={errors.notes?.message}>
                  <Textarea
                    {...register('notes')}
                    placeholder="Ej. Entrega a domicilio sin costo en la zona centro"
                    className="min-h-28"
                  />
                </Field>
              </div>
              <dl className="divide-y rounded-lg border text-sm sm:col-span-5">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="text-foreground font-medium tabular-nums">
                    {formatCurrency(totals.subtotal)}
                  </dd>
                </div>
                {totals.lineDiscounts > 0 && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Ya incluye descuentos por línea</dt>
                    <dd className="text-muted-foreground tabular-nums">
                      −{formatCurrency(totals.lineDiscounts)}
                    </dd>
                  </div>
                )}
                <div className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">
                      <label htmlFor="quote-global-discount">Descuento global ($)</label>
                    </dt>
                    <dd>
                      <Input
                        id="quote-global-discount"
                        {...register('globalDiscount')}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        aria-invalid={
                          Boolean(errors.globalDiscount) || totals.discountExceedsSubtotal
                        }
                        className="h-8 w-28 text-right tabular-nums"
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
                <div className="flex items-end justify-between gap-3 px-3.5 py-3">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                    {formatCurrency(totals.total)}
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

function Topbar({
  title,
  pending,
  canSubmit,
}: {
  title: string;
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
      <h1 className="text-foreground truncate text-sm font-medium">{title}</h1>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
          <Link href={BACK}>Cancelar</Link>
        </Button>
        {canSubmit && (
          <Button type="submit" form={FORM_ID} size="sm" disabled={pending}>
            {pending ? 'Guardando…' : 'Guardar cotización'}
          </Button>
        )}
      </div>
    </header>
  );
}

function CustomerCombobox({
  customers,
  value,
  invalid,
  onChange,
}: {
  customers: QuoteCustomerOption[];
  value: string;
  invalid: boolean;
  onChange: (customer: QuoteCustomerOption) => void;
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
          className="h-9 w-full justify-between px-3 font-normal"
        >
          <span className={cn('truncate', !selected && 'text-text-disabled')}>
            {selected ? selected.name : 'Busca por nombre, negocio o teléfono'}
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
                  value={`${c.name} ${c.businessName ?? ''} ${c.phone ?? ''} ${c.folio}`}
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
                    <span className="text-muted-foreground block truncate text-xs">
                      {c.typeName}
                      {c.businessName && ` · ${c.businessName}`}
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
