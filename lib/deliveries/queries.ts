import 'server-only';

import type {
  AssignChoices,
  DeliveryBoard,
  DeliveryEvent,
  DeliveryEventKind,
  DeliveryInbox,
  DeliveryLine,
  DeliveryRoute,
  DeliverySettings,
  DeliveryStop,
  DriverOption,
  RouteSettlements,
  RouteStatus,
  UnsettledRoute,
  VehicleRow,
} from '@/lib/deliveries/model';
import {
  inboxStops,
  isDebtPaymentMethod,
  isFailedReason,
  sameAddressText,
} from '@/lib/deliveries/model';
import { toOnRouteCash } from '@/lib/cash/model';
import type { MoneyMethod } from '@/lib/finance/money';
import { parseMapCoordinates, type Coordinates } from '@/lib/locations/model';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import type { DeliveryStatus } from '@/lib/sales/model';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

/** Bucket privado de la 0014: pruebas de entrega y fotos de camionetas. */
export const DELIVERY_BUCKET = 'entregas';
const SIGNED_URL_SECONDS = 60 * 60;

type Obj = Record<string, Json | undefined>;

const asObj = (v: Json | undefined): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const asArr = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);
const str = (v: Json | undefined): string | null => (typeof v === 'string' ? v : null);
const num = (v: Json | undefined): number => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Json | undefined): number | null =>
  v === null || v === undefined ? null : Number(v);

/** URLs firmadas para una lista de rutas del bucket (las que fallen quedan en null). */
async function signedUrls(paths: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(DELIVERY_BUCKET)
    .createSignedUrls(unique, SIGNED_URL_SECONDS);
  if (error) {
    console.error('deliveries: signed urls', error.message);
    return out;
  }
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}

function firstPoint(...links: (string | null)[]): Coordinates | null {
  for (const link of links) {
    const point = parseMapCoordinates(link);
    if (point) return point;
  }
  return null;
}

function toEvent(raw: Json): DeliveryEvent {
  const e = asObj(raw);
  const lat = numOrNull(e.lat);
  const lng = numOrNull(e.lng);
  return {
    kind: str(e.kind) as DeliveryEventKind,
    at: str(e.at) ?? '',
    by: str(e.by),
    routeId: str(e.route_id),
    reason: str(e.reason),
    notes: str(e.notes),
    amount: numOrNull(e.amount),
    method: str(e.method) as MoneyMethod | null,
    point: lat !== null && lng !== null ? { lat, lng } : null,
    details: asObj(e.details) as Record<string, unknown>,
  };
}

function toLine(raw: Json): DeliveryLine {
  const l = asObj(raw);
  return {
    productId: str(l.product_id) ?? '',
    productName: str(l.product_name) ?? '',
    baseUnit: str(l.base_unit) ?? '',
    presentationId: str(l.presentation_id) ?? '',
    presentationName: str(l.presentation_name) ?? '',
    qty: num(l.qty),
    factor: num(l.factor),
  };
}

function toStop(raw: Json, date: string, today: string, urls: Map<string, string>): DeliveryStop {
  const s = asObj(raw);
  const customer = asObj(s.customer);
  const zone = s.zone ? asObj(s.zone) : null;
  const rawStatus = str(s.status) as DeliveryStatus;
  const deliveryDate = str(s.delivery_date) ?? date;
  const statusAt = str(s.status_at);
  // «En camino» es de un momento: si se marcó otro día y nadie la cerró, hoy
  // cuenta como por entregar (y atrasada), no como el viaje en curso.
  const staleTransit =
    rawStatus === 'en_camino' && Boolean(statusAt) && mexicoDate(statusAt!) < today;
  const status: DeliveryStatus = staleTransit ? 'por_entregar' : rawStatus;
  const location = str(s.location);
  const addressLocation = str(s.address_location);
  const address = str(s.address);
  // El punto del cliente es el de su dirección principal: solo sirve si la
  // parada va ahí (o no trae dirección). Una dirección escrita a mano sin
  // ubicación se navega por su texto, no a la casa principal (0036).
  const customerLocation = sameAddressText(address, str(s.customer_address))
    ? str(s.customer_location)
    : null;
  const total = num(s.total);
  const paid = num(s.paid);
  const signaturePath = str(s.signature_path);
  const photoPath = str(s.photo_path);
  const failed = str(s.failed_reason);
  return {
    saleId: str(s.sale_id) ?? '',
    folio: str(s.folio) ?? '',
    saleDate: str(s.sale_date) ?? deliveryDate,
    deliveryDate,
    status,
    statusAt,
    staleTransit,
    stopOrder: numOrNull(s.stop_order),
    late: (status === 'por_entregar' || status === 'en_camino') && deliveryDate < date,
    toReschedule: status === 'no_entregada' && Boolean(statusAt) && mexicoDate(statusAt!) < date,
    customer: {
      id: str(customer.id) ?? '',
      name: str(customer.name) ?? '',
      phone: str(customer.phone),
    },
    zone: zone ? { id: str(zone.id) ?? '', name: str(zone.name) ?? '' } : null,
    address,
    references: str(s.references),
    mapsUrl: location ?? addressLocation ?? customerLocation,
    point: firstPoint(location, addressLocation, customerLocation),
    paymentMethod: str(s.payment_method) as SalePaymentMethod,
    pendingPayment: s.pending_payment === true,
    total,
    paid,
    balance: Math.round((total - paid) * 100) / 100,
    deliveredAt: str(s.delivered_at),
    deliveredBy: str(s.delivered_by),
    receivedBy: str(s.received_by),
    signatureUrl: signaturePath ? (urls.get(signaturePath) ?? null) : null,
    photoUrl: photoPath ? (urls.get(photoPath) ?? null) : null,
    failedReason: isFailedReason(failed) ? failed : null,
    notes: str(s.notes),
    lines: asArr(s.lines).map(toLine),
    events: asArr(s.events).map(toEvent),
  };
}

/** YYYY-MM-DD en la hora de México de un timestamp. */
function mexicoDate(timestamp: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp));
}

function toSettings(raw: Json | undefined): DeliverySettings {
  const s = asObj(raw);
  return {
    photoRequired: s.photo_required === true,
    signatureRequired: s.signature_required === true,
  };
}

/**
 * Tablero del día (`delivery_board`): con `entregas.ver` o `entregas.despachar`
 * llegan todas las camionetas; con `entregas.marcar`, solo la que maneja el
 * usuario. Las fotos y firmas llegan como URLs firmadas por una hora.
 */
export async function getDeliveryBoard(date: string): Promise<DeliveryBoard> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('delivery_board', { p_date: date });
  if (error) throw new Error(`delivery_board: ${error.message}`);

  const board = asObj(data);
  const today = str(board.today) ?? date;
  const rawRoutes = asArr(board.routes).map(asObj);
  const urls = await signedUrls(
    rawRoutes.flatMap((r) => [
      str(asObj(r.vehicle).photo_path),
      ...asArr(r.stops).flatMap((s) => [str(asObj(s).signature_path), str(asObj(s).photo_path)]),
      ...asArr(r.expenses).map((e) => str(asObj(e).receipt_path)),
    ]),
  );

  const routes: DeliveryRoute[] = rawRoutes.map((r) => {
    const v = asObj(r.vehicle);
    const driver = r.driver ? asObj(r.driver) : null;
    const info = r.route ? asObj(r.route) : null;
    const collected = asObj(r.collected);
    const photoPath = str(v.photo_path);
    return {
      vehicle: {
        id: str(v.id) ?? '',
        name: str(v.name) ?? '',
        brand: str(v.brand),
        model: str(v.model),
        year: numOrNull(v.year),
        plates: str(v.plates),
        color: str(v.color),
        photoUrl: photoPath ? (urls.get(photoPath) ?? null) : null,
        isActive: v.is_active !== false,
      },
      driver: driver
        ? { id: str(driver.id) ?? '', name: str(driver.name) ?? '', debt: num(driver.debt) }
        : null,
      route: info
        ? {
            id: str(info.id) ?? '',
            status: (str(info.status) ?? 'planeada') as RouteStatus,
            loadedAt: str(info.loaded_at),
            startedAt: str(info.started_at),
            finishedAt: str(info.finished_at),
            cashExpected: numOrNull(info.cash_expected),
            cashCounted: numOrNull(info.cash_counted),
            cashDifference: numOrNull(info.cash_difference),
            settledAt: str(info.settled_at),
            settledBy: str(info.settled_by),
            settlementNotes: str(info.settlement_notes),
            floatAmount: num(info.float_amount),
            floatGivenAt: str(info.float_given_at),
            floatGivenBy: str(info.float_given_by),
            floatLocked: info.float_locked === true,
            cashCollected: numOrNull(info.cash_collected),
            cashSpent: numOrNull(info.cash_spent),
            settleLocked: info.settle_locked === true,
            viaSettlement: info.cash_via_settlement !== false,
          }
        : null,
      collected: {
        efectivo: num(collected.efectivo),
        transferencia: num(collected.transferencia),
        tarjeta: num(collected.tarjeta),
      },
      expenses: asArr(r.expenses).map((raw) => {
        const e = asObj(raw);
        const receipt = str(e.receipt_path);
        return {
          id: str(e.id) ?? '',
          label: str(e.label) ?? 'Gasto',
          amount: num(e.amount),
          notes: str(e.notes),
          receiptUrl: receipt ? (urls.get(receipt) ?? null) : null,
          createdAt: str(e.created_at) ?? '',
          by: str(e.by),
        };
      }),
      stops: asArr(r.stops).map((s) => toStop(s, date, today, urls)),
    };
  });

  return {
    date: str(board.date) ?? date,
    today,
    settings: toSettings(board.settings),
    routes,
    unsettled: asArr(board.unsettled).map(toUnsettled),
  };
}

function toUnsettled(raw: Json): UnsettledRoute {
  const u = asObj(raw);
  const v = asObj(u.vehicle);
  return {
    routeId: str(u.route_id) ?? '',
    date: str(u.date) ?? '',
    status: (str(u.status) ?? 'planeada') as RouteStatus,
    vehicle: { id: str(v.id) ?? '', name: str(v.name) ?? '' },
    driver: str(u.driver),
    driverId: str(u.driver_id),
    amount: num(u.amount),
  };
}

/**
 * Liquidaciones del periodo, lo que traen los repartidores y sus adeudos (RPC
 * `route_settlements`, con `entregas.despachar` o `caja.ver`).
 */
export async function getRouteSettlements(
  from: string,
  to: string,
): Promise<RouteSettlements | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('route_settlements', { p_from: from, p_to: to });
  // Sin la 0033 la pestaña no se muestra (la página no truena).
  if (error) {
    console.error('route_settlements', error.message);
    return null;
  }
  const o = asObj(data);
  return {
    routes: asArr(o.routes).map((raw) => {
      const r = asObj(raw);
      const v = asObj(r.vehicle);
      const d = r.driver ? asObj(r.driver) : null;
      return {
        id: str(r.id) ?? '',
        date: str(r.date) ?? '',
        status: (str(r.status) ?? 'planeada') as RouteStatus,
        vehicle: { id: str(v.id) ?? '', name: str(v.name) ?? '' },
        driver: d ? { id: str(d.id) ?? '', name: str(d.name) ?? '' } : null,
        float: num(r.float),
        collected: num(r.collected),
        spent: num(r.spent),
        expected: num(r.expected),
        counted: numOrNull(r.counted),
        difference: numOrNull(r.difference),
        otherMethods: num(r.other_methods),
        settledAt: str(r.settled_at),
        settledBy: str(r.settled_by),
        notes: str(r.notes),
        viaSettlement: r.via_settlement !== false,
        settleLocked: r.settle_locked === true,
      };
    }),
    onRoute: toOnRouteCash(o.on_route),
    debts: asArr(o.debts).map((raw) => {
      const d = asObj(raw);
      const driver = asObj(d.driver);
      return {
        driver: { id: str(driver.id) ?? '', name: str(driver.name) ?? '' },
        balance: num(d.balance),
        entries: asArr(d.entries).map((rawEntry) => {
          const e = asObj(rawEntry);
          const route = e.route ? asObj(e.route) : null;
          const method = str(e.method);
          return {
            id: str(e.id) ?? '',
            kind: e.kind === 'pago' ? ('pago' as const) : ('faltante' as const),
            amount: num(e.amount),
            method: isDebtPaymentMethod(method) ? method : null,
            notes: str(e.notes),
            createdAt: str(e.created_at) ?? '',
            by: str(e.by),
            route: route
              ? { date: str(route.date) ?? '', vehicle: str(route.vehicle) ?? '' }
              : null,
            locked: e.locked === true,
          };
        }),
      };
    }),
  };
}

/**
 * El buzón de Entregas (RPC `delivery_orders`, 0034): pedidos a domicilio por
 * entregar con o sin repartidor, las camionetas activas y las rutas ya
 * creadas. null si la RPC no existe todavía (sin la 0034 la pestaña no sale).
 */
export async function getDeliveryInbox(): Promise<DeliveryInbox | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('delivery_orders');
  if (error) {
    console.error('delivery_orders', error.message);
    return null;
  }
  const o = asObj(data);
  const rawVehicles = asArr(o.vehicles).map(asObj);
  const urls = await signedUrls(rawVehicles.map((v) => str(v.photo_path)));
  return {
    today: str(o.today) ?? '',
    orders: asArr(o.orders).map((raw) => {
      const s = asObj(raw);
      const v = s.vehicle ? asObj(s.vehicle) : null;
      const c = asObj(s.customer);
      const z = s.zone ? asObj(s.zone) : null;
      return {
        saleId: str(s.sale_id) ?? '',
        folio: str(s.folio) ?? '',
        saleDate: str(s.sale_date) ?? '',
        deliveryDate: str(s.delivery_date) ?? '',
        status: (str(s.status) ?? 'por_entregar') as DeliveryStatus,
        createdAt: str(s.created_at) ?? '',
        vehicle: v ? { id: str(v.id) ?? '', name: str(v.name) ?? '' } : null,
        driver: str(s.driver),
        customer: { id: str(c.id) ?? '', name: str(c.name) ?? '', phone: str(c.phone) },
        zone: z ? { id: str(z.id) ?? '', name: str(z.name) ?? '' } : null,
        address: str(s.address),
        references: str(s.references),
        total: num(s.total),
        paid: num(s.paid),
        pendingPayment: s.pending_payment === true,
        paymentMethod: (str(s.payment_method) ?? 'efectivo') as SalePaymentMethod,
        seller: str(s.seller),
        lines: asArr(s.lines).map((rawLine) => {
          const l = asObj(rawLine);
          return {
            productName: str(l.product_name) ?? '',
            presentationName: str(l.presentation_name) ?? '',
            qty: num(l.qty),
          };
        }),
      };
    }),
    vehicles: rawVehicles.map((v) => {
      const d = v.driver ? asObj(v.driver) : null;
      const photo = str(v.photo_path);
      return {
        id: str(v.id) ?? '',
        name: str(v.name) ?? '',
        photoUrl: photo ? (urls.get(photo) ?? null) : null,
        driver: d ? { id: str(d.id) ?? '', name: str(d.name) ?? '' } : null,
      };
    }),
    routes: asArr(o.routes).map((raw) => {
      const r = asObj(raw);
      return {
        vehicleId: str(r.vehicle_id) ?? '',
        date: str(r.date) ?? '',
        status: (str(r.status) ?? 'planeada') as RouteStatus,
        driver: str(r.driver),
      };
    }),
  };
}

/**
 * Para elegir quién entrega al generar un pedido (Alex 10/11/2026): las
 * camionetas del buzón con sus rutas, cuántas paradas lleva cada una por día
 * y quién puede manejar. null si no se pudo leer.
 */
export async function getAssignChoices(): Promise<AssignChoices | null> {
  const loaded = await Promise.all([getDeliveryInbox(), listDriverOptions()]).catch(() => null);
  const inbox = loaded?.[0];
  if (!loaded || !inbox) return null;
  return {
    today: inbox.today,
    vehicles: inbox.vehicles,
    routes: inbox.routes,
    stops: inboxStops(inbox),
    drivers: loaded[1],
  };
}

/** Reglas de entrega vigentes (foto y firma obligatorias). */
export async function getDeliverySettings(): Promise<DeliverySettings> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('delivery_settings');
  if (error) throw new Error(`delivery_settings: ${error.message}`);
  return toSettings(data);
}

/** Camionetas (activas e inactivas) con su conductor y entregas pendientes. */
export async function listVehicles(): Promise<VehicleRow[]> {
  const supabase = await createClient();
  const [vehicles, pending] = await Promise.all([
    supabase
      .from('warehouses')
      .select(
        'id, name, brand, model, year, plates, color, photo_path, notes, is_active, driver:profiles!warehouses_driver_id_fkey ( id, full_name )',
      )
      .eq('kind', 'vehiculo')
      .order('is_active', { ascending: false })
      .order('name'),
    // Sin permiso de ventas la RLS devuelve vacío: el conteo queda en cero.
    supabase
      .from('sales')
      .select('vehicle_id')
      .eq('delivery_kind', 'domicilio')
      .eq('status', 'activa')
      .neq('delivery_status', 'entregada'),
  ]);
  if (vehicles.error) throw new Error(`vehicles: ${vehicles.error.message}`);

  const counts = new Map<string, number>();
  for (const s of pending.data ?? []) {
    if (s.vehicle_id) counts.set(s.vehicle_id, (counts.get(s.vehicle_id) ?? 0) + 1);
  }
  const urls = await signedUrls((vehicles.data ?? []).map((v) => v.photo_path));

  return (vehicles.data ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    brand: v.brand,
    model: v.model,
    year: v.year,
    plates: v.plates,
    color: v.color,
    notes: v.notes,
    photoPath: v.photo_path,
    photoUrl: v.photo_path ? (urls.get(v.photo_path) ?? null) : null,
    isActive: v.is_active,
    driver: v.driver ? { id: v.driver.id, name: v.driver.full_name } : null,
    pendingDeliveries: counts.get(v.id) ?? 0,
  }));
}

/** Usuarios activos que pueden manejar una camioneta (primero los repartidores). */
export async function listDriverOptions(): Promise<DriverOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, roles ( code, name, is_active, role_permissions ( permission_key ) )')
    .eq('is_active', true)
    .order('full_name');
  if (error) throw new Error(`drivers: ${error.message}`);
  return (
    (data ?? [])
      // Solo quien puede abrir Mi ruta (`entregas.marcar`): con otro conductor,
      // nadie vería en la calle las entregas de esa camioneta.
      .filter(
        (p) =>
          p.roles?.is_active &&
          (p.roles.role_permissions ?? []).some((rp) => rp.permission_key === 'entregas.marcar'),
      )
      .map((p) => ({
        id: p.id,
        name: p.full_name,
        role: p.roles?.name ?? '',
        isDriver: p.roles?.code === 'repartidor',
      }))
      .sort((a, b) => Number(b.isDriver) - Number(a.isDriver) || a.name.localeCompare(b.name, 'es'))
  );
}

// ---------------------------------------------------------------------------
// Comprobante de entrega
// ---------------------------------------------------------------------------

export type DeliveryReceipt = {
  saleId: string;
  folio: string;
  saleDate: string;
  cancelled: boolean;
  deliveryStatus: DeliveryStatus;
  deliveryDate: string | null;
  customer: { name: string; contactName: string | null; phone: string | null };
  address: string | null;
  references: string | null;
  vehicle: { name: string; plates: string | null; brand: string | null; model: string | null };
  deliveredAt: string | null;
  deliveredBy: string | null;
  receivedBy: string | null;
  notes: string | null;
  location: Coordinates | null;
  globalDiscount: number;
  total: number;
  paid: number;
  paymentMethod: SalePaymentMethod;
  pendingPayment: boolean;
  lines: {
    productName: string;
    presentationName: string;
    baseUnit: string;
    qty: number;
    factor: number;
    unitPrice: number;
    lineDiscountPct: number;
    subtotal: number;
  }[];
  /** Imágenes como data URL para incrustarlas en el PDF. */
  signature: string | null;
  photo: string | null;
};

async function downloadDataUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(DELIVERY_BUCKET).download(path);
  if (error || !data) return null;
  const buffer = Buffer.from(await data.arrayBuffer());
  const type = data.type || (path.endsWith('.png') ? 'image/png' : 'image/jpeg');
  return `data:${type};base64,${buffer.toString('base64')}`;
}

/** Datos del comprobante (RPC `delivery_receipt`); null si no existe o no hay permiso. */
export async function getDeliveryReceipt(saleId: string): Promise<DeliveryReceipt | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('delivery_receipt', { p_sale_id: saleId });
  if (error || !data) return null;
  const r = asObj(data);
  const customer = asObj(r.customer);
  const vehicle = asObj(r.vehicle);
  const location = r.location ? asObj(r.location) : null;
  const [signature, photo] = await Promise.all([
    downloadDataUrl(str(r.signature_path)),
    downloadDataUrl(str(r.photo_path)),
  ]);
  return {
    saleId: str(r.sale_id) ?? saleId,
    folio: str(r.folio) ?? '',
    saleDate: str(r.sale_date) ?? '',
    cancelled: str(r.status) === 'cancelada',
    deliveryStatus: str(r.delivery_status) as DeliveryStatus,
    deliveryDate: str(r.delivery_date),
    customer: {
      name: str(customer.name) ?? '',
      contactName: str(customer.contact_name),
      phone: str(customer.phone),
    },
    address: str(r.address),
    references: str(r.references),
    vehicle: {
      name: str(vehicle.name) ?? '',
      plates: str(vehicle.plates),
      brand: str(vehicle.brand),
      model: str(vehicle.model),
    },
    deliveredAt: str(r.delivered_at),
    deliveredBy: str(r.delivered_by),
    receivedBy: str(r.received_by),
    notes: str(r.notes),
    location:
      location && location.lat !== null && location.lng !== null
        ? { lat: num(location.lat), lng: num(location.lng) }
        : null,
    globalDiscount: num(r.global_discount),
    total: num(r.total),
    paid: num(r.paid),
    paymentMethod: str(r.payment_method) as SalePaymentMethod,
    pendingPayment: r.pending_payment === true,
    lines: asArr(r.lines).map((raw) => {
      const l = asObj(raw);
      return {
        productName: str(l.product_name) ?? '',
        presentationName: str(l.presentation_name) ?? '',
        baseUnit: str(l.base_unit) ?? '',
        qty: num(l.qty),
        factor: num(l.factor),
        unitPrice: num(l.unit_price),
        lineDiscountPct: num(l.line_discount_pct),
        subtotal: num(l.subtotal),
      };
    }),
    signature,
    photo,
  };
}
