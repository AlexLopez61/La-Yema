'use client';

/**
 * Portal de vendedores · captura de un pedido o una cotización (M7 en
 * `app/(focused)`, pensada para el celular). El vendedor elige al cliente (o
 * lo da de alta), ve el catálogo con el precio de ESE cliente y si alcanza o
 * no (nunca cuánto hay), y suma productos con «Agregar» y el stepper. Un
 * pedido pide cómo lo recibe: se lo lleva, o a domicilio con el día y una
 * dirección de su libreta. Una cotización no pide entrega. Nada de esto es
 * todavía una venta: el pedido llega a Pedidos › Por confirmar y la oficina
 * lo confirma con la forma de pago. En celular el total y la primaria viven
 * en una barra fija abajo; desde `sm`, en la barra de arriba.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ChevronsUpDown,
  Minus,
  Package,
  Plus,
  Search,
  TriangleAlert,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { AddressPicker, type DeliveryAddressValue } from '@/components/customers/AddressPicker';
import { QuickCustomerModal, type QuickCustomer } from '@/components/customers/QuickCustomerModal';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { quoteDeliveryInput } from '@/components/sales/DeliveryFields';
import { PayModeOption } from '@/components/sales/SalePayment';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ImageCircle } from '@/components/shared/DetailCard';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { ok } from '@/lib/actionResult';
import { customerMatches, formatPhone, looksLikePhone, searchable } from '@/lib/customers/phone';
import { documentTotals, lineTotal } from '@/lib/finance/pricing';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import {
  createPortalCustomerAction,
  getPortalNoteContextAction,
  savePortalQuoteAction,
} from '@/lib/portal/actions';
import type { PortalFormData } from '@/lib/portal/formData';
import type {
  PortalCustomer,
  PortalNoteContext,
  PortalPresentation,
  PortalProduct,
} from '@/lib/portal/model';
import { unitLabel } from '@/lib/products/model';
import { SALE_PAYMENT_METHOD_LABEL, type SalePaymentMethod } from '@/lib/quotes/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'portal-order-form';
const CUSTOMER_RESULTS = 50;
const PAYMENTS: SalePaymentMethod[] = ['efectivo', 'transferencia', 'tarjeta', 'credito'];

type View = 'catalogo' | 'pedido';
type Errors = Partial<Record<'customerId' | 'lines' | 'deliveryDate' | 'address', string>>;

export function PortalOrderForm({ data, back }: { data: PortalFormData; back: Route }) {
  const router = useRouter();
  const permissions = usePermissions();
  const { initial, today } = data;
  const canCreateCustomer = permissions.has('portal.clientes') && data.customerTypes.length > 0;
  const editing = initial.quoteId !== null;

  const [extraCustomers, setExtraCustomers] = React.useState<PortalCustomer[]>([]);
  const customers = React.useMemo(
    () => [...data.customers, ...extraCustomers],
    [data.customers, extraCustomers],
  );
  const [customerId, setCustomerId] = React.useState(initial.customerId);
  const customer = customers.find((c) => c.id === customerId);
  const [context, setContext] = React.useState<PortalNoteContext | null>(data.context);
  const [loadingContext, setLoadingContext] = React.useState(false);
  const contextRequest = React.useRef(0);

  const [ordered, setOrdered] = React.useState(initial.ordered);
  const [qty, setQty] = React.useState<Record<string, number>>(() =>
    Object.fromEntries(initial.lines.map((l) => [l.presentationId, l.qty])),
  );
  const [order, setOrder] = React.useState<string[]>(() =>
    initial.lines.map((l) => l.presentationId),
  );
  const [query, setQuery] = React.useState('');
  const [view, setView] = React.useState<View>(initial.lines.length > 0 ? 'pedido' : 'catalogo');

  const [deliveryKind, setDeliveryKind] = React.useState(initial.delivery.kind);
  const [deliveryDate, setDeliveryDate] = React.useState(initial.delivery.date);
  const [address, setAddress] = React.useState<DeliveryAddressValue | null>(null);
  const [payment, setPayment] = React.useState<SalePaymentMethod | ''>(initial.proposedPayment);
  const [notes, setNotes] = React.useState(initial.notes);

  const [errors, setErrors] = React.useState<Errors>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [pending, setPending] = React.useState(false);
  const [quick, setQuick] = React.useState<{ name: string; phone: string } | null>(null);

  // --- Cliente y su catálogo ---------------------------------------------------
  async function selectCustomer(id: string) {
    setCustomerId(id);
    setErrors((e) => ({ ...e, customerId: undefined }));
    if (context?.customerId === id) return;
    const request = ++contextRequest.current;
    setLoadingContext(true);
    setAddress(null);
    const res = await getPortalNoteContextAction(id);
    if (request !== contextRequest.current) return;
    setLoadingContext(false);
    if (!res.ok) {
      toast.error(res.error);
      setContext(null);
      return;
    }
    setContext(res.data);
  }

  const ready = context !== null && context.customerId === customerId;
  const products = React.useMemo(() => (ready ? context.products : []), [ready, context]);
  const byId = React.useMemo(() => {
    const map = new Map<string, { product: PortalProduct; presentation: PortalPresentation }>();
    for (const product of products) {
      for (const presentation of product.presentations)
        map.set(presentation.id, { product, presentation });
    }
    return map;
  }, [products]);
  const known = React.useMemo(
    () => new Map(initial.retired.map((r) => [r.presentationId, r])),
    [initial.retired],
  );

  // --- Renglones -----------------------------------------------------------------
  const lines = order
    .filter((id) => (qty[id] ?? 0) > 0)
    .map((id) => {
      const hit = byId.get(id);
      const info = known.get(id);
      const unitPrice = hit?.presentation.price ?? info?.unitPrice ?? 0;
      const q = qty[id]!;
      return {
        id,
        qty: q,
        unitPrice,
        subtotal: lineTotal({ qty: q, unitPrice }),
        name: hit
          ? `${hit.product.name} · ${hit.presentation.name}`
          : info
            ? `${info.productName} · ${info.presentationName}`
            : 'Producto',
        imageUrl: hit?.presentation.imageUrl ?? info?.imageUrl ?? null,
        /** Ya no está en el catálogo: se conserva como venía, no se ofrece. */
        retired: !hit,
        available: hit?.presentation.available ?? false,
      };
    });
  const totals = documentTotals(
    lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice })),
    0,
  );
  const items = lines.length;

  function setQuantity(id: string, value: number) {
    const next = Number.isFinite(value) ? Math.max(0, Math.round(value * 1000) / 1000) : 0;
    setQty((q) => ({ ...q, [id]: next }));
    setOrder((o) => (next > 0 && !o.includes(id) ? [...o, id] : o));
    setErrors((e) => ({ ...e, lines: undefined }));
  }

  // --- Catálogo visible --------------------------------------------------------
  const needle = searchable(query.trim());
  const shown = products
    .map((p) => {
      const productHit = !needle || searchable(p.name).includes(needle);
      const presentations = p.presentations.filter(
        (x) =>
          (view === 'catalogo' || (qty[x.id] ?? 0) > 0) &&
          (productHit || searchable(x.name).includes(needle)),
      );
      return { ...p, presentations };
    })
    .filter((p) => p.presentations.length > 0);
  const retiredLines = lines.filter((l) => l.retired);

  // --- Guardar -------------------------------------------------------------------
  function problems(): Errors {
    const next: Errors = {};
    if (!customerId) next.customerId = 'Elige al cliente';
    if (items === 0) next.lines = 'Agrega al menos un producto';
    if (ordered && deliveryKind === 'domicilio') {
      if (!deliveryDate || deliveryDate < today) {
        next.deliveryDate = 'Elige el día de la entrega: hoy o después';
      }
      if (!address) next.address = 'Elige la dirección de la entrega';
      else if (address.kind === 'new') {
        const written = Boolean(address.address.trim() || address.location.trim());
        if (!written) next.address = 'Escribe la dirección o pega el link de Maps';
        else if (address.saveLabel !== null && !address.saveLabel.trim()) {
          next.address =
            'Ponle nombre (Tienda, Bodega…) para guardarla, o desmarca «Guardar en el cliente»';
        }
      }
    }
    return next;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = problems();
    setErrors(next);
    setAlert({ status: 'success' });
    const first = (['customerId', 'lines', 'deliveryDate', 'address'] as const).find(
      (k) => next[k],
    );
    if (first) {
      const target = {
        customerId: 'portal-customer',
        lines: 'portal-products',
        deliveryDate: 'portal-delivery',
        address: 'portal-delivery',
      }[first];
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setPending(true);
    const res = await savePortalQuoteAction({
      id: initial.quoteId ?? undefined,
      customerId,
      ordered,
      proposedPayment: payment || null,
      notes,
      lines: lines.map((l) => ({ presentationId: l.id, qty: l.qty })),
      ...(ordered
        ? quoteDeliveryInput({ kind: deliveryKind, vehicleId: '', date: deliveryDate, address })
        : {}),
    });
    setPending(false);
    if (!res.ok) {
      const fields = res.fieldErrors ?? {};
      setErrors({
        customerId: fields.customerId,
        lines: fields.lines,
        deliveryDate: fields.deliveryDate,
        address: fields.address ?? fields.deliveryAddressId,
      });
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      res.data.ordered
        ? `Pedido ${res.data.folio} enviado a la oficina`
        : `Cotización ${res.data.folio} guardada`,
    );
    router.push(`/portal/pedidos?ver=${res.data.id}` as Route);
  }

  const title = editing
    ? `${initial.lockedOrdered ? 'Editar pedido' : ordered ? 'Mandar como pedido' : 'Editar cotización'} ${initial.folio ?? ''}`
    : ordered
      ? 'Nuevo pedido'
      : 'Nueva cotización';
  const submitLabel = pending
    ? 'Guardando…'
    : ordered
      ? items > 0
        ? `Enviar pedido · ${formatCurrency(totals.total)}`
        : 'Enviar pedido'
      : 'Guardar cotización';
  const credit = ready ? context.credit : null;
  const waiting = ready ? context.waiting.filter((w) => w.folio !== initial.folio) : [];
  const creditAvailable =
    credit && credit.limit > 0 ? Math.max(credit.limit - credit.balance, 0) : 0;

  return (
    <>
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
          <Button
            type="submit"
            form={FORM_ID}
            size="sm"
            disabled={pending}
            className="hidden sm:inline-flex"
          >
            {submitLabel}
          </Button>
        </div>
      </header>

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-6 pb-36 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10 sm:pb-24">
        <form id={FORM_ID} onSubmit={submit} className="space-y-6" noValidate>
          {!initial.lockedOrdered && (
            <div className="space-y-2">
              <SegmentedControl
                variant="tint"
                aria-label="Qué vas a levantar"
                options={[
                  { value: 'pedido', label: 'Pedido' },
                  { value: 'cotizacion', label: 'Cotización' },
                ]}
                value={ordered ? 'pedido' : 'cotizacion'}
                onChange={(v) => setOrdered(v === 'pedido')}
              />
              <p className="text-text-tertiary text-xs">
                {ordered
                  ? 'El cliente ya dijo que sí: la oficina lo confirma con la forma de pago y programa la entrega.'
                  : 'Solo precios: compártela con el cliente y, si dice que sí, mándala como pedido.'}
              </p>
            </div>
          )}

          <div id="portal-customer" className="scroll-mt-16">
            <SettingsCard
              title="Cliente"
              description="Cada cliente tiene su precio; lo que no tenga lo paga a precio de lista."
            >
              <Field label="Cliente" required error={errors.customerId}>
                <PortalCustomerPicker
                  customers={customers}
                  value={customerId}
                  invalid={Boolean(errors.customerId)}
                  onChange={(c) => void selectCustomer(c.id)}
                  onCreate={canCreateCustomer ? setQuick : undefined}
                />
              </Field>
              {customer && (
                <div className="mt-3 space-y-2">
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {[
                      customer.typeName,
                      customer.phone ? formatPhone(customer.phone) : null,
                      customer.zone ? `zona ${customer.zone.name}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {credit && (
                    <p className="text-text-secondary text-sm tabular-nums">
                      {credit.balance > 0
                        ? `Debe ${formatCurrency(credit.balance)}`
                        : 'Al corriente'}
                      {credit.overdue > 0 && (
                        <span className="text-destructive">
                          {' '}
                          · vencido {formatCurrency(credit.overdue)}
                        </span>
                      )}
                      {' · '}
                      {credit.limit > 0
                        ? `crédito disponible ${formatCurrency(creditAvailable)}`
                        : 'sin crédito'}
                    </p>
                  )}
                  {waiting.length > 0 && (
                    <div className="bg-bg-overlay flex items-start gap-2 rounded-xl p-3 text-sm">
                      <TriangleAlert
                        className="text-text-secondary mt-0.5 size-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                      <span className="text-text-secondary">
                        Ya tiene{' '}
                        {waiting
                          .map(
                            (w) =>
                              `${w.folio} de ${w.createdByName ?? 'otro vendedor'} por ${formatCurrency(w.total)}`,
                          )
                          .join(' y ')}{' '}
                        esperando a la oficina. Revisa que no sea el mismo pedido.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </SettingsCard>
          </div>

          <div id="portal-products" className="scroll-mt-16">
            <SettingsCard
              title="Productos"
              description={
                customer
                  ? `Con los precios de ${customer.name}. «Agotado» es que hoy no alcanza en bodega.`
                  : 'Elige primero al cliente para ver sus precios.'
              }
            >
              {!customerId ? (
                <p className="text-text-tertiary text-sm">
                  Elige al cliente y aquí aparece el catálogo con sus precios.
                </p>
              ) : !ready ? (
                <p className="text-text-tertiary text-sm">
                  {loadingContext
                    ? 'Cargando el catálogo con sus precios…'
                    : 'No se pudo cargar el catálogo.'}
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative min-w-0 flex-1">
                      <Search
                        className="text-text-tertiary pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                      <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar producto…"
                        aria-label="Buscar producto"
                        className="bg-recessed h-9 rounded-lg border-transparent pr-9 pl-9"
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={() => setQuery('')}
                          aria-label="Borrar búsqueda"
                          className="text-text-tertiary hover:text-text-primary focus-visible:shadow-focus absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-md outline-none"
                        >
                          <X className="size-3.5" strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                    <SegmentedControl
                      variant="tint"
                      aria-label="Qué mostrar"
                      options={[
                        { value: 'catalogo', label: 'Catálogo' },
                        { value: 'pedido', label: `En el pedido · ${items}` },
                      ]}
                      value={view}
                      onChange={setView}
                    />
                  </div>

                  {errors.lines && (
                    <p role="alert" className="text-destructive text-sm">
                      {errors.lines}
                    </p>
                  )}

                  {shown.length === 0 && retiredLines.length === 0 ? (
                    <p className="text-text-tertiary py-6 text-center text-sm">
                      {view === 'pedido'
                        ? 'Todavía no agregas productos. Búscalos en «Catálogo».'
                        : 'Ningún producto con ese nombre.'}
                    </p>
                  ) : (
                    <ul className="divide-border-subtle -mx-6 divide-y border-y">
                      {shown.map((p) => (
                        <li key={p.id} className="px-6 py-3">
                          <div className="flex items-center gap-3">
                            <ImageCircle src={p.imageUrl} alt={p.name} icon={Package} />
                            <p className="text-text-primary min-w-0 truncate text-sm font-semibold">
                              {p.name}
                            </p>
                          </div>
                          <ul className="mt-2 space-y-1.5 sm:pl-11">
                            {p.presentations.map((x) => (
                              <PresentationRow
                                key={x.id}
                                presentation={x}
                                baseUnit={p.baseUnit}
                                qty={qty[x.id] ?? 0}
                                onChange={(n) => setQuantity(x.id, n)}
                              />
                            ))}
                          </ul>
                        </li>
                      ))}
                      {retiredLines.map((l) => (
                        <li key={l.id} className="px-6 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-3">
                              <ImageCircle src={l.imageUrl} alt={l.name} icon={Package} />
                              <span className="min-w-0">
                                <span className="text-text-primary block truncate text-sm font-semibold">
                                  {l.name}
                                </span>
                                <span className="text-text-tertiary block text-xs">
                                  Ya no está en el catálogo · {formatCurrency(l.unitPrice)}
                                </span>
                              </span>
                            </span>
                            <QtyStepper
                              value={l.qty}
                              label={l.name}
                              onChange={(n) => setQuantity(l.id, n)}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {items > 0 && (
                    <div className="flex items-end justify-between gap-3 pt-1">
                      <span className="text-muted-foreground text-sm">
                        {items} {items === 1 ? 'producto' : 'productos'}
                      </span>
                      <span className="text-right">
                        <span className="text-muted-foreground block text-xs">
                          Total con sus precios
                        </span>
                        <span className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                          {formatCurrency(totals.total)}
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </SettingsCard>
          </div>

          {ordered && (
            <div id="portal-delivery" className="scroll-mt-16">
              <SettingsCard
                title="Entrega"
                description="La camioneta y la ruta las decide la oficina al confirmar."
              >
                <div className="space-y-4">
                  <div
                    role="radiogroup"
                    aria-label="Cómo lo recibe"
                    className="grid gap-2 sm:grid-cols-2"
                  >
                    <PayModeOption
                      active={deliveryKind === 'domicilio'}
                      invalid={false}
                      title="A domicilio"
                      description="El repartidor se lo entrega el día que elijas"
                      onSelect={() => setDeliveryKind('domicilio')}
                    />
                    <PayModeOption
                      active={deliveryKind === 'mostrador'}
                      invalid={false}
                      title="Se lo lleva"
                      description="Pasa por él a la bodega"
                      onSelect={() => setDeliveryKind('mostrador')}
                    />
                  </div>
                  {deliveryKind === 'domicilio' && (
                    <>
                      <Field
                        label="Día de la entrega"
                        htmlFor="portal-delivery-date"
                        required
                        error={errors.deliveryDate}
                        className="sm:max-w-60"
                      >
                        <DatePicker
                          id="portal-delivery-date"
                          value={deliveryDate}
                          min={today}
                          onChange={(v) => {
                            setDeliveryDate(v);
                            setErrors((e) => ({ ...e, deliveryDate: undefined }));
                          }}
                          aria-invalid={Boolean(errors.deliveryDate)}
                        />
                      </Field>
                      {ready && (
                        <AddressPicker
                          key={customerId}
                          customerId={customerId}
                          zones={data.zones}
                          value={address}
                          error={errors.address}
                          canEdit={false}
                          initial={
                            customerId === initial.customerId ? initial.delivery.address : null
                          }
                          loadAddresses={async () => ok(context.addresses)}
                          onChange={(v) => {
                            setAddress(v);
                            setErrors((e) => ({ ...e, address: undefined }));
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              </SettingsCard>
            </div>
          )}

          <SettingsCard
            title={ordered ? 'Pago y notas' : 'Notas'}
            badge="Opcional"
            description={
              ordered
                ? 'Cómo piensa pagar el cliente: la oficina lo confirma al aceptar el pedido.'
                : 'Lo que la oficina o el cliente deban saber.'
            }
          >
            <div className="space-y-4">
              {ordered && (
                <Field label="¿Cómo piensa pagar?">
                  <div
                    className="flex flex-wrap gap-2"
                    role="radiogroup"
                    aria-label="Cómo piensa pagar"
                  >
                    {PAYMENTS.filter((m) => m !== 'credito' || (credit?.limit ?? 0) > 0).map(
                      (m) => {
                        const active = payment === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setPayment(active ? '' : m)}
                            className={cn(
                              'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none',
                              active ? CHIP_ACTIVE : CHIP_IDLE,
                            )}
                          >
                            {m === 'credito' ? 'A crédito' : SALE_PAYMENT_METHOD_LABEL[m]}
                          </button>
                        );
                      },
                    )}
                  </div>
                </Field>
              )}
              <Field label="Notas">
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  placeholder={
                    ordered
                      ? 'Ej. Entregar antes de las 10, tocar en el portón negro'
                      : 'Ej. Precio para pedido semanal'
                  }
                  aria-label="Notas"
                  className="min-h-24"
                />
              </Field>
            </div>
          </SettingsCard>

          <ActionErrorAlert state={alert} />
        </form>
      </main>

      {/* Celular: total y primaria siempre a la mano (la de la barra de arriba se oculta). */}
      <div className="bg-background fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden">
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">
            {items > 0 ? `${items} ${items === 1 ? 'producto' : 'productos'}` : 'Sin productos'}
          </p>
          <p className="text-foreground truncate text-lg font-semibold tabular-nums">
            {formatCurrency(totals.total)}
          </p>
        </div>
        <Button type="submit" form={FORM_ID} size="lg" disabled={pending}>
          {pending ? 'Guardando…' : ordered ? 'Enviar pedido' : 'Guardar cotización'}
        </Button>
      </div>

      <QuickCustomerModal
        initial={quick}
        customers={customers}
        customerTypes={data.customerTypes}
        zones={data.zones}
        createAction={createPortalCustomerAction}
        submitLabel="Dar de alta y seguir"
        description="Lo básico para levantarle el pedido; el crédito lo decide la oficina."
        onOpenChange={(o) => {
          if (!o) setQuick(null);
        }}
        onCreated={(created: QuickCustomer) => {
          setQuick(null);
          setExtraCustomers((list) => [
            ...list,
            {
              id: created.id,
              folio: created.folio,
              name: created.name,
              contactName: null,
              phone: created.phone,
              address: created.address,
              mapsUrl: null,
              zone: null,
              typeName: created.typeName,
              imageUrl: null,
              creditLimit: 0,
              creditDays: 0,
              balance: 0,
              overdue: 0,
              lastSaleDate: null,
              pendingOrders: 0,
            },
          ]);
          void selectCustomer(created.id);
        }}
        onUseExisting={(id) => {
          setQuick(null);
          void selectCustomer(id);
        }}
      />
    </>
  );
}

/** Una presentación del catálogo: su precio y «Agregar» o el stepper. */
function PresentationRow({
  presentation: x,
  baseUnit,
  qty,
  onChange,
}: {
  presentation: PortalPresentation;
  baseUnit: string;
  qty: number;
  onChange: (qty: number) => void;
}) {
  const label = `${x.name} (${formatNumber(x.factor)} ${unitLabel(baseUnit, x.factor)})`;
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="text-text-primary block truncate text-sm">{label}</span>
        <span className="text-text-tertiary block text-xs tabular-nums">
          {formatCurrency(x.price)}
          {x.source === 'especial' && ' · su precio'}
          {!x.available && <span className="text-destructive"> · Agotado</span>}
        </span>
      </span>
      {qty > 0 ? (
        <QtyStepper value={qty} label={label} onChange={onChange} />
      ) : x.available ? (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(1)}>
          <Plus className="size-3.5" strokeWidth={1.5} />
          Agregar
        </Button>
      ) : (
        <span className="text-text-disabled shrink-0 text-xs">Sin existencia</span>
      )}
    </li>
  );
}

/** − cantidad +: la cantidad se escribe o se mueve de uno en uno; en cero sale del pedido. */
function QtyStepper({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (qty: number) => void;
}) {
  // Lo escrito vive solo mientras el campo tiene el foco; al salir se aplica.
  const [draft, setDraft] = React.useState<string | null>(null);

  return (
    <span className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={`Quitar uno de ${label}`}
        onClick={() => onChange(Math.max(value - 1, 0))}
      >
        <Minus className="size-3.5" strokeWidth={1.5} />
      </Button>
      <Input
        value={draft ?? String(value)}
        onFocus={() => setDraft(String(value))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const n = Number((draft ?? '').replace(',', '.'));
          setDraft(null);
          if (draft !== null && draft.trim() !== '' && Number.isFinite(n) && n >= 0) onChange(n);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        inputMode="decimal"
        aria-label={`Cantidad de ${label}`}
        className="h-8 w-14 px-1 text-center tabular-nums"
      />
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={`Agregar uno de ${label}`}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-3.5" strokeWidth={1.5} />
      </Button>
    </span>
  );
}

/**
 * Buscador de clientes del portal: por negocio, encargado, folio o teléfono
 * (cualquier formato o los últimos 4 dígitos), con lo que debe a la vista.
 * Con `onCreate` ofrece dar de alta al cliente con lo escrito.
 */
function PortalCustomerPicker({
  customers,
  value,
  invalid,
  onChange,
  onCreate,
}: {
  customers: PortalCustomer[];
  value: string;
  invalid: boolean;
  onChange: (customer: PortalCustomer) => void;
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
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{c.name}</span>
                      <span className="text-muted-foreground block truncate text-xs tabular-nums">
                        {[
                          c.phone ? formatPhone(c.phone) : null,
                          c.contactName,
                          c.zone ? `zona ${c.zone.name}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    {c.balance > 0 && (
                      <span
                        className={cn(
                          'shrink-0 text-xs tabular-nums',
                          c.overdue > 0 ? 'text-destructive' : 'text-muted-foreground',
                        )}
                      >
                        debe {formatCurrency(c.balance)}
                      </span>
                    )}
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
                    ? `Dar de alta un cliente con el ${formatPhone(query) || query.trim()}`
                    : `Dar de alta «${query.trim()}»`}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
