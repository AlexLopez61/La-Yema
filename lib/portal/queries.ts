import 'server-only';

import { CUSTOMER_BUCKET } from '@/lib/customers/model';
import type { CustomerAddress } from '@/lib/customers/addresses';
import type { PriceSource } from '@/lib/finance/pricing';
import { getInventoryEnabled } from '@/lib/inventory/settings';
import { toOrderRow } from '@/lib/orders/queries';
import type {
  PortalCustomer,
  PortalCustomerDetail,
  PortalNoteContext,
  PortalOrder,
  PortalOrderDetail,
  PortalOrderLine,
  PortalProduct,
  PortalReceivable,
} from '@/lib/portal/model';
import { PRODUCT_BUCKET } from '@/lib/products/model';
import { isQuoteStatus, type SalePaymentMethod } from '@/lib/quotes/model';
import type { DeliveryKind, DeliveryStatus } from '@/lib/sales/model';
import { signedImageUrls } from '@/lib/storage/images';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

/**
 * Lecturas del portal de vendedores: una RPC por pantalla (SECURITY DEFINER con
 * `portal.pedidos`), así el vendedor ve lo que el portal le muestra y nada más
 * de cada tabla. Las fotos se firman con su sesión (los buckets se leen con
 * cualquier usuario activo).
 */

type Obj = { [key: string]: Json | undefined };

function obj(data: Json | null | undefined): Obj {
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Obj) : {};
}
function list(data: Json | null | undefined): Obj[] {
  return Array.isArray(data) ? data.map(obj) : [];
}
const num = (v: Json | undefined): number => Number(v ?? 0);
const str = (v: Json | undefined): string => (typeof v === 'string' ? v : String(v ?? ''));
const strOrNull = (v: Json | undefined): string | null =>
  typeof v === 'string' && v !== '' ? v : null;

const PAYMENT_METHODS: SalePaymentMethod[] = ['efectivo', 'transferencia', 'tarjeta', 'credito'];
const DELIVERY_STATUSES: DeliveryStatus[] = [
  'por_entregar',
  'en_camino',
  'entregada',
  'no_entregada',
];
const PRICE_SOURCES: PriceSource[] = ['especial', 'mayoreo', 'general', 'manual'];

const paymentMethod = (v: Json | undefined) => PAYMENT_METHODS.find((m) => m === v) ?? null;
const deliveryKind = (v: Json | undefined): DeliveryKind | null =>
  v === 'mostrador' || v === 'domicilio' ? v : null;
const deliveryStatus = (v: Json | undefined) => DELIVERY_STATUSES.find((s) => s === v) ?? null;
const zoneOf = (id: Json | undefined, name: Json | undefined) =>
  typeof id === 'string' && typeof name === 'string' ? { id, name } : null;

/** El renglón de `orders` que devuelven las RPC del portal, con su token. */
function toPortalOrder(o: Obj): PortalOrder | null {
  const row = toOrderRow(o as unknown as Parameters<typeof toOrderRow>[0]);
  return row ? { ...row, publicToken: strOrNull(o.public_token) } : null;
}

/** Directorio: todos los clientes activos con su saldo y si ya tienen un pedido esperando. */
export async function listPortalCustomers(): Promise<PortalCustomer[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_customers');
  if (error) throw new Error(`portal_customers: ${error.message}`);
  const rows = list(data);
  const urls = await signedImageUrls(
    CUSTOMER_BUCKET,
    rows.map((r) => strOrNull(r.image_path)),
  );
  return rows.map((r) => {
    const path = strOrNull(r.image_path);
    return {
      id: str(r.id),
      folio: str(r.folio),
      name: str(r.name),
      contactName: strOrNull(r.contact_name),
      phone: strOrNull(r.phone),
      address: strOrNull(r.address),
      mapsUrl: strOrNull(r.maps_url),
      zone: zoneOf(r.zone_id, r.zone),
      typeName: str(r.customer_type),
      imageUrl: path ? (urls.get(path) ?? null) : null,
      creditLimit: num(r.credit_limit),
      creditDays: num(r.credit_days),
      balance: num(r.balance),
      overdue: num(r.overdue),
      lastSaleDate: strOrNull(r.last_sale_date),
      pendingOrders: num(r.pending_orders),
    };
  });
}

/** Ficha del cliente en el portal; null si no existe. */
export async function getPortalCustomer(id: string): Promise<PortalCustomerDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_customer', { p_customer_id: id });
  if (error?.message === 'customer_not_found') return null;
  if (error) throw new Error(`portal_customer: ${error.message}`);
  const o = obj(data);
  const c = obj(o.customer);
  const path = strOrNull(c.image_path);
  const urls = await signedImageUrls(CUSTOMER_BUCKET, [path]);

  const receivables: PortalReceivable[] = list(o.receivables).map((r) => ({
    saleId: str(r.sale_id),
    quoteId: strOrNull(r.quote_id),
    folio: str(r.folio),
    date: str(r.date),
    total: num(r.total),
    paidAmount: num(r.paid_amount),
    balance: num(r.balance),
    dueDate: strOrNull(r.due_date),
    nextDueDate: strOrNull(r.next_due_date),
    overdueAmount: num(r.overdue_amount),
    daysLate: num(r.days_late),
    pendingPayment: r.pending_payment === true,
  }));

  const addresses: CustomerAddress[] = list(o.addresses).map((a) => ({
    id: str(a.id),
    customerId: id,
    label: str(a.label),
    address: strOrNull(a.address),
    postalCode: strOrNull(a.postal_code),
    references: strOrNull(a.delivery_references),
    location: strOrNull(a.location),
    zone: zoneOf(a.zone_id, a.zone),
    isDefault: a.is_default === true,
  }));

  return {
    customer: {
      id: str(c.id),
      folio: str(c.folio),
      name: str(c.name),
      contactName: strOrNull(c.contact_name),
      phone: strOrNull(c.phone),
      email: strOrNull(c.email),
      address: strOrNull(c.address),
      postalCode: strOrNull(c.postal_code),
      mapsUrl: strOrNull(c.maps_url),
      zone: zoneOf(c.zone_id, c.zone),
      typeName: str(c.customer_type),
      branch: strOrNull(c.branch),
      imageUrl: path ? (urls.get(path) ?? null) : null,
      isActive: c.is_active === true,
      creditLimit: num(c.credit_limit),
      creditDays: num(c.credit_days),
      createdAt: str(c.created_at),
    },
    balance: num(o.balance),
    overdue: num(o.overdue),
    receivables,
    addresses,
    orders: list(o.orders).flatMap((r) => toPortalOrder(r) ?? []),
  };
}

/**
 * Catálogo con el precio de ese cliente (o el de lista) y si alcanza. Con el
 * control de inventario apagado (0039) todo se puede pedir: nada se agota.
 */
export async function getPortalCatalog(customerId: string | null): Promise<PortalProduct[]> {
  const supabase = await createClient();
  const [{ data, error }, inventoryEnabled] = await Promise.all([
    supabase.rpc('portal_catalog', { p_customer_id: customerId ?? undefined }),
    getInventoryEnabled(),
  ]);
  if (error) throw new Error(`portal_catalog: ${error.message}`);
  const rows = list(data);
  const paths = rows.flatMap((p) => [
    strOrNull(p.image_path),
    ...list(p.presentations).map((x) => strOrNull(x.image_path)),
  ]);
  const urls = await signedImageUrls(PRODUCT_BUCKET, paths);
  const url = (v: Json | undefined) => {
    const path = strOrNull(v);
    return path ? (urls.get(path) ?? null) : null;
  };
  return rows.map((p) => {
    const productImage = url(p.image_path);
    return {
      id: str(p.id),
      name: str(p.name),
      baseUnit: str(p.base_unit),
      imageUrl: productImage,
      presentations: list(p.presentations).map((x) => ({
        id: str(x.id),
        name: str(x.name),
        factor: num(x.factor),
        imageUrl: url(x.image_path),
        isDefault: x.is_default === true,
        price: num(x.price),
        source: PRICE_SOURCES.find((s) => s === x.source) ?? 'general',
        available: !inventoryEnabled || x.available === true,
      })),
    };
  });
}

/** Catálogo con su precio, direcciones y crédito del cliente; null si no existe. */
export async function getPortalNoteContext(customerId: string): Promise<PortalNoteContext | null> {
  const [products, detail] = await Promise.all([
    getPortalCatalog(customerId),
    getPortalCustomer(customerId),
  ]);
  if (!detail) return null;
  return {
    customerId,
    products,
    addresses: detail.addresses,
    credit: {
      limit: detail.customer.creditLimit,
      days: detail.customer.creditDays,
      balance: detail.balance,
      overdue: detail.overdue,
    },
    waiting: detail.orders
      .filter((o) => o.stage === 'pedido')
      .map((o) => ({
        folio: o.quote?.folio ?? '',
        createdByName: o.createdByName,
        total: o.total,
      })),
  };
}

/** «Mis pedidos»: lo abierto siempre y lo demás si cae en el periodo. */
export async function listPortalOrders(period: {
  from: string;
  to: string;
}): Promise<PortalOrder[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_orders', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`portal_orders: ${error.message}`);
  return list(data).flatMap((r) => toPortalOrder(r) ?? []);
}

/** Un pedido completo; null si no existe. */
export async function getPortalOrder(id: string): Promise<PortalOrderDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_order', { p_id: id });
  if (error?.message === 'order_not_found') return null;
  if (error) throw new Error(`portal_order: ${error.message}`);
  const o = obj(data);
  const order = toPortalOrder(obj(o.order));
  if (!order) return null;
  const q = o.quote ? obj(o.quote) : null;
  const quoteStatus = q ? strOrNull(q.status) : null;
  const s = o.sale ? obj(o.sale) : null;

  const rawLines = list(o.lines);
  const urls = await signedImageUrls(
    PRODUCT_BUCKET,
    rawLines.map((l) => strOrNull(l.image_path)),
  );
  const lines: PortalOrderLine[] = rawLines.map((l) => {
    const path = strOrNull(l.image_path);
    return {
      presentationId: str(l.presentation_id),
      productName: str(l.product_name),
      presentationName: str(l.presentation_name),
      baseUnit: str(l.base_unit),
      factor: num(l.factor),
      qty: num(l.qty),
      unitPrice: num(l.unit_price),
      lineDiscountPct: num(l.line_discount_pct),
      subtotal: num(l.subtotal),
      imageUrl: path ? (urls.get(path) ?? null) : null,
    };
  });

  return {
    order,
    lines,
    quote:
      q && isQuoteStatus(quoteStatus)
        ? {
            id: str(q.id),
            folio: str(q.folio),
            status: quoteStatus,
            date: str(q.date),
            validUntil: str(q.valid_until),
            publicToken: str(q.public_token),
            notes: strOrNull(q.notes),
            proposedPayment: paymentMethod(q.proposed_payment),
            subtotal: num(q.subtotal),
            globalDiscount: num(q.global_discount),
            total: num(q.total),
            delivery: {
              kind: deliveryKind(q.delivery_kind),
              date: strOrNull(q.delivery_date),
              addressId: strOrNull(q.delivery_address_id),
              zoneId: strOrNull(q.delivery_zone_id),
              address: strOrNull(q.address),
              references: strOrNull(q.delivery_references),
              location: strOrNull(q.location),
            },
            orderedAt: strOrNull(q.ordered_at),
            mine: q.mine === true,
            editable: q.editable === true,
          }
        : null,
    sale: s
      ? {
          id: str(s.id),
          folio: str(s.folio),
          date: str(s.date),
          cancelled: s.status === 'cancelada',
          subtotal: num(s.subtotal),
          globalDiscount: num(s.global_discount),
          total: num(s.total),
          paidAmount: num(s.paid_amount),
          paymentMethod: paymentMethod(s.payment_method),
          pendingPayment: s.pending_payment === true,
          dueDate: strOrNull(s.due_date),
          delivery: {
            kind: deliveryKind(s.delivery_kind),
            status: deliveryStatus(s.delivery_status),
            date: strOrNull(s.delivery_date),
            deliveredAt: strOrNull(s.delivered_at),
            receivedBy: strOrNull(s.delivery_received_by),
            address: strOrNull(s.delivery_address),
            references: strOrNull(s.delivery_references),
            location: strOrNull(s.delivery_location),
          },
          notes: strOrNull(s.notes),
        }
      : null,
  };
}
