import 'server-only';

import type { Route } from 'next';

import type { InitialDeliveryAddress } from '@/components/customers/AddressPicker';
import { todayIsoEnMexico } from '@/lib/i18n/formatters';
import { officeOrderFormHref } from '@/lib/navigation';
import type { PortalCustomer, PortalNoteContext, PortalOrderDetail } from '@/lib/portal/model';
import { getPortalNoteContext, getPortalOrder, listPortalCustomers } from '@/lib/portal/queries';
import { listActiveZones } from '@/lib/quotes/formData';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import { createClient } from '@/lib/supabase/server';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A dónde va quien también es la oficina (el Vendedor admin) cuando llega a la
 * captura del portal: al formulario de la oficina, donde puede cambiar precios
 * (Alex 11/11/2026). Así un enlace viejo, guardado o del historial tampoco lo
 * deja en el formulario del portal. null = se queda (el Vendedor).
 *
 * - Nuevo (`/portal/nuevo`): `?tipo=cotizacion` → Nueva cotización; si no,
 *   Nuevo pedido. `?desde=` es un pedido del portal (cotización o venta): la
 *   oficina duplica su cotización, o abre con su cliente si no la tiene.
 * - Editar (`/portal/<id>/editar`): el formulario de la oficina; con `?pedido=1`
 *   («Mandar como pedido»), la ficha de la cotización con su conversión abierta.
 */
export async function officeFormRedirect(
  permissions: readonly string[],
  params:
    | { kind: 'nuevo'; tipo?: string; cliente?: string; desde?: string }
    | { kind: 'editar'; id: string; pedido?: string },
): Promise<Route | null> {
  const has = new Set(permissions);
  if (params.kind === 'editar') {
    if (!UUID.test(params.id)) return null;
    if (params.pedido === '1' && has.has('ventas.crear') && has.has('cotizaciones.ver')) {
      return `/cotizaciones?ver=${params.id}&convertir=1` as Route;
    }
    return officeOrderFormHref(has, { kind: 'editar', quoteId: params.id });
  }
  const kind = params.tipo === 'cotizacion' ? 'cotizacion' : 'pedido';
  if (!officeOrderFormHref(has, { kind })) return null;
  const source =
    params.desde && UUID.test(params.desde) ? await getPortalOrder(params.desde) : null;
  return officeOrderFormHref(has, {
    kind,
    desde: source?.quote?.id ?? null,
    cliente: params.cliente ?? source?.order.customer.id ?? null,
  });
}

/**
 * Nombre, precio y foto de lo que el pedido ya trae: dan la cara a un renglón
 * que salió del catálogo, que se conserva pero ya no se ofrece.
 */
export type PortalRetiredLine = {
  presentationId: string;
  productName: string;
  presentationName: string;
  unitPrice: number;
  imageUrl: string | null;
};

export type PortalFormInitial = {
  /** La cotización que se edita (suya y abierta); null = nueva. */
  quoteId: string | null;
  folio: string | null;
  customerId: string;
  ordered: boolean;
  /** Ya es pedido: al editarlo no regresa a cotización. */
  lockedOrdered: boolean;
  lines: { presentationId: string; qty: number }[];
  retired: PortalRetiredLine[];
  notes: string;
  proposedPayment: SalePaymentMethod | '';
  delivery: {
    kind: 'mostrador' | 'domicilio';
    /** YYYY-MM-DD. */
    date: string;
    address: InitialDeliveryAddress | null;
  };
};

export type PortalFormData = {
  customers: PortalCustomer[];
  zones: { id: string; name: string }[];
  /** Con `portal.clientes`, para el alta rápida. */
  customerTypes: { id: string; name: string }[];
  initial: PortalFormInitial;
  /** Catálogo, direcciones y crédito del cliente con el que abre (si lo hay). */
  context: PortalNoteContext | null;
  today: string;
};

/**
 * Datos de la captura del portal. `?cliente=` llega prellenado, `?tipo=`
 * elige cotización o pedido y `?desde=<pedido>` repite los productos de otro
 * pedido (con los precios de hoy). Al editar, la cotización debe ser suya y
 * seguir abierta: si no, null (la página regresa a su ficha).
 */
export async function loadPortalForm(
  options: { canCreateCustomers: boolean },
  params: {
    id?: string;
    cliente?: string;
    tipo?: string;
    desde?: string;
    pedido?: string;
  },
): Promise<PortalFormData | null> {
  const today = todayIsoEnMexico();
  const tomorrow = toIsoDate(addDays(parseIsoDate(today), 1));
  const supabase = await createClient();

  const editing = params.id && UUID.test(params.id) ? params.id : null;
  const from = !editing && params.desde && UUID.test(params.desde) ? params.desde : null;

  const [customers, zones, types, source] = await Promise.all([
    listPortalCustomers(),
    listActiveZones(),
    options.canCreateCustomers
      ? supabase.from('customer_types').select('id, name').eq('is_active', true).order('name')
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    editing ? getPortalOrder(editing) : from ? getPortalOrder(from) : Promise.resolve(null),
  ]);

  const known = new Set(customers.map((c) => c.id));
  let initial: PortalFormInitial = {
    quoteId: null,
    folio: null,
    customerId: params.cliente && known.has(params.cliente) ? params.cliente : '',
    ordered: params.tipo !== 'cotizacion',
    lockedOrdered: false,
    lines: [],
    retired: [],
    notes: '',
    proposedPayment: '',
    delivery: { kind: 'domicilio', date: tomorrow, address: null },
  };

  if (editing) {
    const quote = source?.quote;
    if (!source || !quote || !quote.editable || !quote.mine) return null;
    initial = fromOrder(source, {
      quoteId: quote.id,
      folio: quote.folio,
      ordered: Boolean(quote.orderedAt) || params.pedido === '1',
      lockedOrdered: Boolean(quote.orderedAt),
      today,
      tomorrow,
    });
  } else if (source) {
    // «Repetir pedido»: los mismos productos y la misma entrega, con fecha nueva.
    initial = {
      ...fromOrder(source, {
        quoteId: null,
        folio: null,
        ordered: params.tipo !== 'cotizacion',
        lockedOrdered: false,
        today,
        tomorrow,
      }),
      notes: '',
      retired: [],
    };
    if (!known.has(initial.customerId)) initial.customerId = '';
  }

  const context = initial.customerId ? await getPortalNoteContext(initial.customerId) : null;
  if (context && !editing) {
    // Repetir no arrastra lo que ya salió del catálogo.
    const catalog = new Set(context.products.flatMap((p) => p.presentations.map((x) => x.id)));
    initial.lines = initial.lines.filter((l) => catalog.has(l.presentationId));
  }

  return {
    customers,
    zones,
    customerTypes: types.data ?? [],
    initial,
    context,
    today,
  };
}

function fromOrder(
  source: PortalOrderDetail,
  o: {
    quoteId: string | null;
    folio: string | null;
    ordered: boolean;
    lockedOrdered: boolean;
    today: string;
    tomorrow: string;
  },
): PortalFormInitial {
  const quote = source.quote;
  const delivery = quote?.delivery;
  const date = delivery?.date && delivery.date >= o.today ? delivery.date : o.tomorrow;
  return {
    quoteId: o.quoteId,
    folio: o.folio,
    customerId: source.order.customer.id ?? '',
    ordered: o.ordered,
    lockedOrdered: o.lockedOrdered,
    lines: source.lines.map((l) => ({ presentationId: l.presentationId, qty: l.qty })),
    retired: source.lines.map((l) => ({
      presentationId: l.presentationId,
      productName: l.productName,
      presentationName: l.presentationName,
      unitPrice: l.unitPrice,
      imageUrl: l.imageUrl,
    })),
    notes: quote?.notes ?? '',
    proposedPayment: quote?.proposedPayment ?? '',
    delivery: {
      kind: delivery?.kind ?? 'domicilio',
      date,
      address:
        delivery?.kind === 'domicilio'
          ? {
              addressId: delivery.addressId,
              address: delivery.address,
              references: delivery.references,
              location: delivery.location,
              zoneId: delivery.zoneId,
            }
          : null,
    },
  };
}
