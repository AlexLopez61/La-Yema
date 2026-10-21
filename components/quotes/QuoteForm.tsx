'use client';

/**
 * M7 · La nota: una sola captura para cotizar y vender. Toda venta nace de una
 * cotización confirmada. Cliente · Productos · Entrega · Pago · Resumen, y en
 * «Pago» se decide: sin elegir cómo paga se guarda como cotización (no
 * descuenta inventario ni genera cobros); al elegir De contado · A crédito se
 * confirma la venta en el mismo paso (`confirm_note`: guarda la cotización y
 * la convierte en una sola transacción). Con `ventas.crear` pero
 * sin poder guardar cotizaciones, elegir cómo paga es obligatorio. También
 * edita (y confirma) una cotización guardada y duplica una (`?desde=`).
 * Desviación del molde, igual que Nueva compra: sin tiles de pasos, porque se
 * captura de una pasada.
 *
 * Productos por renglones (`NoteProducts`): buscador con existencia y precio
 * del cliente, columna de existencia y «Ver existencias» (`StockSheet`). Todo
 * sale de una bodega (las camionetas solo reparten lo vendido); la existencia
 * es aviso mientras sea cotización y la valida el servidor al confirmar.
 *
 * Cliente: se busca por negocio, encargado, folio o teléfono (como se escriba, o
 * sus últimos 4 dígitos); si no existe, alta rápida sin salir de la nota
 * (`QuickCustomerModal`, con `clientes.crear`). Debajo, su «Último pedido»
 * con «Repetir» y sus cotizaciones abiertas. A domicilio, la dirección sale de
 * su libreta (`AddressPicker`): la principal llega elegida y una nueva se
 * puede guardar.
 *
 * Precios: al elegir cliente o cambiar presentación/cantidad se consulta
 * `resolve_prices` (la única fuente del precio): el precio del cliente o, si no
 * tiene, el de lista, que se avisa en la línea. El precio solo se edita con
 * `ventas.cambiar_precio` y queda marcado «manual»; con `precios.editar` se
 * puede guardar como precio del cliente, que se graba después de guardar la
 * nota. Al guardar, el servidor vuelve a resolver. Totales en vivo con
 * `lib/finance/pricing`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  Boxes,
  Check,
  ChevronsUpDown,
  FileText,
  TriangleAlert,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { QuickCustomerModal, type QuickCustomer } from '@/components/customers/QuickCustomerModal';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { NoteProducts, type CatalogPrice } from '@/components/quotes/NoteProducts';
import { PendingCustomerQuotes } from '@/components/quotes/PendingCustomerQuotes';
import { StockSheet } from '@/components/quotes/StockSheet';
import {
  deliveryProblems,
  DeliveryFields,
  quoteDeliveryInput,
  type DeliveryDraft,
  type DeliveryErrors,
} from '@/components/sales/DeliveryFields';
import { LastOrderHint } from '@/components/sales/LastOrderHint';
import { SalePaymentFields, useSalePayment } from '@/components/sales/SalePayment';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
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
import { customerMatches, formatPhone, looksLikePhone } from '@/lib/customers/phone';
import { documentTotals } from '@/lib/finance/pricing';
import { formatCurrency, todayIsoEnMexico } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { resolvePricesAction, saveCustomerPricesAction } from '@/lib/pricing/actions';
import type { PresentationOption } from '@/lib/pricing/model';
import { saveQuoteAction } from '@/lib/quotes/actions';
import {
  EMPTY_QUOTE_LINE,
  type NoteDeliveryInitial,
  type QuoteFormValues,
} from '@/lib/quotes/formValues';
import { quoteSchema } from '@/lib/quotes/schemas';
import { confirmNoteAction } from '@/lib/sales/actions';
import { creditConfirmText, type CreditConfirm, type NoteCustomerCredit } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

export type { NoteCustomerCredit } from '@/lib/sales/model';

const FORM_ID = 'quote-form';
const BACK: Route = '/pedidos';

export type QuoteCustomerOption = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  typeName: string;
  address: string | null;
  mapsUrl: string | null;
  zoneName: string | null;
  /** URL firmada de su foto (0020); null = iniciales. */
  imageUrl: string | null;
};

/** Campos que devuelve el servidor y que viven fuera de react-hook-form. */
const DELIVERY_FIELD: Record<string, keyof DeliveryErrors> = {
  deliveryKind: 'deliveryKind',
  vehicleId: 'vehicleId',
  deliveryDate: 'deliveryDate',
  deliveryAddressId: 'deliveryAddress',
  deliveryZoneId: 'deliveryAddress',
  saveAddressLabel: 'deliveryAddress',
  address: 'deliveryAddress',
  deliveryReferences: 'deliveryAddress',
  location: 'deliveryAddress',
};
const FORM_FIELDS = [
  'customerId',
  'date',
  'validUntil',
  'globalDiscount',
  'notes',
  'lines',
] as const;

export function QuoteForm({
  quote,
  customers,
  presentations,
  canChangePrice,
  initialValues,
  initialDelivery = null,
  back = BACK,
  noteOptions,
  zones = [],
  customerTypes = [],
}: {
  /** null = nota nueva (o duplicado). */
  quote: { id: string; folio: string } | null;
  /** Clientes activos (más el de la cotización que se edita). */
  customers: QuoteCustomerOption[];
  /** Zonas activas: direcciones nuevas y alta rápida de cliente. */
  zones?: { id: string; name: string }[];
  /** Tipos de cliente activos para el alta rápida. */
  customerTypes?: { id: string; name: string }[];
  /** Catálogo; al editar, también lo que la cotización lleva y ya salió de él (`retired`). */
  presentations: PresentationOption[];
  canChangePrice: boolean;
  initialValues: QuoteFormValues;
  /** Entrega de la cotización que se edita o duplica. */
  initialDelivery?: NoteDeliveryInitial | null;
  back?: Route;
  noteOptions: {
    /** Guardar como cotización: `cotizaciones.crear` (nueva) o `.editar` (guardada). */
    canSaveQuote: boolean;
    /** Confirmar la venta: `ventas.crear`. */
    canSell: boolean;
    canSeeQuotes: boolean;
    canEditQuotes: boolean;
    /** Almacenes activos. */
    warehouses: WarehouseRow[];
    defaultWarehouseId: string | null;
    canExceedCredit: boolean;
    /** customerId → crédito. */
    credit: Record<string, NoteCustomerCredit>;
    /** productId → almacénId → existencia en unidad base (vacío sin `inventario.ver`). */
    stock: Record<string, Record<string, number>>;
    /** productId → mínimo capturado: «Bajo mínimo» en «Ver existencias». */
    minStock: Record<string, number>;
  };
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const { canSaveQuote, canSell, canExceedCredit } = noteOptions;
  const canCreateCustomer = permissions.has('clientes.crear') && customerTypes.length > 0;
  const canEditAddresses = permissions.has('clientes.editar') || permissions.has('ventas.crear');
  const canSavePrice = permissions.has('precios.editar');
  const [today] = React.useState(todayIsoEnMexico);
  const [extraCustomers, setExtraCustomers] = React.useState<QuoteCustomerOption[]>([]);
  const allCustomers = React.useMemo(
    () => [...customers, ...extraCustomers],
    [customers, extraCustomers],
  );
  const [quickCustomer, setQuickCustomer] = React.useState<{ name: string; phone: string } | null>(
    null,
  );
  // Origen y entrega viven fuera de react-hook-form.
  const bodegas = noteOptions.warehouses.filter((w) => w.kind === 'bodega');
  const vehicles = noteOptions.warehouses.filter((w) => w.kind === 'vehiculo');
  const [warehouseId, setWarehouseId] = React.useState(() => {
    const mine = bodegas.find((w) => w.id === noteOptions.defaultWarehouseId);
    return mine?.id ?? bodegas[0]?.id ?? '';
  });
  const [warehouseError, setWarehouseError] = React.useState<string | undefined>();
  const [delivery, setDelivery] = React.useState<DeliveryDraft>(() => ({
    kind: initialDelivery?.kind ?? '',
    vehicleId:
      vehicles.find((w) => w.id === initialDelivery?.vehicleId)?.id ??
      vehicles.find((w) => w.id === noteOptions.defaultWarehouseId)?.id ??
      (vehicles.length === 1 ? vehicles[0]!.id : ''),
    date: initialDelivery?.date ?? today,
    address: null,
  }));
  const [deliveryErrors, setDeliveryErrors] = React.useState<DeliveryErrors>({});
  const [catalogPrices, setCatalogPrices] = React.useState<Record<string, CatalogPrice>>({});
  // Lo que salió del catálogo solo llega en una cotización que ya lo llevaba:
  // su renglón se conserva, pero no se ofrece.
  const catalog = React.useMemo(() => presentations.filter((p) => !p.retired), [presentations]);
  const [stockOpen, setStockOpen] = React.useState(false);
  const [creditConfirm, setCreditConfirm] = React.useState<{
    confirm: CreditConfirm;
    values: QuoteFormValues;
  } | null>(null);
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
    clearErrors,
    formState: { errors },
  } = useForm<QuoteFormValues>({
    resolver: zodResolver(quoteSchema) as unknown as Resolver<QuoteFormValues>,
    defaultValues: initialValues,
  });
  const { append, remove, replace } = useFieldArray({ control, name: 'lines' });

  const customerId = useWatch({ control, name: 'customerId' });
  const lines = useWatch({ control, name: 'lines' });
  const globalDiscount = useWatch({ control, name: 'globalDiscount' });
  const quoteDate = useWatch({ control, name: 'date' });
  const customer = allCustomers.find((c) => c.id === customerId);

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

  // Precio de cada presentación para este cliente (cantidad 1), para el catálogo.
  const catalogRef = React.useRef(0);
  React.useEffect(() => {
    const request = ++catalogRef.current;
    void resolvePricesAction(
      customerId || null,
      catalog.map((p) => ({ presentationId: p.id, qty: 1 })),
    ).then((res) => {
      if (request !== catalogRef.current || !res.ok) return;
      setCatalogPrices(
        Object.fromEntries(
          res.data.map((r) => [r.presentationId, { price: r.price, source: r.source }]),
        ),
      );
    });
  }, [customerId, catalog]);

  function selectPresentation(index: number, presentationId: string) {
    setValue(`lines.${index}.presentationId`, presentationId, { shouldValidate: true });
    setValue(`lines.${index}.manual`, false);
    setValue(`lines.${index}.savePrice`, false);
    setValue(`lines.${index}.unitPrice`, '');
    setValue(`lines.${index}.autoPrice`, '');
    setValue(`lines.${index}.autoSource`, '');
    clearErrors('lines');
  }

  /**
   * «Ver existencias»: la pastilla de una presentación la agrega a la nota. Si
   * ya va en un renglón le suma 1, y si hay un renglón vacío lo aprovecha en
   * vez de dejar el hueco.
   */
  function addFromStock(presentationId: string) {
    const current = getValues('lines');
    const index = current.findIndex((l) => l.presentationId === presentationId);
    if (index >= 0) {
      const qty = Number(current[index]!.qty);
      const next = (Number.isFinite(qty) && qty > 0 ? qty : 0) + 1;
      setValue(`lines.${index}.qty`, String(next), { shouldValidate: true });
    } else {
      const empty = current.findIndex((l) => !l.presentationId);
      if (empty >= 0) {
        selectPresentation(empty, presentationId);
        setValue(`lines.${empty}.qty`, '1', { shouldValidate: true });
      } else {
        append({ ...EMPTY_QUOTE_LINE, presentationId, qty: '1' });
      }
    }
    clearErrors('lines');
  }

  /** «Repetir»: suma a la nota lo del último pedido que todavía no lleva. */
  function repeatOrder(items: { presentationId: string; qty: number }[]) {
    const current = getValues('lines').filter((l) => l.presentationId);
    const added = items
      .filter((i) => !current.some((c) => c.presentationId === i.presentationId))
      .map((i) => ({ ...EMPTY_QUOTE_LINE, presentationId: i.presentationId, qty: String(i.qty) }));
    replace([...current, ...added]);
    clearErrors('lines');
    toast.success(
      added.length > 0
        ? 'Se cargó el último pedido; los precios son los de hoy'
        : 'La nota ya lleva todo lo del último pedido',
    );
  }

  function onQuickCustomerCreated(created: QuickCustomer) {
    const option: QuoteCustomerOption = {
      id: created.id,
      folio: created.folio,
      name: created.name,
      contactName: null,
      phone: created.phone,
      typeName: created.typeName,
      address: created.address,
      imageUrl: null,
      mapsUrl: null,
      zoneName: created.zoneName,
    };
    setExtraCustomers((prev) => [...prev, option]);
    onCustomerChange(option);
    setQuickCustomer(null);
  }

  function onCustomerChange(next: QuoteCustomerOption) {
    setValue('customerId', next.id, { shouldValidate: true });
    // La dirección de entrega es del cliente: `AddressPicker` vuelve a elegir.
    setDelivery((d) => ({ ...d, address: null }));
  }

  function onPriceInput(index: number, value: string) {
    const auto = getValues(`lines.${index}.autoPrice`);
    setValue(`lines.${index}.unitPrice`, value);
    setValue(`lines.${index}.manual`, value !== '' && Number(value) !== Number(auto));
  }

  function resetPrice(index: number) {
    setValue(`lines.${index}.unitPrice`, getValues(`lines.${index}.autoPrice`));
    setValue(`lines.${index}.manual`, false);
    setValue(`lines.${index}.savePrice`, false);
  }

  /**
   * Los precios manuales marcados «Guardar para este cliente». Va después de
   * guardar la nota: si falla, la nota ya quedó y solo se avisa.
   */
  async function saveMarkedPrices(forCustomerId: string) {
    if (!canSavePrice || !forCustomerId) return;
    const marked = getValues('lines').filter(
      (l) => l.presentationId && l.manual && l.savePrice && Number(l.unitPrice) > 0,
    );
    if (marked.length === 0) return;
    const res = await saveCustomerPricesAction({
      customerId: forCustomerId,
      prices: marked.map((l) => ({ presentationId: l.presentationId, price: Number(l.unitPrice) })),
    });
    if (!res.ok) {
      toast.error(`La nota se guardó, pero no el precio del cliente: ${res.error}`);
    } else if (res.data.changed > 0) {
      toast.success(
        res.data.changed === 1
          ? 'Se guardó 1 precio para este cliente'
          : `Se guardaron ${res.data.changed} precios para este cliente`,
      );
    }
  }

  const numericLines = (lines ?? []).map((l) => ({
    qty: Number(l.qty),
    unitPrice: Number(l.unitPrice),
    lineDiscountPct: Number(l.lineDiscountPct),
  }));
  const totals = documentTotals(numericLines, Number(globalDiscount));

  // --- Existencia, crédito y pago en vivo -------------------------------------
  const stock = noteOptions.stock;
  const hasStockInfo = Object.keys(stock).length > 0;
  const warehouse = bodegas.find((w) => w.id === warehouseId);
  const originStock =
    hasStockInfo && warehouse
      ? {
          originName: warehouse.name,
          byProduct: Object.fromEntries(
            Object.entries(stock).map(([productId, byWh]) => [productId, byWh[warehouse.id] ?? 0]),
          ),
        }
      : null;

  const credit = customerId ? noteOptions.credit[customerId] : undefined;
  const payment = useSalePayment({
    total: totals.total,
    today,
    credit,
    canExceedCredit,
    toDeliver: delivery.kind === 'domicilio',
  });
  // Elegir cómo paga confirma la venta; sin poder cotizar, siempre se confirma.
  const confirming = canSell && (payment.payMode !== '' || !canSaveQuote);

  /** Envío inválido: lleva al primer campo con error (en el celular queda fuera de pantalla). */
  function scrollToError() {
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  function onInvalid() {
    if (confirming) {
      setDeliveryErrors(deliveryProblems(delivery, today, true));
      payment.validate();
    }
    scrollToError();
  }

  function changeDelivery(patch: Partial<DeliveryDraft>, clear: keyof DeliveryErrors) {
    setDelivery((d) => ({ ...d, ...patch }));
    setDeliveryErrors((e) => ({ ...e, [clear]: undefined }));
  }

  /** Reparte los errores del servidor entre el formulario, la entrega y el pago. */
  function showServerErrors(fieldErrors: Record<string, string> = {}) {
    for (const field of FORM_FIELDS) {
      if (fieldErrors[field]) setError(field, { message: fieldErrors[field] });
    }
    const next: DeliveryErrors = {};
    for (const [field, key] of Object.entries(DELIVERY_FIELD)) {
      if (fieldErrors[field] && !next[key]) next[key] = fieldErrors[field];
    }
    setDeliveryErrors(next);
    setWarehouseError(fieldErrors.warehouseId);
    payment.setServerErrors(fieldErrors);
  }

  /** La nota en el formato de `saveQuoteAction` / `confirmNoteAction`. */
  function noteInput(values: QuoteFormValues) {
    // `values` ya pasó por Zod (sin los campos auxiliares): los manuales salen del estado vivo.
    const live = getValues('lines');
    return {
      id: quote?.id ?? null,
      customerId: values.customerId,
      date: values.date,
      validUntil: values.validUntil,
      proposedPayment: values.proposedPayment,
      globalDiscount: values.globalDiscount,
      notes: values.notes,
      ...quoteDeliveryInput(delivery),
      lines: values.lines.map((l, index) => ({
        presentationId: l.presentationId,
        qty: l.qty,
        lineDiscountPct: l.lineDiscountPct,
        unitPrice: live[index]?.manual ? live[index]!.unitPrice : undefined,
      })),
    };
  }

  async function submitConfirm(values: QuoteFormValues, allowOverCredit = false) {
    setPending(true);
    setAlert({ status: 'success' });
    let res;
    try {
      res = await confirmNoteAction({
        ...noteInput(values),
        warehouseId,
        ...payment.toInput(),
        allowOverCredit,
      });
    } catch {
      setPending(false);
      setCreditConfirm(null);
      setAlert({
        status: 'error',
        message:
          'No se pudo confirmar el resultado. Revisa Ventas antes de volver a confirmar la nota.',
      });
      return;
    }
    if (!res.ok) {
      setPending(false);
      setCreditConfirm(null);
      showServerErrors(res.fieldErrors);
      setAlert({ status: 'error', message: res.error });
      scrollToError();
      return;
    }
    if (res.data.status === 'confirm_credit') {
      setPending(false);
      setCreditConfirm({ confirm: res.data, values });
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `Venta ${res.data.folio} registrada · ${formatCurrency(res.data.balance)} por cobrar`
        : `Venta ${res.data.folio} cobrada por ${formatCurrency(res.data.total)}`,
    );
    await saveMarkedPrices(values.customerId);
    router.push(`/pedidos?ver=${res.data.id}` as Route);
  }

  async function submitQuote(values: QuoteFormValues) {
    setPending(true);
    setAlert({ status: 'success' });
    const res = await saveQuoteAction(noteInput(values));
    if (!res.ok) {
      setPending(false);
      showServerErrors(res.fieldErrors);
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      scrollToError();
      return;
    }
    toast.success(
      quote
        ? `Cotización ${res.data.folio} actualizada`
        : `Cotización ${res.data.folio} guardada por ${formatCurrency(res.data.total)}`,
    );
    await saveMarkedPrices(values.customerId);
    router.push(`/pedidos?ver=${res.data.id}` as Route);
  }

  async function submit(values: QuoteFormValues) {
    if (pending) return;
    const problems = deliveryProblems(delivery, today, confirming);
    const payOk = confirming ? payment.validate() : true;
    const noOrigin = confirming && !warehouseId;
    setDeliveryErrors(problems);
    setWarehouseError(noOrigin ? 'No hay una bodega activa de donde vender' : undefined);
    if (Object.keys(problems).length > 0 || !payOk || noOrigin) {
      scrollToError();
      return;
    }
    if (confirming) await submitConfirm(values);
    else if (canSaveQuote) await submitQuote(values);
  }

  const title = quote ? `Editar ${quote.folio}` : 'Nueva nota';
  const quoteLabel = quote ? 'Guardar cambios' : 'Guardar cotización';
  const submitLabel = confirming ? payment.label.long : quoteLabel;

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
        <Topbar
          title={title}
          back={back}
          submitLabel={submitLabel}
          pending={false}
          canSubmit={false}
        />
        <main className="mx-auto w-full max-w-[960px] px-6 pt-10 pb-24">
          <EmptyState
            icon={<FileText size={24} strokeWidth={1.5} />}
            title={`No hay ${missing.what}`}
            description="Para capturar una nota necesitas al menos un cliente y un producto con presentación."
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

  const linesError = errors.lines?.root?.message ?? errors.lines?.message;
  const validityField = (
    <Field
      label="Válida hasta"
      htmlFor="quote-valid-until"
      required
      error={errors.validUntil?.message}
      className="sm:max-w-60"
    >
      <Controller
        control={control}
        name="validUntil"
        render={({ field }) => (
          <DatePicker
            id="quote-valid-until"
            ref={field.ref}
            value={field.value}
            min={quoteDate}
            onChange={field.onChange}
            onBlur={field.onBlur}
            aria-invalid={Boolean(errors.validUntil)}
          />
        )}
      />
    </Field>
  );

  return (
    <>
      <Topbar
        title={title}
        back={back}
        submitLabel={confirming ? payment.label.short : quoteLabel}
        pending={pending || resolving}
        canSubmit
      />

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-8 pb-24 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10">
        <form
          id={FORM_ID}
          onSubmit={handleSubmit(submit, onInvalid)}
          className="space-y-6"
          noValidate
        >
          <SettingsCard
            title="Cliente"
            description="Cada cliente tiene su precio; lo que no tenga lo paga a precio de lista."
          >
            <Field label="Cliente" required error={errors.customerId?.message}>
              <CustomerCombobox
                customers={allCustomers}
                value={customerId}
                invalid={Boolean(errors.customerId)}
                onChange={onCustomerChange}
                onCreate={canCreateCustomer ? setQuickCustomer : undefined}
              />
              {customer && (
                <p className="text-muted-foreground mt-1.5 text-xs tabular-nums">
                  {customer.typeName}
                  {customer.phone && ` · ${formatPhone(customer.phone)}`}
                  {customer.zoneName && ` · zona ${customer.zoneName}`}
                </p>
              )}
            </Field>
            {customerId && !quote && (
              <LastOrderHint
                key={`last-order:${customerId}`}
                customerId={customerId}
                availableIds={new Set(catalog.map((p) => p.id))}
                onRepeat={repeatOrder}
              />
            )}
            {canSell && credit && credit.overdue > 0 && (
              <div
                role="alert"
                className="border-warning/40 bg-warning-subtle text-warning-text flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm"
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                <p className="tabular-nums">
                  Tiene {formatCurrency(credit.overdue)} atrasados ({credit.overdueDays}{' '}
                  {credit.overdueDays === 1 ? 'día' : 'días'}).{' '}
                  {canExceedCredit
                    ? 'Si le dejas saldo tendrás que confirmarlo.'
                    : 'Solo se le puede vender cobrando en el momento.'}
                </p>
              </div>
            )}
            {noteOptions.canSeeQuotes && customerId && !quote && (
              <PendingCustomerQuotes
                key={`pending-quotes:${customerId}`}
                customerId={customerId}
                warehouses={noteOptions.warehouses}
                defaultWarehouseId={noteOptions.defaultWarehouseId}
                canSell={canSell}
                canEdit={noteOptions.canEditQuotes}
                credit={credit}
                canExceedCredit={canExceedCredit}
                zones={zones}
              />
            )}
          </SettingsCard>

          <SettingsCard
            title="Productos"
            description={
              warehouse
                ? `Sale de ${warehouse.name}. El precio es el del cliente o, si no tiene, el de lista.`
                : canSell
                  ? 'No hay una bodega activa de donde vender.'
                  : 'El precio es el del cliente o, si no tiene, el de lista.'
            }
            footer={
              linesError ? (
                <span className="text-destructive" role="alert">
                  {linesError}
                </span>
              ) : warehouseError ? (
                <span className="text-destructive" role="alert">
                  {warehouseError}
                </span>
              ) : resolving ? (
                'Calculando precios…'
              ) : (
                `${(lines ?? []).length} ${(lines ?? []).length === 1 ? 'renglón' : 'renglones'}`
              )
            }
            footerAction={
              originStock || bodegas.length > 1 ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {bodegas.length > 1 && (
                    <Select
                      value={warehouseId}
                      onValueChange={(v) => {
                        setWarehouseId(v);
                        setWarehouseError(undefined);
                      }}
                    >
                      <SelectTrigger className="h-8 w-44" aria-label="Bodega de origen">
                        <SelectValue placeholder="Bodega" />
                      </SelectTrigger>
                      <SelectContent>
                        {bodegas.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            Sale de {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {originStock && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setStockOpen(true)}
                    >
                      <Boxes className="size-3.5" strokeWidth={1.5} />
                      Ver existencias
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          >
            <NoteProducts
              presentations={presentations}
              lines={lines ?? []}
              lineErrors={(lines ?? []).map((_, i) => errors.lines?.[i])}
              catalogPrices={catalogPrices}
              canChangePrice={canChangePrice}
              hasCustomer={Boolean(customerId)}
              canSavePrice={canSavePrice}
              stock={originStock}
              onSelect={selectPresentation}
              onAddRow={() => append(EMPTY_QUOTE_LINE)}
              onQty={(index, qty) => setValue(`lines.${index}.qty`, qty, { shouldValidate: true })}
              onRemove={(index) => remove(index)}
              onPriceInput={onPriceInput}
              onResetPrice={resetPrice}
              onDiscount={(index, value) => setValue(`lines.${index}.lineDiscountPct`, value)}
              onSavePrice={(index, save) => setValue(`lines.${index}.savePrice`, save)}
            />
          </SettingsCard>

          <SettingsCard
            title="Entrega"
            badge={confirming ? undefined : 'Opcional'}
            description="Todo sale de la bodega al vender; la camioneta solo reparte lo vendido."
          >
            <DeliveryFields
              draft={delivery}
              onChange={changeDelivery}
              errors={deliveryErrors}
              required={confirming}
              vehicles={vehicles}
              today={today}
              customerId={customerId}
              zones={zones}
              canEditAddresses={canEditAddresses}
              initialAddress={
                initialDelivery?.address
                  ? { customerId: initialDelivery.customerId, address: initialDelivery.address }
                  : null
              }
            />
          </SettingsCard>

          {canSell ? (
            <SettingsCard
              title="Pago"
              description={
                canSaveQuote
                  ? 'Elige cómo paga para confirmar la venta. Si todavía no decide, no elijas nada y se guarda como cotización.'
                  : 'Elige cómo paga el cliente: nada viene marcado de antemano.'
              }
              footerAction={
                canSaveQuote && payment.payMode ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={payment.clear}
                  >
                    Mejor guardarla como cotización
                  </Button>
                ) : undefined
              }
            >
              <SalePaymentFields payment={payment} required={!canSaveQuote} />
              {canSaveQuote && !payment.payMode && (
                <div className="space-y-3 rounded-lg border px-3.5 py-3">
                  <p className="text-text-secondary flex items-start gap-2.5 text-sm">
                    <FileText className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                    <span>
                      Sin elegir, se guarda como cotización: no descuenta inventario ni genera
                      cobros, y la puedes compartir por link o PDF.
                    </span>
                  </p>
                  {validityField}
                </div>
              )}
            </SettingsCard>
          ) : (
            <SettingsCard
              title="Vigencia"
              description="Se guarda como cotización para que el cliente decida; no descuenta inventario ni genera cobros."
            >
              {validityField}
            </SettingsCard>
          )}

          <SettingsCard
            title="Resumen"
            description="Descuento global en pesos y observaciones que verá el cliente."
            footer={
              confirming
                ? 'Al confirmar se descuenta de la bodega: revisa cuánto se cobra hoy y cuánto queda por cobrar.'
                : 'El total se guarda en la base y es el mismo en pantalla, PDF y página pública.'
            }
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
                  <dd className="text-foreground font-semibold tabular-nums">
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
                {confirming && payment.payMode && (
                  <>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Se cobra hoy</dt>
                      <dd className="text-foreground font-semibold tabular-nums">
                        {formatCurrency(payment.chargedNow)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Queda por cobrar</dt>
                      <dd className="text-foreground font-semibold tabular-nums">
                        {formatCurrency(payment.owed)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </div>
          </SettingsCard>

          <ActionErrorAlert state={alert} />
          <div className="flex justify-end">
            <Button type="submit" disabled={pending || resolving}>
              {pending ? (confirming ? 'Registrando…' : 'Guardando…') : submitLabel}
            </Button>
          </div>
        </form>
      </main>
      {originStock && (
        <StockSheet
          open={stockOpen}
          onOpenChange={setStockOpen}
          originId={warehouseId}
          originName={originStock.originName}
          presentations={presentations}
          stock={stock}
          warehouses={bodegas}
          minStock={noteOptions.minStock}
          catalogPrices={catalogPrices}
          inNote={(lines ?? []).reduce<Record<string, number>>((acc, l) => {
            const qty = Number(l.qty);
            if (l.presentationId && qty > 0)
              acc[l.presentationId] = (acc[l.presentationId] ?? 0) + qty;
            return acc;
          }, {})}
          onAdd={addFromStock}
        />
      )}
      <QuickCustomerModal
        initial={quickCustomer}
        customers={allCustomers}
        customerTypes={customerTypes}
        zones={zones}
        onOpenChange={(o) => {
          if (!o) setQuickCustomer(null);
        }}
        onCreated={onQuickCustomerCreated}
        onUseExisting={(id) => {
          const existing = allCustomers.find((c) => c.id === id);
          if (existing) onCustomerChange(existing);
          setQuickCustomer(null);
        }}
      />
      <ConfirmActionModal
        open={creditConfirm !== null}
        icon={TriangleAlert}
        tone="brand"
        title="¿Registrar la venta de todos modos?"
        description={creditConfirm ? creditConfirmText(creditConfirm.confirm) : undefined}
        confirmLabel="Sí, registrar la venta"
        busyLabel="Registrando…"
        busy={pending}
        onOpenChange={(o) => {
          if (!o && !pending) setCreditConfirm(null);
        }}
        onConfirm={async () => {
          if (creditConfirm) await submitConfirm(creditConfirm.values, true);
        }}
      />
    </>
  );
}

function Topbar({
  title,
  pending,
  canSubmit,
  back = BACK,
  submitLabel = 'Guardar cotización',
}: {
  title: string;
  pending: boolean;
  canSubmit: boolean;
  back?: Route;
  submitLabel?: string;
}) {
  return (
    <header className="bg-background sticky top-0 z-20 grid h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b px-3 sm:px-4">
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href={back}>
            <ArrowLeft className="size-3.5" strokeWidth={1.5} />
            Volver
          </Link>
        </Button>
      </div>
      <h1 className="text-foreground truncate text-center text-sm font-semibold">{title}</h1>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
          <Link href={back}>Cancelar</Link>
        </Button>
        {canSubmit && (
          <Button type="submit" form={FORM_ID} size="sm" disabled={pending}>
            {pending ? 'Espera…' : submitLabel}
          </Button>
        )}
      </div>
    </header>
  );
}

const CUSTOMER_RESULTS = 50;

/**
 * Buscador de clientes por negocio, encargado, folio o teléfono (cualquier
 * formato o los últimos 4 dígitos). Sin resultados, y con `onCreate`, ofrece
 * dar de alta al cliente con lo escrito.
 */
function CustomerCombobox({
  customers,
  value,
  invalid,
  onChange,
  onCreate,
}: {
  customers: QuoteCustomerOption[];
  value: string;
  invalid: boolean;
  onChange: (customer: QuoteCustomerOption) => void;
  onCreate?: (initial: { name: string; phone: string }) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const selected = customers.find((c) => c.id === value);
  const byPhone = looksLikePhone(query);
  const matches = customers.filter((c) => customerMatches(query, c));
  const shown = matches.slice(0, CUSTOMER_RESULTS);

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery('');
      }}
    >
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
          <span
            className={cn('flex min-w-0 items-center gap-2', !selected && 'text-text-disabled')}
          >
            {selected && (
              <Avatar name={selected.name} src={selected.imageUrl ?? undefined} size={20} square />
            )}
            <span className="truncate">
              {selected ? selected.name : 'Busca por negocio o teléfono'}
            </span>
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.5} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Negocio, encargado o teléfono…"
          />
          <CommandList className="max-h-80">
            {shown.length === 0 && !onCreate && (
              <CommandEmpty>
                {byPhone ? 'Ningún cliente con ese teléfono.' : 'Sin clientes con ese nombre.'}
              </CommandEmpty>
            )}
            {shown.length > 0 && (
              <CommandGroup>
                {shown.map((c) => (
                  <CommandItem
                    key={c.id}
                    value={c.id}
                    onSelect={() => {
                      onChange(c);
                      setOpen(false);
                      setQuery('');
                    }}
                  >
                    <Check
                      className={cn('size-4', c.id === value ? 'opacity-100' : 'opacity-0')}
                      strokeWidth={1.5}
                    />
                    <Avatar name={c.name} src={c.imageUrl ?? undefined} size={28} square />
                    <span className="min-w-0">
                      <span className="block truncate">{c.name}</span>
                      <span className="text-muted-foreground block truncate text-xs tabular-nums">
                        {[
                          c.phone ? formatPhone(c.phone) : null,
                          c.contactName,
                          c.zoneName ? `zona ${c.zoneName}` : null,
                          c.typeName,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </CommandItem>
                ))}
                {matches.length > shown.length && (
                  <p className="text-muted-foreground px-2 py-1.5 text-xs">
                    Y {matches.length - shown.length} más: sigue escribiendo para acotar.
                  </p>
                )}
              </CommandGroup>
            )}
            {onCreate && query.trim() && (
              <CommandGroup heading={shown.length === 0 ? 'Sin resultados' : undefined}>
                <CommandItem
                  value="crear-cliente"
                  onSelect={() => {
                    onCreate(
                      byPhone
                        ? { name: '', phone: query.trim() }
                        : { name: query.trim(), phone: '' },
                    );
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <UserPlus className="size-4" strokeWidth={1.5} />
                  {byPhone
                    ? `Crear cliente con el ${formatPhone(query) || query.trim()}`
                    : `Crear cliente «${query.trim()}»`}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
