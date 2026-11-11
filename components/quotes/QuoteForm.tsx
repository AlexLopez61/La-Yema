'use client';

/**
 * M7 · La captura de una cotización y de un pedido: el MISMO formulario
 * (Alex 04/11/2026: «que la cotización y el pedido compartan el formato y que
 * al finalizar esté la opción de generar el pedido de una vez»). Cliente ·
 * Productos · Condiciones, más el Resumen, y al final dos salidas:
 *
 *   · «Crear cotización»: la guarda sin vender y regresa al listado, donde
 *     aparece con su estado (sin enviar). Se manda después, desde su ficha o
 *     con «Enviar» en el aviso (`?ver=&enviar=1`).
 *   · «Generar pedido»: abre el paso de pedido (M8, `OrderCheckoutFields`:
 *     Entrega · Pago, el mismo de «Convertir en pedido» de una guardada) y
 *     registra la venta con `confirm_note`, que guarda la cotización y la
 *     convierte en una sola transacción (si algo falla, no queda cotización).
 *
 * La puerta solo decide cuál es la primaria (`mode`): Nueva cotización
 * (`/cotizaciones/nueva`) → «Crear cotización»; Nuevo pedido (`/ventas/nueva`)
 * → «Generar pedido». La otra va en el Resumen, al final del documento. Cada
 * salida pide su permiso (`cotizaciones.crear` o `ventas.crear`); sin uno, solo
 * queda la otra. Editar o renovar una cotización solo guarda: una guardada se
 * vuelve pedido desde su ficha.
 *
 * Molde M7 · captura con resumen (Alex 28/10/2026, `docs/02-moldes.md`): sin
 * tiles de pasos, porque se captura de una pasada; desde `lg` en dos columnas,
 * el formulario y un resumen fijo con el total, el descuento global, los datos
 * que cierran el documento, la otra salida y «Vista previa» (el mismo
 * documento que recibe el cliente, `QuotePreviewSheet`). En celular el resumen
 * baja al final y el total y la primaria viven en una barra fija abajo; la
 * primaria de la topbar se oculta ahí para que solo haya una.
 *
 * Productos (`NoteProducts`): un buscador arriba agrega cada producto como
 * renglón (sin renglones vacíos), con cantidad de − y + y el descuento por
 * renglón detrás de «⋯»; «Ver existencias» (`StockSheet`). La existencia es un
 * dato, la suma de las bodegas: se puede cotizar lo agotado. Al generar el
 * pedido sí manda: el paso de pedido avisa lo que no alcanza en la bodega de
 * donde sale y no deja confirmarlo, y el servidor lo vuelve a revisar.
 *
 * «Condiciones» junta la vigencia (1 semana · 15 días · 1 mes u otra fecha), la
 * forma de pago propuesta, las observaciones, «Requiere factura» (0035: llega
 * prendida si el cliente siempre la pide, con sus datos fiscales y «Completar»
 * para capturarlos sin salir) y la entrega plegada; la entrega que se capture
 * ahí llega al paso de pedido (es el mismo estado).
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
import { addMonths } from 'date-fns';
import {
  ArrowLeft,
  Boxes,
  CalendarDays,
  Check,
  ChevronsUpDown,
  Eye,
  FileText,
  Receipt,
  ReceiptText,
  Truck,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';

import { CustomerTaxModal, type TaxTarget } from '@/components/invoices/CustomerTaxModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { QuickCustomerModal, type QuickCustomer } from '@/components/customers/QuickCustomerModal';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  NoteProducts,
  type CatalogPrice,
  type OriginStock,
} from '@/components/quotes/NoteProducts';
import { PendingCustomerQuotes } from '@/components/quotes/PendingCustomerQuotes';
import type { QuoteDocumentData } from '@/components/quotes/QuoteDocument';
import { QuotePreviewSheet } from '@/components/quotes/QuotePreviewSheet';
import { StockSheet } from '@/components/quotes/StockSheet';
import {
  assignedToast,
  assignProblem,
  useAssignChoices,
} from '@/components/deliveries/AssignDriverField';
import {
  deliveryProblems,
  DeliveryFields,
  quoteDeliveryInput,
  type DeliveryDraft,
  type DeliveryErrors,
} from '@/components/sales/DeliveryFields';
import { LastOrderHint } from '@/components/sales/LastOrderHint';
import { OrderCheckoutFields, OrderSubmitLabel } from '@/components/sales/OrderCheckout';
import { useSalePayment } from '@/components/sales/SalePayment';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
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
import { NajaModal } from '@/components/ui/naja-modal';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { customerMatches, formatPhone, looksLikePhone } from '@/lib/customers/phone';
import { EMPTY_TAX_DATA, joinWords, taxDataMissing, type TaxData } from '@/lib/invoices/model';
import { regimeLabel } from '@/lib/invoices/sat';
import { documentTotals, lineTotal } from '@/lib/finance/pricing';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatWeekdayDate,
  todayIsoEnMexico,
} from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { resolvePricesAction, saveCustomerPricesAction } from '@/lib/pricing/actions';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import { saveQuoteAction } from '@/lib/quotes/actions';
import {
  QUOTE_VALID_DAYS,
  SALE_PAYMENT_METHOD_LABEL,
  SALE_PAYMENT_METHODS,
} from '@/lib/quotes/model';
import {
  EMPTY_QUOTE_LINE,
  type NoteDeliveryInitial,
  type QuoteFormValues,
} from '@/lib/quotes/formValues';
import { quoteSchema } from '@/lib/quotes/schemas';
import { confirmNoteAction } from '@/lib/sales/actions';
import { type CreditConfirm, type NoteCustomerCredit } from '@/lib/sales/model';
import { cn } from '@/lib/utils';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

export type { NoteCustomerCredit } from '@/lib/sales/model';

const FORM_ID = 'quote-form';
const ALERT_ID = 'quote-form-alert';
const CHECKOUT_FORM_ID = 'quote-form-checkout';

/** Las dos salidas del formulario. */
type Outcome = 'quote' | 'order';
const BACK: Route = '/pedidos';
const CHIP_BUTTON =
  'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none';

/** Atajos de vigencia a partir de la fecha de la cotización. */
function validityPresets(date: string): { label: string; value: string }[] {
  if (!date) return [];
  const base = parseIsoDate(date);
  return [
    { label: '1 semana', value: toIsoDate(addDays(base, 7)) },
    { label: `${QUOTE_VALID_DAYS} días`, value: toIsoDate(addDays(base, QUOTE_VALID_DAYS)) },
    { label: '1 mes', value: toIsoDate(addMonths(base, 1)) },
  ];
}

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
  /** Datos fiscales (0035): «Requiere factura» los muestra y avisa lo que falta. */
  tax: TaxData;
};

/** Campos que devuelve el servidor y que viven fuera de react-hook-form. */
const DELIVERY_FIELD: Record<string, keyof DeliveryErrors> = {
  deliveryKind: 'deliveryKind',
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
  mode,
  renewing = false,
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
  sellerName = null,
}: {
  /** Quien atiende («Le atiende» en la vista previa). */
  sellerName?: string | null;
  /**
   * La puerta: decide la primaria. `cotizacion` → «Crear cotización» y, en el
   * Resumen, «Generar pedido»; `venta` → al revés. El formulario es el mismo.
   */
  mode: 'cotizacion' | 'venta';
  /** Una vencida que se vuelve a ofrecer con fecha y precios de hoy. */
  renewing?: boolean;
  /** null = nueva (o duplicado). */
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
  // Datos fiscales guardados desde la nota: se ven sin recargar el catálogo.
  const [taxOverrides, setTaxOverrides] = React.useState<Record<string, TaxData>>({});
  const [taxTarget, setTaxTarget] = React.useState<TaxTarget | null>(null);
  const taxOf = (c: QuoteCustomerOption): TaxData => taxOverrides[c.id] ?? c.tax;
  const canSaveTax = (
    [
      'clientes.editar',
      'facturas.registrar',
      'ventas.crear',
      'cotizaciones.crear',
      'cotizaciones.editar',
    ] as const
  ).some((key) => permissions.has(key));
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
    // El día se elige siempre (Alex 04/11/2026); el repartidor, en Entregas.
    date: initialDelivery?.date ?? '',
    address: null,
  }));
  const [deliveryErrors, setDeliveryErrors] = React.useState<DeliveryErrors>({});
  const [catalogPrices, setCatalogPrices] = React.useState<Record<string, CatalogPrice>>({});
  // Lo que salió del catálogo solo llega en una cotización que ya lo llevaba:
  // su renglón se conserva, pero no se ofrece.
  const catalog = React.useMemo(() => presentations.filter((p) => !p.retired), [presentations]);
  const [stockOpen, setStockOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [resolving, setResolving] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  // La entrega es opcional y va plegada; abre sola si ya la trae.
  const [deliveryOpen, setDeliveryOpen] = React.useState(() => Boolean(initialDelivery?.kind));
  const [previewOpen, setPreviewOpen] = React.useState(false);
  // «Otra fecha» de vigencia: abre sola si la que trae no es uno de los atajos.
  const [customValidity, setCustomValidity] = React.useState(
    () => !validityPresets(initialValues.date).some((p) => p.value === initialValues.validUntil),
  );

  // Las dos salidas, cada una con su permiso: guardar la cotización
  // (`cotizaciones.crear`, o `.editar` en una guardada) y, en una captura
  // nueva, generar el pedido (`ventas.crear`). La puerta decide la primaria;
  // la otra va en el Resumen.
  const canOrder = !quote && canSell;
  const primary: Outcome = (mode === 'venta' && canOrder) || !canSaveQuote ? 'order' : 'quote';
  const secondary: Outcome | null =
    primary === 'order' ? (canSaveQuote ? 'quote' : null) : canOrder ? 'order' : null;

  // «Generar pedido»: lo capturado, ya validado, mientras su paso está abierto.
  const [checkout, setCheckout] = React.useState<QuoteFormValues | null>(null);
  // Quién lo entrega, si ya se sabe (Alex 10/11/2026): solo quien despacha;
  // vacío = lo asigna la oficina en Entregas › Por asignar.
  const canAssign = permissions.has('entregas.despachar');
  const [assignVehicleId, setAssignVehicleId] = React.useState('');
  const [assignError, setAssignError] = React.useState<string | undefined>();
  const assignChoices = useAssignChoices(
    canAssign && checkout !== null && delivery.kind === 'domicilio',
  );
  const [checkoutAlert, setCheckoutAlert] = React.useState<ActionAlertState>({
    status: 'success',
  });
  // La confirmación de crédito vale solo para el pago con el que se pidió.
  const [creditConfirm, setCreditConfirm] = React.useState<{
    confirm: CreditConfirm;
    key: string;
  } | null>(null);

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
    defaultValues: {
      ...initialValues,
      // Una nueva con el cliente ya elegido (`?cliente=`) sigue su «siempre pide factura».
      requiresInvoice:
        initialValues.requiresInvoice ||
        (!quote &&
          Boolean(customers.find((c) => c.id === initialValues.customerId)?.tax.alwaysInvoice)),
    },
  });
  const { append, remove, replace } = useFieldArray({ control, name: 'lines' });

  const customerId = useWatch({ control, name: 'customerId' });
  const lines = useWatch({ control, name: 'lines' });
  const globalDiscount = useWatch({ control, name: 'globalDiscount' });
  const quoteDate = useWatch({ control, name: 'date' });
  const validUntil = useWatch({ control, name: 'validUntil' });
  const proposedPayment = useWatch({ control, name: 'proposedPayment' });
  const notes = useWatch({ control, name: 'notes' });
  const requiresInvoice = useWatch({ control, name: 'requiresInvoice' });
  const customer = allCustomers.find((c) => c.id === customerId);
  const customerTax = customer ? taxOf(customer) : null;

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

  /** El buscador de productos: la presentación entra como renglón nuevo, con 1. */
  function addLine(presentationId: string) {
    append({ ...EMPTY_QUOTE_LINE, presentationId, qty: '1' });
    clearErrors('lines');
  }

  /**
   * «Ver existencias»: la pastilla de una presentación la agrega a la nota; si
   * ya va en un renglón le suma 1.
   */
  function addFromStock(presentationId: string) {
    const current = getValues('lines');
    const index = current.findIndex((l) => l.presentationId === presentationId);
    if (index >= 0) {
      const qty = Number(current[index]!.qty);
      const next = (Number.isFinite(qty) && qty > 0 ? qty : 0) + 1;
      setValue(`lines.${index}.qty`, String(next), { shouldValidate: true });
      clearErrors('lines');
    } else {
      addLine(presentationId);
    }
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
      tax: EMPTY_TAX_DATA,
    };
    setExtraCustomers((prev) => [...prev, option]);
    onCustomerChange(option);
    setQuickCustomer(null);
  }

  function onCustomerChange(next: QuoteCustomerOption) {
    setValue('customerId', next.id, { shouldValidate: true });
    // La dirección de entrega es del cliente: `AddressPicker` vuelve a elegir.
    setDelivery((d) => ({ ...d, address: null }));
    // En una nueva, «Requiere factura» sigue al cliente; en una guardada se respeta.
    if (!quote) setValue('requiresInvoice', taxOf(next).alwaysInvoice);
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
  // Mientras se captura, la existencia es un dato: lo que hay entre todas las
  // bodegas (se puede cotizar lo agotado). Manda al generar el pedido.
  const originStock: OriginStock | null =
    hasStockInfo && warehouse
      ? {
          originName: bodegas.length > 1 ? 'las bodegas' : warehouse.name,
          byProduct: Object.fromEntries(
            Object.entries(stock).map(([productId, byWh]) => [
              productId,
              bodegas.reduce((sum, w) => sum + (byWh[w.id] ?? 0), 0),
            ]),
          ),
        }
      : null;

  /**
   * Lo que no alcanza en la bodega de donde sale el pedido, por producto y en
   * su unidad base (varias presentaciones del mismo producto se suman). Sin
   * `inventario.ver` no hay dato y lo revisa solo el servidor.
   */
  function stockShortages(): string[] {
    if (!hasStockInfo || !warehouseId) return [];
    const needed = new Map<string, { name: string; unit: string; qty: number }>();
    for (const l of lines ?? []) {
      const p = presentations.find((x) => x.id === l.presentationId);
      const qty = Number(l.qty);
      if (!p || !(qty > 0)) continue;
      const prev = needed.get(p.productId);
      needed.set(p.productId, {
        name: p.productName,
        unit: p.baseUnit,
        qty: (prev?.qty ?? 0) + qty * p.factor,
      });
    }
    return [...needed].flatMap(([productId, n]) => {
      const available = Math.max(stock[productId]?.[warehouseId] ?? 0, 0);
      if (n.qty <= available) return [];
      return [
        `${n.name}: el pedido lleva ${formatNumber(n.qty)} ${unitLabel(n.unit, n.qty)} y hay ${formatNumber(available)}.`,
      ];
    });
  }

  const credit = customerId ? noteOptions.credit[customerId] : undefined;
  const payment = useSalePayment({
    total: totals.total,
    today,
    credit,
    canExceedCredit,
    toDeliver: delivery.kind === 'domicilio',
  });

  /**
   * Envío inválido: lleva al primer campo con error (en el celular queda fuera
   * de pantalla) o, si el error no es de un campo, al aviso del resumen.
   */
  function scrollToError() {
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`) ??
        document.getElementById(ALERT_ID);
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  function onInvalid() {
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
      requiresInvoice: values.requiresInvoice,
      ...quoteDeliveryInput(delivery),
      lines: values.lines.map((l, index) => ({
        presentationId: l.presentationId,
        qty: l.qty,
        lineDiscountPct: l.lineDiscountPct,
        unitPrice: live[index]?.manual ? live[index]!.unitPrice : undefined,
      })),
    };
  }

  // --- «Generar pedido» --------------------------------------------------------
  const shortages = checkout ? stockShortages() : [];
  const paymentKey = JSON.stringify(payment.toInput());
  const activeConfirm = creditConfirm?.key === paymentKey ? creditConfirm.confirm : null;

  /** Con el formulario válido, abre el paso de pedido (Entrega · Pago). */
  function openCheckout(values: QuoteFormValues) {
    setCheckout(values);
    setCheckoutAlert({ status: 'success' });
    setCreditConfirm(null);
    setDeliveryErrors({});
    setWarehouseError(undefined);
    setAssignError(undefined);
  }

  /** Cerrar el paso no pierde nada: la entrega elegida se queda en Condiciones. */
  function closeCheckout() {
    if (pending) return;
    setCheckout(null);
    setCreditConfirm(null);
    setDeliveryErrors({});
    setWarehouseError(undefined);
    if (delivery.kind) setDeliveryOpen(true);
  }

  /**
   * Registra el pedido: `confirm_note` guarda la cotización con los precios de
   * hoy y la convierte en una sola transacción. Un `credit_limit_confirm` pide
   * confirmar aquí mismo; un error deja el paso abierto con su aviso.
   */
  async function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (pending || !checkout) return;
    const problems = deliveryProblems(delivery, today, true);
    const payOk = payment.validate();
    const assignTo =
      canAssign && delivery.kind === 'domicilio' && assignVehicleId ? assignVehicleId : undefined;
    const assignBlocked = assignTo
      ? assignProblem(assignChoices.choices, delivery.date, assignTo)
      : undefined;
    setDeliveryErrors(problems);
    setWarehouseError(warehouseId ? undefined : 'Elige la bodega de donde sale');
    setAssignError(assignBlocked);
    if (
      Object.keys(problems).length > 0 ||
      !payOk ||
      !warehouseId ||
      shortages.length > 0 ||
      assignBlocked
    ) {
      return;
    }

    setPending(true);
    setCheckoutAlert({ status: 'success' });
    let res;
    try {
      res = await confirmNoteAction({
        ...noteInput(checkout),
        warehouseId,
        ...payment.toInput(),
        allowOverCredit: activeConfirm !== null,
        assignVehicleId: assignTo,
      });
    } catch {
      setPending(false);
      setCreditConfirm(null);
      setCheckoutAlert({
        status: 'error',
        message: 'No se pudo confirmar el resultado. Revisa Pedidos antes de volver a intentarlo.',
      });
      return;
    }
    if (!res.ok) {
      setPending(false);
      setCreditConfirm(null);
      showServerErrors(res.fieldErrors);
      setCheckoutAlert({ status: 'error', message: res.error });
      return;
    }
    if (res.data.status === 'confirm_credit') {
      setPending(false);
      setCreditConfirm({ confirm: res.data, key: paymentKey });
      return;
    }
    toast.success(
      res.data.balance > 0
        ? `Pedido ${res.data.folio} generado · ${formatCurrency(res.data.balance)} por cobrar`
        : `Pedido ${res.data.folio} generado y cobrado por ${formatCurrency(res.data.total)}`,
      assignedToast(res.data.assigned),
    );
    if (res.data.assignError) toast.warning(res.data.assignError);
    await saveMarkedPrices(checkout.customerId);
    setCheckout(null);
    router.push(`/pedidos?ver=${res.data.id}` as Route);
  }

  /**
   * Guarda la cotización. Una nueva regresa al listado de Cotizaciones, donde
   * aparece con su estado; editar o renovar regresa a su ficha.
   */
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
    const created = res.data;
    if (quote) {
      toast.success(
        renewing
          ? `Cotización ${created.folio} renovada por ${formatCurrency(created.total)}`
          : `Cotización ${created.folio} actualizada`,
      );
    } else {
      // Regresa al listado (Alex 22/10); «Enviar» ahorra abrir su ficha para mandarla.
      toast.success(`Cotización ${created.folio} creada por ${formatCurrency(created.total)}`, {
        duration: 10000,
        action: {
          label: 'Enviar',
          onClick: () => router.push(`/cotizaciones?ver=${created.id}&enviar=1` as Route),
        },
      });
    }
    await saveMarkedPrices(values.customerId);
    router.push((quote ? `/cotizaciones?ver=${created.id}` : '/cotizaciones') as Route);
  }

  /** «Crear cotización»: la entrega es opcional, pero lo que se escribió debe estar completo. */
  async function saveAsQuote(values: QuoteFormValues) {
    const problems = deliveryProblems(delivery, today, false);
    setDeliveryErrors(problems);
    if (Object.keys(problems).length > 0) {
      setDeliveryOpen(true);
      scrollToError();
      return;
    }
    await submitQuote(values);
  }

  /** Cualquiera de las dos salidas valida el formulario primero. */
  function finish(outcome: Outcome) {
    if (pending) return;
    void handleSubmit(outcome === 'order' ? openCheckout : saveAsQuote, onInvalid)();
  }

  const title = quote
    ? `${renewing ? 'Renovar' : 'Editar'} ${quote.folio}`
    : mode === 'venta'
      ? 'Nuevo pedido'
      : 'Nueva cotización';
  const quoteLabel = !quote
    ? 'Crear cotización'
    : renewing
      ? 'Renovar cotización'
      : 'Guardar cambios';
  const submitLabel = primary === 'order' ? 'Generar pedido' : quoteLabel;
  const orderLabel = activeConfirm
    ? 'Sí, vender de todos modos'
    : payment.payMode
      ? payment.label.long
      : 'Generar pedido';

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
            description="Para capturar una cotización o un pedido necesitas al menos un cliente y un producto con presentación."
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
  const lineCount = (lines ?? []).filter((l) => l.presentationId).length;
  const countLabel = `${lineCount} ${lineCount === 1 ? 'producto' : 'productos'}`;
  const presets = validityPresets(quoteDate);
  const activePreset = presets.find((p) => p.value === validUntil);
  const showDatePicker = customValidity || !activePreset;
  const deliverySummary = !delivery.kind
    ? 'Por definir'
    : delivery.kind === 'mostrador'
      ? 'Se la lleva'
      : delivery.date
        ? `A domicilio · ${formatDate(delivery.date)}`
        : 'A domicilio';
  const summaryHint = quote
    ? 'Los cambios se ven en su link en cuanto guardes.'
    : primary === 'order'
      ? 'Al generar el pedido eliges la entrega y cómo paga; sale de la bodega.'
      : 'Se guarda sin enviar; la mandas por WhatsApp desde su ficha.';
  const initialAddress = initialDelivery?.address
    ? { customerId: initialDelivery.customerId, address: initialDelivery.address }
    : null;

  /** Lo que verá el cliente, con lo que lleva el formulario ahora (vista previa). */
  function previewDocument(): QuoteDocumentData {
    const where =
      delivery.kind === 'domicilio' && delivery.address
        ? delivery.address.kind === 'saved'
          ? delivery.address.address
          : delivery.address
        : null;
    return {
      folio: quote?.folio ?? null,
      date: quoteDate,
      validUntil,
      customer: {
        name: customer?.name ?? 'Cliente por elegir',
        contactName: customer?.contactName ?? null,
        phone: customer?.phone ?? null,
      },
      seller: sellerName,
      proposedPayment: proposedPayment || null,
      globalDiscount: totals.globalDiscount,
      subtotal: totals.subtotal,
      total: totals.total,
      address: where?.address || null,
      deliveryReferences: where?.references || null,
      location: where?.location || null,
      notes: notes?.trim() || null,
      lines: (lines ?? []).flatMap((l) => {
        const p = presentations.find((x) => x.id === l.presentationId);
        if (!p) return [];
        const qty = Number(l.qty) || 0;
        const unitPrice = Number(l.unitPrice) || 0;
        const lineDiscountPct = Number(l.lineDiscountPct) || 0;
        return [
          {
            product: p.productName,
            presentation: p.presentationName,
            qty,
            unitPrice,
            lineDiscountPct,
            subtotal: lineTotal({ qty, unitPrice, lineDiscountPct }),
          },
        ];
      }),
    };
  }

  function removeDelivery() {
    setDelivery((d) => ({ ...d, kind: '', address: null }));
    setDeliveryErrors({});
    setDeliveryOpen(false);
  }

  const deliveryFields = (
    <DeliveryFields
      draft={delivery}
      onChange={changeDelivery}
      errors={deliveryErrors}
      required={false}
      canDeliver={vehicles.length > 0}
      today={today}
      customerId={customerId}
      zones={zones}
      canEditAddresses={canEditAddresses}
      initialAddress={initialAddress}
    />
  );

  const notesField = (
    <Field label="Observaciones" error={errors.notes?.message}>
      <Textarea
        {...register('notes')}
        aria-label="Observaciones"
        aria-invalid={Boolean(errors.notes)}
        placeholder="Ej. Entrega a domicilio sin costo en la zona centro"
        className="min-h-24"
      />
    </Field>
  );

  /** La otra salida, al final del Resumen: lo que más se usa queda a la mano. */
  const secondaryAction =
    secondary === 'order' ? (
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={pending || resolving}
          onClick={() => finish('order')}
        >
          <Receipt className="size-3.5" strokeWidth={1.5} />
          Generar pedido
        </Button>
        <p className="text-muted-foreground text-xs">
          ¿Ya lo pidió? Regístralo de una vez: eliges la entrega y cómo paga.
        </p>
      </div>
    ) : secondary === 'quote' ? (
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={pending || resolving}
          onClick={() => finish('quote')}
        >
          <FileText className="size-3.5" strokeWidth={1.5} />
          Guardar como cotización
        </Button>
        <p className="text-muted-foreground text-xs">
          ¿Todavía no se decide? Guárdala y mándasela por WhatsApp.
        </p>
      </div>
    ) : null;

  const validityField = (
    <Field
      label="Válida hasta"
      htmlFor={showDatePicker ? 'quote-valid-until' : undefined}
      required
      error={errors.validUntil?.message}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Válida hasta">
          {presets.map((preset) => {
            const active = !showDatePicker && activePreset?.value === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setValue('validUntil', preset.value, { shouldValidate: true });
                  setCustomValidity(false);
                }}
                className={cn(CHIP_BUTTON, active ? CHIP_ACTIVE : CHIP_IDLE)}
              >
                {preset.label}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={showDatePicker}
            onClick={() => setCustomValidity(true)}
            className={cn(
              CHIP_BUTTON,
              'inline-flex items-center gap-1.5',
              showDatePicker ? CHIP_ACTIVE : CHIP_IDLE,
            )}
          >
            <CalendarDays className="size-3.5" strokeWidth={1.5} />
            Otra fecha
          </button>
        </div>
        {showDatePicker ? (
          <div className="sm:max-w-60">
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
          </div>
        ) : (
          validUntil && (
            <p className="text-muted-foreground text-xs">
              Hasta el {formatWeekdayDate(validUntil)}
            </p>
          )
        )}
      </div>
    </Field>
  );

  const summaryRow = (label: string, value: React.ReactNode, muted = false) => (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'text-right tabular-nums',
          muted ? 'text-muted-foreground' : 'text-foreground font-semibold',
        )}
      >
        {value}
      </dd>
    </div>
  );

  return (
    <>
      <Topbar
        title={title}
        back={back}
        submitLabel={submitLabel}
        pending={pending || resolving}
        canSubmit
      />

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[1120px] px-4 pt-6 pb-32 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10 lg:pb-24">
        <form
          id={FORM_ID}
          onSubmit={(event) => {
            event.preventDefault();
            finish(primary);
          }}
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
          noValidate
        >
          <div className="min-w-0 space-y-6">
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
                {credit && credit.overdue > 0 && (
                  <p className="text-destructive mt-0.5 text-xs tabular-nums">
                    Debe {formatCurrency(credit.overdue)} · {credit.overdueDays}{' '}
                    {credit.overdueDays === 1 ? 'día' : 'días'} de atraso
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
              description="El precio es el del cliente o, si no tiene, el de lista."
              footer={
                linesError ? (
                  <span className="text-destructive" role="alert">
                    {linesError}
                  </span>
                ) : resolving ? (
                  'Calculando precios…'
                ) : (
                  countLabel
                )
              }
              footerAction={
                originStock ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStockOpen(true)}
                  >
                    <Boxes className="size-3.5" strokeWidth={1.5} />
                    Ver existencias
                  </Button>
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
                stockBlocks={false}
                onAdd={addLine}
                onQty={(index, qty) =>
                  setValue(`lines.${index}.qty`, qty, { shouldValidate: true })
                }
                onRemove={(index) => remove(index)}
                onPriceInput={onPriceInput}
                onResetPrice={resetPrice}
                onDiscount={(index, value) => setValue(`lines.${index}.lineDiscountPct`, value)}
                onSavePrice={(index, save) => setValue(`lines.${index}.savePrice`, save)}
              />
            </SettingsCard>

            <SettingsCard
              title="Condiciones"
              description="Lo que verá el cliente en su link y en el PDF. Nada descuenta inventario ni genera cobros hasta que se vuelve pedido."
            >
              {validityField}
              <Field
                label="Forma de pago propuesta"
                hint="Opcional: sale en el PDF y en su link."
                error={errors.proposedPayment?.message}
              >
                <Controller
                  control={control}
                  name="proposedPayment"
                  render={({ field }) => (
                    <div
                      className="flex flex-wrap gap-2"
                      role="radiogroup"
                      aria-label="Forma de pago propuesta"
                    >
                      {SALE_PAYMENT_METHODS.map((m) => {
                        const active = field.value === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => field.onChange(active ? '' : m)}
                            className={cn(CHIP_BUTTON, active ? CHIP_ACTIVE : CHIP_IDLE)}
                          >
                            {SALE_PAYMENT_METHOD_LABEL[m]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                />
              </Field>
              {notesField}
              <div className="flex items-start gap-3 border-t pt-4">
                <ReceiptText
                  className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="quote-requires-invoice"
                    className="text-foreground block cursor-pointer text-sm font-semibold"
                  >
                    Requiere factura
                  </label>
                  {!requiresInvoice ? (
                    <p className="text-muted-foreground text-xs">
                      Márcala si el cliente la pide: el pedido llega a Facturas al confirmarse.
                    </p>
                  ) : !customer || !customerTax ? (
                    <p className="text-muted-foreground text-xs">
                      Elige el cliente para ver sus datos fiscales.
                    </p>
                  ) : taxDataMissing(customerTax).length > 0 ? (
                    <p className="text-soft-foreground text-xs">
                      Faltan sus datos fiscales: {joinWords(taxDataMissing(customerTax))}.
                      {canSaveTax && (
                        <>
                          {' '}
                          <button
                            type="button"
                            onClick={() =>
                              setTaxTarget({
                                id: customer.id,
                                name: customer.name,
                                tax: customerTax,
                              })
                            }
                            className="text-foreground focus-visible:shadow-focus cursor-pointer rounded-sm underline underline-offset-2 outline-none"
                          >
                            Completar
                          </button>
                        </>
                      )}
                    </p>
                  ) : (
                    <p className="text-soft-foreground text-xs">
                      {customerTax.taxName} ·{' '}
                      <span className="tabular-nums">{customerTax.rfc}</span>
                      {customerTax.taxRegime && (
                        <span title={regimeLabel(customerTax.taxRegime) ?? undefined}>
                          {' '}
                          · régimen <span className="tabular-nums">{customerTax.taxRegime}</span>
                        </span>
                      )}
                      {customerTax.taxPostalCode && (
                        <span className="tabular-nums"> · CP {customerTax.taxPostalCode}</span>
                      )}
                      {canSaveTax && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            onClick={() =>
                              setTaxTarget({
                                id: customer.id,
                                name: customer.name,
                                tax: customerTax,
                              })
                            }
                            className="text-foreground focus-visible:shadow-focus cursor-pointer rounded-sm underline underline-offset-2 outline-none"
                          >
                            Editar
                          </button>
                        </>
                      )}
                    </p>
                  )}
                </div>
                <Controller
                  control={control}
                  name="requiresInvoice"
                  render={({ field }) => (
                    <Switch
                      id="quote-requires-invoice"
                      checked={Boolean(field.value)}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </div>
              <Collapsible open={deliveryOpen} onOpenChange={setDeliveryOpen}>
                <div className="flex items-center gap-3 border-t pt-4">
                  <Truck
                    className="text-muted-foreground size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground flex items-center gap-2 text-sm font-semibold">
                      Entrega
                      <span className="bg-muted text-muted-foreground inline-flex items-center rounded-sm px-1.5 py-0.5 text-[11px] font-normal">
                        Opcional
                      </span>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {deliveryOpen
                        ? 'Queda lista para cuando se vuelva pedido.'
                        : 'Si ya sabes cómo se entrega.'}
                    </p>
                  </div>
                  {deliveryOpen ? (
                    <Button type="button" variant="ghost" size="sm" onClick={removeDelivery}>
                      Quitar
                    </Button>
                  ) : (
                    <CollapsibleTrigger asChild>
                      <Button type="button" variant="outline" size="sm">
                        Agregar entrega
                      </Button>
                    </CollapsibleTrigger>
                  )}
                </div>
                <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
                  <div className="pt-4">{deliveryFields}</div>
                </CollapsibleContent>
              </Collapsible>
            </SettingsCard>
          </div>

          <aside className="min-w-0 space-y-3 lg:sticky lg:top-16">
            <div id={ALERT_ID} className="empty:hidden">
              <ActionErrorAlert state={alert} />
            </div>
            <SettingsCard
              title="Resumen"
              description={
                customer
                  ? `Para ${customer.name} · ${countLabel}`
                  : `Sin cliente todavía · ${countLabel}`
              }
              footer={summaryHint}
            >
              <dl className="divide-muted divide-y text-sm">
                {summaryRow('Subtotal', formatCurrency(totals.subtotal))}
                {totals.lineDiscounts > 0 &&
                  summaryRow(
                    'Ya incluye descuentos por renglón',
                    `−${formatCurrency(totals.lineDiscounts)}`,
                    true,
                  )}
                <div className="py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">
                      <label htmlFor="quote-global-discount">Descuento</label>
                    </dt>
                    <dd className="relative">
                      <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm">
                        $
                      </span>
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
                        className="h-8 w-28 pl-6 text-right tabular-nums"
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
                <div className="flex items-end justify-between gap-3 py-3">
                  <dt className="text-foreground font-semibold">Total</dt>
                  <dd className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                    {formatCurrency(totals.total)}
                  </dd>
                </div>
                {summaryRow('Válida hasta', validUntil ? formatDate(validUntil) : '—')}
                {summaryRow(
                  'Pago propuesto',
                  proposedPayment ? SALE_PAYMENT_METHOD_LABEL[proposedPayment] : 'Por definir',
                  !proposedPayment,
                )}
                {summaryRow('Entrega', deliverySummary, !delivery.kind)}
                {summaryRow('Factura', requiresInvoice ? 'Sí, la pide' : 'No', !requiresInvoice)}
              </dl>
              {secondaryAction}
              <Button
                type="button"
                variant={secondaryAction ? 'ghost' : 'outline'}
                className="w-full"
                onClick={() => setPreviewOpen(true)}
              >
                <Eye className="size-3.5" strokeWidth={1.5} />
                Vista previa
              </Button>
            </SettingsCard>
          </aside>
        </form>
      </main>

      <BottomBar
        total={totals.total}
        countLabel={countLabel}
        submitLabel={submitLabel}
        pending={pending || resolving}
        busyLabel={primary === 'order' ? 'Registrando…' : 'Guardando…'}
        busy={pending}
      />

      {originStock && warehouse && (
        <StockSheet
          open={stockOpen}
          onOpenChange={setStockOpen}
          originId={warehouseId}
          originName={warehouse.name}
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
      <QuotePreviewSheet
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        quote={previewDocument()}
        validUntil={validUntil}
      />
      <CustomerTaxModal
        customer={taxTarget}
        onOpenChange={(o) => {
          if (!o) setTaxTarget(null);
        }}
        onSaved={(saved) => {
          if (!taxTarget) return;
          setTaxOverrides((prev) => ({ ...prev, [taxTarget.id]: saved }));
        }}
      />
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
      <NajaModal
        open={checkout !== null}
        onOpenChange={(open) => {
          if (!open) closeCheckout();
        }}
        dismissable={!pending}
        size="md"
        headerAlign="center"
        footerMuted
        icon={Receipt}
        title="Generar pedido"
        description={`${customer?.name ?? 'Cliente'} · ${formatCurrency(totals.total)}. Se registra la venta y sale de la bodega.`}
        footer={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={closeCheckout}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form={CHECKOUT_FORM_ID}
              disabled={pending || bodegas.length === 0 || shortages.length > 0}
            >
              {pending ? (
                'Registrando…'
              ) : (
                <OrderSubmitLabel
                  action={activeConfirm ? orderLabel : 'Generar pedido'}
                  label={orderLabel}
                />
              )}
            </Button>
          </>
        }
      >
        {checkout && (
          <OrderCheckoutFields
            formId={CHECKOUT_FORM_ID}
            onSubmit={submitOrder}
            bodegas={bodegas}
            warehouseId={warehouseId}
            onWarehouseChange={(id) => {
              setWarehouseId(id);
              setWarehouseError(undefined);
            }}
            warehouseError={warehouseError}
            delivery={delivery}
            onDeliveryChange={changeDelivery}
            deliveryErrors={deliveryErrors}
            canDeliver={vehicles.length > 0}
            today={today}
            customerId={customerId}
            zones={zones}
            canEditAddresses={canEditAddresses}
            initialAddress={initialAddress}
            assign={
              canAssign
                ? {
                    choices: assignChoices.choices,
                    failed: assignChoices.failed,
                    value: assignVehicleId,
                    onChange: (id) => {
                      setAssignVehicleId(id);
                      setAssignError(undefined);
                    },
                    error: assignError,
                  }
                : undefined
            }
            payment={payment}
            creditConfirm={activeConfirm}
            shortages={shortages}
            alert={checkoutAlert}
          />
        )}
      </NajaModal>
    </>
  );
}

/**
 * Celular (por debajo de `lg`): el total y la única primaria siempre a la mano;
 * la de la topbar se oculta. Flota sobre el contenido como un overlay
 * (`shadow-lg`) y respeta la zona segura de abajo.
 */
function BottomBar({
  total,
  countLabel,
  submitLabel,
  pending,
  busy,
  busyLabel,
}: {
  total: number;
  countLabel: string;
  submitLabel: string;
  pending: boolean;
  busy: boolean;
  busyLabel: string;
}) {
  return (
    <div className="bg-card fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-2xl border py-2 pr-2 pl-4 shadow-lg lg:hidden">
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs">Total · {countLabel}</p>
        <p className="text-foreground truncate text-lg font-semibold tabular-nums">
          {formatCurrency(total)}
        </p>
      </div>
      <Button type="submit" form={FORM_ID} size="lg" disabled={pending}>
        {busy ? busyLabel : submitLabel}
      </Button>
    </div>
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
          <Button
            type="submit"
            form={FORM_ID}
            size="sm"
            disabled={pending}
            className="hidden lg:inline-flex"
          >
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
