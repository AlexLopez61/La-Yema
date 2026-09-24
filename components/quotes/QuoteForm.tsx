'use client';

/**
 * M7 · Nota compartida para nuevas cotizaciones y ventas; también permite
 * editar y duplicar cotizaciones. Topbar sticky y `SettingsCard`s apiladas.
 * Cotización: Cliente y condiciones · Productos · Entrega · Resumen. Venta
 * directa (sin cotización intermedia): Cliente y entrega · Productos · Pago ·
 * Resumen, y se registra desde la nota, sin checkout aparte. Desviación del
 * molde, igual que Nueva compra: sin tiles de pasos, porque se captura de una
 * pasada.
 *
 * Productos por renglones (`NoteProducts`): buscador con existencia y precio
 * del cliente, columna de existencia y «Ver existencias» (`StockSheet`).
 *
 * Cliente: se busca por nombre, negocio, folio o teléfono (como se escriba, o
 * sus últimos 4 dígitos); si no existe, alta rápida sin salir de la nota
 * (`QuickCustomerModal`, con `clientes.crear`). Debajo, su «Último pedido»
 * con «Repetir». A domicilio, la dirección sale de su libreta
 * (`AddressPicker`): la principal llega elegida y una nueva se puede guardar.
 *
 * Venta: sale siempre de una bodega (las camionetas solo reparten lo vendido)
 * y el catálogo dice cuánto hay y cuánto quedará (con `inventario.ver`; si
 * no, valida el servidor). «Entrega» (se la lleva | a domicilio con camioneta,
 * fecha y dirección) y «Pago» (ya pagó | pago pendiente | en fechas) son
 * obligatorios y sin opción preseleccionada, y el botón nombra lo que pasa con
 * el dinero para que una venta no se registre como pagada por descuido.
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
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldErrors,
  type Resolver,
  type UseFormRegister,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  Boxes,
  Check,
  ChevronsUpDown,
  FileText,
  HandCoins,
  TriangleAlert,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { AddressPicker, type DeliveryAddressValue } from '@/components/customers/AddressPicker';
import { QuickCustomerModal, type QuickCustomer } from '@/components/customers/QuickCustomerModal';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { NoteProducts, type CatalogPrice } from '@/components/quotes/NoteProducts';
import { PendingCustomerQuotes } from '@/components/quotes/PendingCustomerQuotes';
import { StockSheet } from '@/components/quotes/StockSheet';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  plusDays,
  resolveSchedule,
  ScheduleEditor,
  scheduleProblem,
} from '@/components/sales/ScheduleEditor';
import { LastOrderHint } from '@/components/sales/LastOrderHint';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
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
import { PRICE_TIER_LABEL, type PriceTier } from '@/lib/catalogs/catalogs';
import { customerMatches, formatPhone, looksLikePhone } from '@/lib/customers/phone';
import {
  MONEY_METHOD_LABEL,
  MONEY_METHODS,
  roundMoney,
  type MoneyMethod,
} from '@/lib/finance/money';
import { documentTotals } from '@/lib/finance/pricing';
import { formatCurrency } from '@/lib/i18n/formatters';
import { resolvePricesAction } from '@/lib/pricing/actions';
import type { PresentationOption } from '@/lib/pricing/model';
import { saveQuoteAction } from '@/lib/quotes/actions';
import { EMPTY_QUOTE_LINE, type QuoteFormValues } from '@/lib/quotes/formValues';
import { SALE_PAYMENT_METHOD_LABEL, SALE_PAYMENT_METHODS } from '@/lib/quotes/model';
import { quoteSchema } from '@/lib/quotes/schemas';
import type { WarehouseRow } from '@/lib/inventory/model';
import { registerSaleAction } from '@/lib/sales/actions';
import { creditConfirmText, type CreditConfirm, type ScheduleDraftRow } from '@/lib/sales/model';
import { saleNoteSchema } from '@/lib/sales/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'quote-form';
const BACK: Route = '/cotizaciones';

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
  zoneName: string | null;
};

/** Crédito del cliente para vender desde la nota (`customer_balances`). */
export type NoteCustomerCredit = {
  limit: number;
  days: number;
  balance: number;
  /** Lo que ya debía estar pagado y no lo está. */
  overdue: number;
  /** Días del atraso más viejo. */
  overdueDays: number;
};

/** Ya pagó (contado) · pago pendiente (uno, hoy, sin registrar) · en fechas (plan). */
type SalePayMode = 'contado' | 'pendiente' | 'plazos';
type SaleFieldErrors = Partial<
  Record<
    | 'warehouseId'
    | 'payMode'
    | 'paymentMethod'
    | 'initialPayment'
    | 'initialPaymentMethod'
    | 'schedule'
    | 'deliveryKind'
    | 'vehicleId'
    | 'deliveryDate'
    | 'deliveryAddress',
    string
  >
>;

export function QuoteForm({
  quote,
  customers,
  presentations,
  canChangePrice,
  initialValues,
  noteOptions,
  zones = [],
  customerTypes = [],
}: {
  /** null = alta (o duplicado). */
  quote: { id: string; folio: string } | null;
  /** Clientes activos (más el de la cotización que se edita). */
  customers: QuoteCustomerOption[];
  /** Zonas activas: direcciones nuevas y alta rápida de cliente. */
  zones?: { id: string; name: string }[];
  /** Tipos de cliente activos para el alta rápida. */
  customerTypes?: { id: string; name: string; priceTier: PriceTier }[];
  presentations: PresentationOption[];
  canChangePrice: boolean;
  initialValues: QuoteFormValues;
  /** New quotes and direct sales share this note; existing quotes retain their identity. */
  noteOptions?: {
    initialMode: 'quote' | 'sale';
    canSaveQuote: boolean;
    canSell: boolean;
    canSeeQuotes: boolean;
    canConvert: boolean;
    canEditQuotes: boolean;
    warehouses: WarehouseRow[];
    defaultWarehouseId: string | null;
    canExceedCredit?: boolean;
    /** customerId → crédito. */
    credit?: Record<string, NoteCustomerCredit>;
    /** productId → almacénId → existencia en unidad base (vacío sin `inventario.ver`). */
    stock?: Record<string, Record<string, number>>;
  };
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const canCreateCustomer = permissions.has('clientes.crear') && customerTypes.length > 0;
  const canEditAddresses = permissions.has('clientes.editar') || permissions.has('ventas.crear');
  const [extraCustomers, setExtraCustomers] = React.useState<QuoteCustomerOption[]>([]);
  const allCustomers = React.useMemo(
    () => [...customers, ...extraCustomers],
    [customers, extraCustomers],
  );
  const [quickCustomer, setQuickCustomer] = React.useState<{ name: string; phone: string } | null>(
    null,
  );
  const [deliveryAddress, setDeliveryAddress] = React.useState<DeliveryAddressValue | null>(null);
  const [mode, setMode] = React.useState(noteOptions?.initialMode ?? 'quote');
  const isSale = !quote && mode === 'sale';
  // Venta directa: origen, entrega y pago viven fuera de react-hook-form (no aplican a cotizaciones).
  const bodegas = (noteOptions?.warehouses ?? []).filter((w) => w.kind === 'bodega');
  const vehicles = (noteOptions?.warehouses ?? []).filter((w) => w.kind === 'vehiculo');
  const [warehouseId, setWarehouseId] = React.useState(() => {
    const mine = bodegas.find((w) => w.id === noteOptions?.defaultWarehouseId);
    return mine?.id ?? bodegas[0]?.id ?? '';
  });
  const [deliveryKind, setDeliveryKind] = React.useState<'mostrador' | 'domicilio' | ''>('');
  const [vehicleId, setVehicleId] = React.useState(() => {
    const mine = vehicles.find((w) => w.id === noteOptions?.defaultWarehouseId);
    return mine?.id ?? (vehicles.length === 1 ? vehicles[0]!.id : '');
  });
  const [deliveryDate, setDeliveryDate] = React.useState(initialValues.date);
  const [catalogPrices, setCatalogPrices] = React.useState<Record<string, CatalogPrice>>({});
  const [stockOpen, setStockOpen] = React.useState(false);
  const [payMode, setPayMode] = React.useState<SalePayMode | ''>('');
  const [cashMethod, setCashMethod] = React.useState<MoneyMethod | ''>('');
  const [initialPayment, setInitialPayment] = React.useState('');
  const [initialMethod, setInitialMethod] = React.useState<MoneyMethod | ''>('');
  const [scheduleRows, setScheduleRows] = React.useState<ScheduleDraftRow[]>([]);
  const [saleErrors, setSaleErrors] = React.useState<SaleFieldErrors>({});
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
    resolver: zodResolver(
      isSale ? saleNoteSchema : quoteSchema,
    ) as unknown as Resolver<QuoteFormValues>,
    defaultValues: initialValues,
  });
  const { append, remove, replace } = useFieldArray({ control, name: 'lines' });

  const customerId = useWatch({ control, name: 'customerId' });
  const lines = useWatch({ control, name: 'lines' });
  const globalDiscount = useWatch({ control, name: 'globalDiscount' });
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
      presentations.map((p) => ({ presentationId: p.id, qty: 1 })),
    ).then((res) => {
      if (request !== catalogRef.current || !res.ok) return;
      setCatalogPrices(
        Object.fromEntries(
          res.data.map((r) => [r.presentationId, { price: r.price, source: r.source }]),
        ),
      );
    });
  }, [customerId, presentations]);

  function selectPresentation(index: number, presentationId: string) {
    setValue(`lines.${index}.presentationId`, presentationId, { shouldValidate: true });
    setValue(`lines.${index}.manual`, false);
    setValue(`lines.${index}.unitPrice`, '');
    setValue(`lines.${index}.autoPrice`, '');
    setValue(`lines.${index}.autoSource`, '');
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
      businessName: null,
      phone: created.phone,
      typeName: created.typeName,
      priceTier: created.priceTier,
      address: created.address,
      mapsUrl: null,
      zoneName: created.zoneName,
    };
    setExtraCustomers((prev) => [...prev, option]);
    onCustomerChange(option);
    setQuickCustomer(null);
  }

  function onCustomerChange(next: QuoteCustomerOption) {
    const previous = allCustomers.find((c) => c.id === getValues('customerId'));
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

  // --- Venta: existencia, crédito y dinero en vivo ---------------------------
  const stock = noteOptions?.stock ?? {};
  const hasStockInfo = Object.keys(stock).length > 0;
  const warehouse = bodegas.find((w) => w.id === warehouseId);
  const originStock =
    isSale && hasStockInfo && warehouse
      ? {
          originName: warehouse.name,
          byProduct: Object.fromEntries(
            Object.entries(stock).map(([productId, byWh]) => [productId, byWh[warehouse.id] ?? 0]),
          ),
        }
      : null;

  const today = initialValues.date;
  const credit = customerId ? noteOptions?.credit?.[customerId] : undefined;
  const canExceedCredit = noteOptions?.canExceedCredit ?? false;
  // Con atrasos y sin permiso, solo se le vende de contado (regla 12: no se ofrece lo demás).
  const onlyCash = Boolean(credit && credit.overdue > 0 && !canExceedCredit);
  const onPlan = payMode === 'plazos';
  const initial = onPlan ? Math.max(Number(initialPayment) || 0, 0) : 0;
  const owed =
    payMode === 'contado' || payMode === '' ? 0 : roundMoney(Math.max(totals.total - initial, 0));
  const chargedNow = payMode === 'contado' ? totals.total : initial;
  const creditAvailable = credit ? roundMoney(credit.limit - credit.balance) : 0;
  const overCredit = isSale && onPlan && credit !== undefined && owed > creditAvailable;
  const installmentCount = onPlan ? scheduleRows.length + (initial > 0 ? 1 : 0) : 0;
  const saleLabel = saleSubmitLabel({
    payMode,
    cashMethod,
    total: totals.total,
    initial,
    owed,
    installments: installmentCount,
  });

  function choosePayMode(next: SalePayMode) {
    setPayMode(next);
    setSaleErrors({});
    if (next === 'plazos' && scheduleRows.length === 0) {
      setScheduleRows([{ dueDate: plusDays(today, credit?.days || 7), amount: '' }]);
    }
  }

  /** Envío inválido: lleva al primer campo con error (en el celular queda fuera de pantalla). */
  function onInvalid() {
    if (isSale) validateSale();
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  /** Entrega y pago de la venta; devuelve false si falta algo. */
  function validateSale(): boolean {
    const next: SaleFieldErrors = {};
    if (!warehouseId) next.warehouseId = 'No hay una bodega activa de donde vender';
    if (!deliveryKind) next.deliveryKind = 'Elige si se la lleva o se entrega a domicilio';
    if (deliveryKind === 'domicilio' && !vehicleId) next.vehicleId = 'Elige la camioneta';
    if (deliveryKind === 'domicilio' && (!deliveryDate || deliveryDate < today)) {
      next.deliveryDate = 'La entrega no puede ser antes de hoy';
    }
    if (deliveryKind === 'domicilio' && customerId) {
      if (!deliveryAddress) {
        next.deliveryAddress = 'Elige la dirección de entrega';
      } else if (deliveryAddress.kind === 'new') {
        if (!deliveryAddress.address.trim() && !deliveryAddress.location.trim()) {
          next.deliveryAddress = 'Escribe la dirección o pega el link de Maps';
        } else if (deliveryAddress.saveLabel !== null && !deliveryAddress.saveLabel.trim()) {
          next.deliveryAddress =
            'Ponle nombre (Tienda, Bodega…) para guardarla, o desmarca «Guardar en el cliente»';
        }
      }
    }
    if (!payMode) next.payMode = 'Elige si ya pagó, si queda pendiente o si paga en fechas';
    if (payMode === 'contado' && !cashMethod) next.paymentMethod = 'Elige cómo se cobra';
    if (onPlan && initial >= totals.total && totals.total > 0) {
      next.initialPayment = 'Si paga todo hoy, elige «Ya pagó»';
    }
    if (onPlan && initial > 0 && !initialMethod) {
      next.initialPaymentMethod = 'Elige cómo se recibió';
    }
    if (onPlan && !next.initialPayment) {
      const problem = scheduleProblem(scheduleRows, owed, today);
      if (problem) next.schedule = problem;
    }
    setSaleErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submitSale(values: QuoteFormValues, allowOverCredit = false) {
    if (!noteOptions?.canSell || !payMode) return;
    setPending(true);
    setAlert({ status: 'success' });
    // `values` ya pasó por Zod (sin los campos auxiliares): los manuales salen del estado vivo.
    const live = getValues('lines');
    let res;
    try {
      res = await registerSaleAction({
        customerId: values.customerId,
        warehouseId,
        paymentMethod: payMode === 'contado' ? (cashMethod as MoneyMethod) : 'credito',
        initialPayment: onPlan ? initialPayment : '',
        initialPaymentMethod: onPlan ? initialMethod : '',
        pendingPayment: payMode === 'pendiente',
        schedule: onPlan
          ? [
              ...(initial > 0 ? [{ dueDate: today, amount: initial }] : []),
              ...resolveSchedule(scheduleRows, owed),
            ]
          : undefined,
        allowOverCredit,
        deliveryKind: deliveryKind || 'mostrador',
        vehicleId: deliveryKind === 'domicilio' ? vehicleId : undefined,
        deliveryDate: deliveryKind === 'domicilio' ? deliveryDate : undefined,
        ...(deliveryKind === 'domicilio' && deliveryAddress
          ? deliveryAddress.kind === 'saved'
            ? { deliveryAddressId: deliveryAddress.address.id }
            : {
                deliveryAddress: deliveryAddress.address,
                deliveryReferences: deliveryAddress.references,
                deliveryLocation: deliveryAddress.location,
                deliveryZoneId: deliveryAddress.zoneId || undefined,
                saveAddressLabel: deliveryAddress.saveLabel ?? undefined,
              }
          : {}),
        globalDiscount: values.globalDiscount,
        notes: values.notes,
        lines: values.lines.map((line, index) => ({
          presentationId: line.presentationId,
          qty: line.qty,
          lineDiscountPct: line.lineDiscountPct,
          unitPrice: live[index]?.manual ? live[index]!.unitPrice : undefined,
        })),
      });
    } catch {
      setPending(false);
      setCreditConfirm(null);
      setAlert({
        status: 'error',
        message:
          'No se pudo confirmar el resultado. Revisa Ventas antes de volver a registrar la nota.',
      });
      return;
    }
    if (!res.ok) {
      setPending(false);
      setCreditConfirm(null);
      const fieldErrors = res.fieldErrors ?? {};
      setSaleErrors({
        warehouseId: fieldErrors.warehouseId,
        // El rechazo por límite de crédito llega en `paymentMethod`: va junto a Contado | Crédito.
        payMode: fieldErrors.paymentMethod,
        initialPayment: fieldErrors.initialPayment,
        initialPaymentMethod: fieldErrors.initialPaymentMethod,
        schedule: fieldErrors.schedule,
        vehicleId: fieldErrors.vehicleId,
        deliveryDate: fieldErrors.deliveryDate,
        deliveryAddress: fieldErrors.deliveryAddressId ?? fieldErrors.deliveryZoneId,
      });
      setAlert({ status: 'error', message: res.error });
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
    router.push(`/ventas?ver=${res.data.id}` as Route);
  }

  async function submit(values: QuoteFormValues) {
    if (pending) return;
    if (isSale) {
      if (!validateSale()) {
        onInvalid();
        return;
      }
      await submitSale(values);
      return;
    }
    if (noteOptions && !noteOptions.canSaveQuote) return;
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

  const title = quote ? `Editar ${quote.folio}` : noteOptions ? 'Nueva nota' : 'Nueva cotización';
  const back: Route = noteOptions?.initialMode === 'sale' ? '/ventas' : BACK;
  const submitLabel = isSale ? saleLabel.long : quote ? 'Guardar cambios' : 'Guardar cotización';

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

  const chosen = new Set((lines ?? []).map((l) => l.presentationId).filter(Boolean));
  const linesError = errors.lines?.root?.message ?? errors.lines?.message;

  return (
    <>
      <Topbar
        title={title}
        back={back}
        submitLabel={isSale ? saleLabel.short : submitLabel}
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
          {noteOptions && !quote && (
            <SettingsCard
              title="Una nota, de cotización a venta"
              description="Captura una vez. Puedes cambiar de opción sin perder el cliente ni los productos."
            >
              <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de nota">
                {noteOptions.canSaveQuote && (
                  <Button
                    type="button"
                    variant={isSale ? 'outline' : 'default'}
                    aria-pressed={!isSale}
                    disabled={pending}
                    onClick={() => {
                      setMode('quote');
                      clearErrors();
                    }}
                  >
                    Cotización
                  </Button>
                )}
                {noteOptions.canSell && (
                  <Button
                    type="button"
                    variant={isSale ? 'default' : 'outline'}
                    aria-pressed={isSale}
                    disabled={pending}
                    onClick={() => {
                      setMode('sale');
                      clearErrors();
                    }}
                  >
                    Venta
                  </Button>
                )}
              </div>
              <p className="text-text-secondary text-sm">
                {isSale
                  ? 'Descuenta inventario de la bodega al registrarla y lleva la fecha de hoy.'
                  : 'Guárdala para que el cliente decida. No descuenta inventario ni genera cobros hasta confirmar la venta.'}
              </p>
            </SettingsCard>
          )}
          <SettingsCard
            title={isSale ? 'Cliente' : 'Cliente y condiciones'}
            description="El cliente define los precios: especial vigente, mayoreo por tipo o por cantidad, o general."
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
                  {customer.typeName} · tarifa {PRICE_TIER_LABEL[customer.priceTier].toLowerCase()}
                  {customer.phone && ` · ${formatPhone(customer.phone)}`}
                  {customer.zoneName && ` · zona ${customer.zoneName}`}
                </p>
              )}
            </Field>
            {customerId && !quote && (
              <LastOrderHint
                key={`last-order:${customerId}`}
                customerId={customerId}
                availableIds={new Set(presentations.map((p) => p.id))}
                onRepeat={repeatOrder}
              />
            )}
            {isSale && credit && credit.overdue > 0 && (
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
                    : 'Solo se le puede vender pagando completo.'}
                </p>
              </div>
            )}
            {noteOptions?.canSeeQuotes && customerId && !quote && (
              <PendingCustomerQuotes
                key={`pending-quotes:${customerId}`}
                customerId={customerId}
                warehouses={noteOptions.warehouses}
                defaultWarehouseId={noteOptions.defaultWarehouseId}
                canConvert={noteOptions.canConvert}
                canEdit={noteOptions.canEditQuotes}
              />
            )}
            {!isSale && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fecha" htmlFor="quote-date" required error={errors.date?.message}>
                    <Controller
                      control={control}
                      name="date"
                      render={({ field }) => (
                        <DatePicker
                          id="quote-date"
                          ref={field.ref}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          aria-invalid={Boolean(errors.date)}
                        />
                      )}
                    />
                  </Field>
                  <Field
                    label="Válida hasta"
                    htmlFor="quote-valid-until"
                    required
                    error={errors.validUntil?.message}
                  >
                    <Controller
                      control={control}
                      name="validUntil"
                      render={({ field }) => (
                        <DatePicker
                          id="quote-valid-until"
                          ref={field.ref}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          aria-invalid={Boolean(errors.validUntil)}
                        />
                      )}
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
              </>
            )}
          </SettingsCard>

          <SettingsCard
            title="Productos"
            description={
              isSale
                ? warehouse
                  ? `Sale de ${warehouse.name}. El precio lo ponen el cliente y la cantidad.`
                  : 'No hay una bodega activa de donde vender.'
                : 'El precio lo ponen el cliente y la cantidad.'
            }
            footer={
              linesError ? (
                <span className="text-destructive" role="alert">
                  {linesError}
                </span>
              ) : resolving ? (
                'Calculando precios…'
              ) : (
                `${(lines ?? []).length} ${(lines ?? []).length === 1 ? 'renglón' : 'renglones'}`
              )
            }
            footerAction={
              originStock || (isSale && bodegas.length > 1) ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {isSale && bodegas.length > 1 && (
                    <Select value={warehouseId} onValueChange={setWarehouseId}>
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
              stock={originStock}
              onSelect={selectPresentation}
              onAddRow={() => append(EMPTY_QUOTE_LINE)}
              onQty={(index, qty) => setValue(`lines.${index}.qty`, qty, { shouldValidate: true })}
              onRemove={(index) => remove(index)}
              onPriceInput={onPriceInput}
              onResetPrice={resetPrice}
              onDiscount={(index, value) => setValue(`lines.${index}.lineDiscountPct`, value)}
            />
          </SettingsCard>

          {isSale ? (
            <SettingsCard
              title="Entrega"
              description="Todo sale de la bodega al vender; la camioneta solo reparte lo vendido."
            >
              <Field label="¿Cómo se entrega?" required error={saleErrors.deliveryKind}>
                <div
                  className="grid gap-2 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="Cómo se entrega"
                  aria-invalid={Boolean(saleErrors.deliveryKind)}
                >
                  <PayModeOption
                    active={deliveryKind === 'mostrador'}
                    invalid={Boolean(saleErrors.deliveryKind)}
                    title="Se la lleva"
                    description="Queda entregada al registrar la venta."
                    onSelect={() => {
                      setDeliveryKind('mostrador');
                      setSaleErrors((e) => ({ ...e, deliveryKind: undefined }));
                    }}
                  />
                  {vehicles.length > 0 && (
                    <PayModeOption
                      active={deliveryKind === 'domicilio'}
                      invalid={Boolean(saleErrors.deliveryKind)}
                      title="A domicilio"
                      description="Va en la hoja de carga de una camioneta."
                      onSelect={() => {
                        setDeliveryKind('domicilio');
                        setSaleErrors((e) => ({ ...e, deliveryKind: undefined }));
                      }}
                    />
                  )}
                </div>
                {vehicles.length === 0 && (
                  <p className="text-text-secondary mt-1.5 text-xs">
                    Para entregar a domicilio, da de alta una camioneta en Configuración ›
                    Catálogos.
                  </p>
                )}
              </Field>
              {deliveryKind === 'domicilio' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Camioneta" required error={saleErrors.vehicleId}>
                      <Select
                        value={vehicleId}
                        onValueChange={(v) => {
                          setVehicleId(v);
                          setSaleErrors((e) => ({ ...e, vehicleId: undefined }));
                        }}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label="Camioneta"
                          aria-invalid={Boolean(saleErrors.vehicleId)}
                        >
                          <SelectValue placeholder="Elige la camioneta" />
                        </SelectTrigger>
                        <SelectContent>
                          {vehicles.map((w) => (
                            <SelectItem key={w.id} value={w.id}>
                              {w.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field
                      label="Fecha de entrega"
                      htmlFor="sale-delivery-date"
                      required
                      error={saleErrors.deliveryDate}
                    >
                      <DatePicker
                        id="sale-delivery-date"
                        value={deliveryDate}
                        min={today}
                        onChange={(next) => {
                          setDeliveryDate(next);
                          setSaleErrors((x) => ({ ...x, deliveryDate: undefined }));
                        }}
                        aria-invalid={Boolean(saleErrors.deliveryDate)}
                      />
                    </Field>
                  </div>
                  {customerId ? (
                    <AddressPicker
                      key={customerId}
                      customerId={customerId}
                      zones={zones}
                      value={deliveryAddress}
                      error={saleErrors.deliveryAddress}
                      canEdit={canEditAddresses}
                      onChange={(v) => {
                        setDeliveryAddress(v);
                        setSaleErrors((e) => ({ ...e, deliveryAddress: undefined }));
                      }}
                    />
                  ) : (
                    <p className="text-text-secondary text-sm">
                      Elige primero al cliente para ver sus direcciones.
                    </p>
                  )}
                </>
              )}
            </SettingsCard>
          ) : (
            <SettingsCard
              title="Entrega"
              badge="Opcional"
              description="Se prellena con los datos del cliente y sale impresa en la cotización."
            >
              <DeliveryAddressFields register={register} errors={errors} />
            </SettingsCard>
          )}

          {isSale && (
            <SettingsCard
              title="Pago"
              description="Elige siempre cómo paga el cliente: nada viene marcado de antemano."
            >
              <Field label="¿Cómo paga?" required error={saleErrors.payMode}>
                <div
                  className="grid gap-2 sm:grid-cols-3"
                  role="radiogroup"
                  aria-label="Cómo paga"
                  aria-invalid={Boolean(saleErrors.payMode)}
                >
                  <PayModeOption
                    active={payMode === 'contado'}
                    invalid={Boolean(saleErrors.payMode)}
                    title="Ya pagó"
                    description="Se cobra completo hoy."
                    onSelect={() => choosePayMode('contado')}
                  />
                  {!onlyCash && (
                    <>
                      <PayModeOption
                        active={payMode === 'pendiente'}
                        invalid={Boolean(saleErrors.payMode)}
                        title="Pago pendiente"
                        description="Un solo pago hoy que aún no se registra."
                        onSelect={() => choosePayMode('pendiente')}
                      />
                      <PayModeOption
                        active={onPlan}
                        invalid={Boolean(saleErrors.payMode)}
                        title="En fechas"
                        description={
                          credit
                            ? `Uno o varios pagos · ${credit.days} ${credit.days === 1 ? 'día' : 'días'} de crédito.`
                            : 'Uno o varios pagos en fechas.'
                        }
                        onSelect={() => choosePayMode('plazos')}
                      />
                    </>
                  )}
                </div>
                {onlyCash && (
                  <p className="text-text-secondary mt-1.5 text-xs">
                    Tiene pagos atrasados: por ahora solo se le vende pagando completo.
                  </p>
                )}
              </Field>

              {payMode === 'contado' && (
                <Field label="¿Cómo se cobra?" required error={saleErrors.paymentMethod}>
                  <MethodChips
                    label="Cómo se cobra"
                    value={cashMethod}
                    invalid={Boolean(saleErrors.paymentMethod)}
                    onChange={(m) => {
                      setCashMethod(m);
                      setSaleErrors((e) => ({ ...e, paymentMethod: undefined }));
                    }}
                  />
                </Field>
              )}

              {payMode === 'pendiente' && (
                <p className="text-text-secondary flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm">
                  <HandCoins className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
                  <span>
                    Queda en cuentas por cobrar como pago pendiente por{' '}
                    <span className="text-text-primary font-medium tabular-nums">
                      {formatCurrency(totals.total)}
                    </span>{' '}
                    con fecha de hoy. Regístralo cuando llegue el dinero; desde mañana aparece
                    atrasado.
                  </span>
                </p>
              )}

              {onPlan && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Pago de hoy"
                      htmlFor="sale-initial-payment"
                      hint="Opcional"
                      error={saleErrors.initialPayment}
                    >
                      <Input
                        id="sale-initial-payment"
                        value={initialPayment}
                        onChange={(e) => {
                          setInitialPayment(e.target.value);
                          setSaleErrors((x) => ({ ...x, initialPayment: undefined }));
                        }}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        aria-invalid={Boolean(saleErrors.initialPayment)}
                        className="tabular-nums"
                      />
                    </Field>
                    {initial > 0 && (
                      <Field
                        label="¿Cómo se recibió?"
                        required
                        error={saleErrors.initialPaymentMethod}
                      >
                        <MethodChips
                          label="Cómo se recibió el pago de hoy"
                          value={initialMethod}
                          invalid={Boolean(saleErrors.initialPaymentMethod)}
                          onChange={(m) => {
                            setInitialMethod(m);
                            setSaleErrors((e) => ({ ...e, initialPaymentMethod: undefined }));
                          }}
                        />
                      </Field>
                    )}
                  </div>
                  <Field label={initial > 0 ? 'Fechas para el resto' : 'Fechas de pago'} required>
                    <ScheduleEditor
                      rows={scheduleRows}
                      amount={owed}
                      startDate={today}
                      creditDays={credit?.days ?? 0}
                      error={saleErrors.schedule}
                      onChange={(rows) => {
                        setScheduleRows(rows);
                        setSaleErrors((e) => ({ ...e, schedule: undefined }));
                      }}
                    />
                  </Field>
                  {credit && (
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
                        {overCredit && (
                          <>
                            {credit.limit <= 0
                              ? 'Este cliente no tiene crédito autorizado. '
                              : `Rebasa el límite de crédito por ${formatCurrency(roundMoney(owed - Math.max(creditAvailable, 0)))}. `}
                            {canExceedCredit
                              ? 'Podrás continuar después de confirmarlo. '
                              : 'Cobra más hoy, déjalo como pago pendiente o pide que la autorice alguien con permiso. '}
                          </>
                        )}
                        Límite {formatCurrency(credit.limit)} · debe{' '}
                        {formatCurrency(credit.balance)} · disponible{' '}
                        {formatCurrency(Math.max(creditAvailable, 0))}
                      </p>
                    </div>
                  )}
                </>
              )}
            </SettingsCard>
          )}

          <SettingsCard
            title="Resumen"
            description="Descuento global en pesos y observaciones que verá el cliente."
            footer={
              isSale
                ? 'Revisa cuánto se cobra hoy y cuánto queda por cobrar antes de registrar.'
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
                {isSale && payMode && (
                  <>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Se cobra hoy</dt>
                      <dd className="text-foreground font-medium tabular-nums">
                        {formatCurrency(chargedNow)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Queda por cobrar</dt>
                      <dd className="text-foreground font-medium tabular-nums">
                        {formatCurrency(owed)}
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
              {pending ? (isSale ? 'Registrando…' : 'Guardando…') : submitLabel}
            </Button>
          </div>
        </form>
      </main>
      {originStock && (
        <StockSheet
          open={stockOpen}
          onOpenChange={setStockOpen}
          stock={originStock}
          presentations={presentations}
          neededByProduct={(lines ?? []).reduce<Record<string, number>>((acc, l) => {
            const p = presentations.find((x) => x.id === l.presentationId);
            const qty = Number(l.qty);
            if (p && qty > 0) acc[p.productId] = (acc[p.productId] ?? 0) + qty * p.factor;
            return acc;
          }, {})}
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
          if (creditConfirm) await submitSale(creditConfirm.values, true);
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
      <h1 className="text-foreground truncate text-center text-sm font-medium">{title}</h1>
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
 * Buscador de clientes por nombre, negocio, folio o teléfono (cualquier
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
          <span className={cn('truncate', !selected && 'text-text-disabled')}>
            {selected ? selected.name : 'Busca por nombre o teléfono'}
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.5} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Nombre, negocio o teléfono…"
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
                    <span className="min-w-0">
                      <span className="block truncate">{c.name}</span>
                      <span className="text-muted-foreground block truncate text-xs tabular-nums">
                        {[
                          c.phone ? formatPhone(c.phone) : null,
                          c.businessName,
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

/**
 * Texto del botón de la venta: nombra lo que pasa con el dinero. `short` va
 * en la topbar, `long` en el botón al pie del formulario.
 */
function saleSubmitLabel(v: {
  payMode: SalePayMode | '';
  cashMethod: MoneyMethod | '';
  total: number;
  initial: number;
  owed: number;
  installments: number;
}): { short: string; long: string } {
  if (v.payMode === 'contado') {
    const how = v.cashMethod ? ` en ${MONEY_METHOD_LABEL[v.cashMethod].toLowerCase()}` : '';
    const short = `Cobrar ${formatCurrency(v.total)}`;
    return { short, long: `${short}${how}` };
  }
  if (v.payMode === 'pendiente') {
    return {
      short: 'Dejar pago pendiente',
      long: `Registrar con pago pendiente · ${formatCurrency(v.total)}`,
    };
  }
  if (v.payMode === 'plazos') {
    const pagos = `${v.installments} ${v.installments === 1 ? 'pago' : 'pagos'}`;
    if (v.initial > 0) {
      return {
        short: `Vender en ${pagos}`,
        long: `Recibir ${formatCurrency(v.initial)} y dejar ${formatCurrency(v.owed)} por cobrar`,
      };
    }
    return { short: `Vender en ${pagos}`, long: `Vender en ${pagos} · ${formatCurrency(v.total)}` };
  }
  return { short: 'Registrar venta', long: 'Registrar venta' };
}

function PayModeOption({
  active,
  invalid,
  title,
  description,
  onSelect,
}: {
  active: boolean;
  invalid: boolean;
  title: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        'focus-visible:border-ring/50 focus-visible:shadow-focus flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors duration-150 outline-none',
        active ? CHIP_ACTIVE : CHIP_IDLE,
        invalid && !active && 'border-destructive/50',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
          active ? 'border-foreground' : 'border-border-strong',
        )}
      >
        {active && <span className="bg-foreground size-2 rounded-full" />}
      </span>
      <span className="min-w-0">
        <span className="text-foreground block text-sm font-medium">{title}</span>
        <span className="text-muted-foreground block text-xs font-normal">{description}</span>
      </span>
    </button>
  );
}

function MethodChips({
  label,
  value,
  invalid,
  onChange,
}: {
  label: string;
  value: MoneyMethod | '';
  invalid: boolean;
  onChange: (method: MoneyMethod) => void;
}) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid}
    >
      {MONEY_METHODS.map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(m)}
            className={cn(
              'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors outline-none',
              active ? CHIP_ACTIVE : CHIP_IDLE,
            )}
          >
            {MONEY_METHOD_LABEL[m]}
          </button>
        );
      })}
    </div>
  );
}

/** Dirección, referencias y ubicación: impresas en la cotización o para el repartidor. */
function DeliveryAddressFields({
  register,
  errors,
}: {
  register: UseFormRegister<QuoteFormValues>;
  errors: FieldErrors<QuoteFormValues>;
}) {
  return (
    <>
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
    </>
  );
}
