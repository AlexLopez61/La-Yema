import 'server-only';

import type { QuoteCustomerOption } from '@/components/quotes/QuoteForm';
import type { CurrentProfile } from '@/lib/auth/session';
import { listCustomers } from '@/lib/customers/queries';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { listStock, listWarehouses } from '@/lib/inventory/queries';
import { presentationOptions, type PresentationOption } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';
import {
  newQuoteValues,
  quoteToDeliveryInitial,
  quoteToFormValues,
  type NoteDeliveryInitial,
  type QuoteFormValues,
} from '@/lib/quotes/formValues';
import { getQuote } from '@/lib/quotes/queries';
import type { NoteCustomerCredit } from '@/lib/sales/model';
import { listCustomerCredit, listCustomerOverdueDays } from '@/lib/sales/queries';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Catálogos del formulario de cotización: clientes activos (más `keepCustomerId`,
 * el de la cotización que se edita aunque ya esté inactivo) y presentaciones
 * activas.
 */
export async function loadQuoteFormData(keepCustomerId?: string): Promise<{
  customers: QuoteCustomerOption[];
  presentations: PresentationOption[];
  zones: { id: string; name: string }[];
  customerTypes: { id: string; name: string }[];
}> {
  const supabase = await createClient();
  const [customers, products, zones, types] = await Promise.all([
    listCustomers(),
    listProducts(),
    listActiveZones(),
    supabase.from('customer_types').select('id, name').eq('is_active', true).order('name'),
  ]);
  return {
    zones,
    customerTypes: (types.data ?? []).map((t) => ({ id: t.id, name: t.name })),
    customers: customers
      .filter((c) => c.isActive || c.id === keepCustomerId)
      .map((c) => ({
        id: c.id,
        folio: c.folio,
        name: c.name,
        contactName: c.contactName,
        phone: c.phone,
        typeName: c.customerTypeName,
        address: c.address,
        mapsUrl: c.mapsUrl,
        zoneName: c.zoneName,
        imageUrl: c.imageUrl,
        tax: c.tax,
      })),
    presentations: presentationOptions(products),
  };
}

/** Zonas activas: direcciones nuevas y alta rápida de cliente. */
export async function listActiveZones(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('zones')
    .select('id, name')
    .eq('is_active', true)
    .order('name');
  return data ?? [];
}

/**
 * Lo que la nota necesita para vender directo: crédito de cada cliente
 * (límite, días, saldo y atrasos) y existencias por almacén. Las existencias solo
 * llegan con `inventario.ver`; sin eso la nota no muestra el aviso y valida
 * el servidor.
 */
export async function loadNoteSaleData(options: { canSeeStock: boolean }): Promise<{
  credit: Record<string, NoteCustomerCredit>;
  stock: Record<string, Record<string, number>>;
  minStock: Record<string, number>;
}> {
  const [customers, balances, overdueDays, stock] = await Promise.all([
    listCustomers(),
    listCustomerCredit(),
    listCustomerOverdueDays(),
    options.canSeeStock ? listStock() : Promise.resolve([]),
  ]);
  const balanceById = new Map(balances.map((b) => [b.customerId, b]));
  return {
    credit: Object.fromEntries(
      customers.map((c) => [
        c.id,
        {
          limit: c.creditLimit,
          days: c.creditDays,
          balance: balanceById.get(c.id)?.balance ?? 0,
          overdue: balanceById.get(c.id)?.overdueBalance ?? 0,
          overdueDays: overdueDays[c.id] ?? 0,
        },
      ]),
    ),
    stock: Object.fromEntries(stock.map((s) => [s.productId, s.byWarehouse])),
    minStock: Object.fromEntries(
      stock.filter((s) => s.minStock > 0).map((s) => [s.productId, s.minStock]),
    ),
  };
}

export type NoteOptions = {
  canSaveQuote: boolean;
  canSell: boolean;
  canSeeQuotes: boolean;
  canEditQuotes: boolean;
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  canExceedCredit: boolean;
  credit: Record<string, NoteCustomerCredit>;
  stock: Record<string, Record<string, number>>;
  /** productId → mínimo capturado (solo los que tienen uno). */
  minStock: Record<string, number>;
};

/**
 * Permisos, almacenes activos, crédito y existencias de la nota. `canSaveQuote`
 * es `cotizaciones.crear` en una nota nueva y `.editar` en una guardada.
 */
export async function loadNoteOptions(
  profile: CurrentProfile,
  canSaveQuote: boolean,
): Promise<NoteOptions> {
  const can = (key: CurrentProfile['permissions'][number]) => profile.permissions.includes(key);
  const [warehouses, sale] = await Promise.all([
    listWarehouses(),
    loadNoteSaleData({ canSeeStock: can('inventario.ver') }),
  ]);
  return {
    canSaveQuote,
    canSell: can('ventas.crear'),
    canSeeQuotes: can('cotizaciones.ver'),
    canEditQuotes: can('cotizaciones.editar'),
    warehouses: warehouses.filter((w) => w.isActive),
    defaultWarehouseId: profile.defaultWarehouseId,
    canExceedCredit: can('ventas.exceder_credito'),
    credit: sale.credit,
    stock: sale.stock,
    minStock: sale.minStock,
  };
}

/**
 * La nota nueva de `/ventas/nueva` y `/cotizaciones/nueva`: `?cliente=<id>`
 * llega prellenado desde la ficha del cliente y `?desde=<id>` duplica una
 * cotización (con fecha de hoy y precios automáticos).
 */
export async function loadNewNote(
  profile: CurrentProfile,
  params: { desde?: string; cliente?: string },
): Promise<{
  customers: QuoteCustomerOption[];
  presentations: PresentationOption[];
  zones: { id: string; name: string }[];
  customerTypes: { id: string; name: string }[];
  canChangePrice: boolean;
  initialValues: QuoteFormValues;
  initialDelivery: NoteDeliveryInitial | null;
  noteOptions: NoteOptions;
  /** Quien atiende: «Le atiende» en la vista previa. */
  sellerName: string;
}> {
  const today = todayIsoEnMexico();
  const { desde, cliente } = params;
  const [data, source, noteOptions] = await Promise.all([
    loadQuoteFormData(),
    desde && UUID.test(desde) ? getQuote(desde) : null,
    loadNoteOptions(profile, profile.permissions.includes('cotizaciones.crear')),
  ]);
  const customerIds = new Set(data.customers.map((c) => c.id));

  let initialValues = newQuoteValues(
    today,
    cliente && customerIds.has(cliente) ? cliente : undefined,
  );
  let initialDelivery: NoteDeliveryInitial | null = null;
  if (source) {
    initialValues = quoteToFormValues(source, {
      duplicate: true,
      today,
      availablePresentationIds: new Set(data.presentations.map((p) => p.id)),
    });
    if (!customerIds.has(initialValues.customerId)) initialValues.customerId = '';
    else initialDelivery = quoteToDeliveryInitial(source, today);
  }

  return {
    ...data,
    canChangePrice: profile.permissions.includes('ventas.cambiar_precio'),
    initialValues,
    initialDelivery,
    noteOptions,
    sellerName: profile.fullName,
  };
}
