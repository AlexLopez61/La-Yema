/**
 * Rutas de reparto: tipos y helpers compartidos por servidor y cliente (las
 * consultas viven en `queries.ts`, server-only).
 *
 * Una ruta es una camioneta en un día. Sus paradas son ventas a domicilio:
 * por entregar → en camino → entregada | no entregada. Todo lo que ve el
 * tablero y «Mi ruta» sale de la RPC `delivery_board` (0014).
 */

import type { OnRouteCash } from '@/lib/cash/model';
import type { MoneyMethod } from '@/lib/finance/money';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { phoneDigits } from '@/lib/customers/phone';
import type { Coordinates } from '@/lib/locations/model';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import type { DeliveryStatus } from '@/lib/sales/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';
import type { Database } from '@/types/database';

export type { DeliveryStatus } from '@/lib/sales/model';
export type { OnRouteCash } from '@/lib/cash/model';
export type RouteStatus = Database['public']['Enums']['delivery_route_status'];

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

export const FAILED_REASONS = [
  'ausente',
  'cerrado',
  'rechazo',
  'direccion',
  'tiempo',
  'otro',
] as const;
export type FailedReason = (typeof FAILED_REASONS)[number];

export const FAILED_REASON_LABEL: Record<FailedReason, string> = {
  ausente: 'No estaba el cliente',
  cerrado: 'Negocio cerrado',
  rechazo: 'No quiso recibir',
  direccion: 'No encontré la dirección',
  tiempo: 'No alcanzó el tiempo',
  otro: 'Otro motivo',
};

export function isFailedReason(value: unknown): value is FailedReason {
  return typeof value === 'string' && (FAILED_REASONS as readonly string[]).includes(value);
}

/** Etapa de la ruta vista desde fuera: la liquidación es un paso más. */
export type RouteStage = 'sin_salir' | 'en_ruta' | 'terminada' | 'liquidada';

export const ROUTE_STAGE_LABEL: Record<RouteStage, string> = {
  sin_salir: 'Sin salir',
  en_ruta: 'En ruta',
  terminada: 'Por liquidar',
  liquidada: 'Liquidada',
};

export type DeliverySettings = { photoRequired: boolean; signatureRequired: boolean };

// ---------------------------------------------------------------------------
// Tipos del tablero
// ---------------------------------------------------------------------------

export type DeliveryLine = {
  productId: string;
  productName: string;
  baseUnit: string;
  presentationId: string;
  presentationName: string;
  qty: number;
  factor: number;
};

export type DeliveryEventKind =
  | 'en_camino'
  | 'entregada'
  | 'no_entregada'
  | 'por_entregar'
  | 'reprogramada'
  | 'cobro'
  | 'asignada';

export type DeliveryEvent = {
  kind: DeliveryEventKind;
  at: string;
  by: string | null;
  /** Ruta en la que pasó (null en las reprogramaciones). */
  routeId: string | null;
  reason: string | null;
  notes: string | null;
  amount: number | null;
  method: MoneyMethod | null;
  point: Coordinates | null;
  details: Record<string, unknown>;
};

export type DeliveryStop = {
  saleId: string;
  folio: string;
  /** Fecha de la venta (YYYY-MM-DD). */
  saleDate: string;
  /** Fecha para la que se programó la entrega (YYYY-MM-DD). */
  deliveryDate: string;
  status: DeliveryStatus;
  statusAt: string | null;
  /**
   * Quedó «en camino» desde otro día y nadie la cerró: se muestra y se cuenta
   * como por entregar (atrasada), pero en la base sigue en camino. Antes de
   * avisar «Voy en camino» o de terminar la ruta hay que regresarla a por
   * entregar (`set_delivery_status` ignora un «en camino» repetido y
   * `finish_delivery_route` no termina con una parada en camino).
   */
  staleTransit: boolean;
  stopOrder: number | null;
  /** Por entregar o en camino y era para un día anterior. */
  late: boolean;
  /** No entregada en un día anterior: espera que el despacho la reprograme. */
  toReschedule: boolean;
  customer: { id: string; name: string; phone: string | null };
  zone: { id: string; name: string } | null;
  address: string | null;
  references: string | null;
  /** Primer link de ubicación disponible (venta, dirección guardada o cliente). */
  mapsUrl: string | null;
  /** Coordenadas del primer link que las trae; null = no se puede poner en el mapa. */
  point: Coordinates | null;
  paymentMethod: SalePaymentMethod;
  pendingPayment: boolean;
  total: number;
  paid: number;
  /** Lo que falta cobrar de la venta. */
  balance: number;
  deliveredAt: string | null;
  deliveredBy: string | null;
  receivedBy: string | null;
  signatureUrl: string | null;
  photoUrl: string | null;
  failedReason: FailedReason | null;
  notes: string | null;
  lines: DeliveryLine[];
  events: DeliveryEvent[];
};

export type DeliveryVehicle = {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  year: number | null;
  plates: string | null;
  color: string | null;
  photoUrl: string | null;
  isActive: boolean;
};

export type RouteInfo = {
  id: string;
  status: RouteStatus;
  loadedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  cashExpected: number | null;
  cashCounted: number | null;
  cashDifference: number | null;
  settledAt: string | null;
  settledBy: string | null;
  settlementNotes: string | null;
  /** Fondo de cambio que le dio la oficina (0 = sin fondo). */
  floatAmount: number;
  floatGivenAt: string | null;
  floatGivenBy: string | null;
  /** El fondo ya entró a un corte de caja: ya no se cambia. */
  floatLocked: boolean;
  /** Cobrado en efectivo y gastos al liquidar (null antes de liquidar). */
  cashCollected: number | null;
  cashSpent: number | null;
  /** La liquidación ya entró a un corte de caja: ya no se corrige. */
  settleLocked: boolean;
  /** El efectivo entra a la caja al liquidar (0033); false = ruta de antes. */
  viaSettlement: boolean;
};

/** Gasto que el repartidor pagó con lo cobrado (con foto del ticket). */
export type RouteExpense = {
  id: string;
  label: string;
  amount: number;
  notes: string | null;
  receiptUrl: string | null;
  createdAt: string;
  by: string | null;
};

export type DeliveryRoute = {
  vehicle: DeliveryVehicle;
  /** Conductor del día y lo que debe de faltantes anteriores. */
  driver: { id: string; name: string; debt: number } | null;
  /** null = nadie la ha tocado todavía (se crea sola al primer movimiento). */
  route: RouteInfo | null;
  /** Lo cobrado en esta ruta, por forma de pago. */
  collected: Record<MoneyMethod, number>;
  expenses: RouteExpense[];
  stops: DeliveryStop[];
};

/** Ruta de otro día con dinero o que salió y no se ha liquidado (aviso del tablero). */
export type UnsettledRoute = {
  routeId: string;
  date: string;
  status: RouteStatus;
  vehicle: { id: string; name: string };
  driver: string | null;
  driverId: string | null;
  /** Lo que trae: fondo + cobrado en efectivo − gastos. */
  amount: number;
};

export type DeliveryBoard = {
  date: string;
  today: string;
  settings: DeliverySettings;
  routes: DeliveryRoute[];
  unsettled: UnsettledRoute[];
};

/** Camioneta con sus datos para la tab Vehículos. */
export type VehicleRow = DeliveryVehicle & {
  driver: { id: string; name: string } | null;
  notes: string | null;
  photoPath: string | null;
  /** Ventas activas que todavía no se entregan. */
  pendingDeliveries: number;
};

/**
 * Quien puede manejar una camioneta: los usuarios activos que abren Mi ruta
 * (`entregas.marcar`), los repartidores primero.
 */
export type DriverOption = {
  id: string;
  name: string;
  role: string;
  /** Rol Repartidor. Otro rol (el Administrador, por ejemplo) también ve Mi ruta, pero casi siempre es un error. */
  isDriver: boolean;
};

/** El conductor elegido no es repartidor: ningún repartidor verá esas entregas en Mi ruta. */
export function notADriver(
  driver: { id: string } | null | undefined,
  drivers: DriverOption[],
): DriverOption | null {
  if (!driver) return null;
  const option = drivers.find((d) => d.id === driver.id);
  return option && !option.isDriver ? option : null;
}

// ---------------------------------------------------------------------------
// Ruta y avance
// ---------------------------------------------------------------------------

export function routeStage(route: DeliveryRoute): RouteStage {
  if (!route.route || route.route.status === 'planeada') return 'sin_salir';
  if (route.route.status === 'en_ruta') return 'en_ruta';
  return route.route.settledAt ? 'liquidada' : 'terminada';
}

/** Paradas que cuentan para el trabajo del día (sin las que esperan reprogramarse). */
export function workStops(stops: DeliveryStop[]): DeliveryStop[] {
  return stops.filter((s) => !s.toReschedule);
}

/** Todavía la espera el repartidor: por entregar o en camino (sin las de reprogramar). */
export function isPendingStop(stop: DeliveryStop): boolean {
  return !stop.toReschedule && (stop.status === 'por_entregar' || stop.status === 'en_camino');
}

/** Atrasada, no entregada o esperando que la oficina la reprograme. */
export function needsAttention(stop: DeliveryStop): boolean {
  return stop.toReschedule || stop.status === 'no_entregada' || (stop.late && isPendingStop(stop));
}

/** Filtros del tablero (`?estado=`): los indicadores que se tocan. */
export const STOP_FILTERS = ['pendientes', 'atencion', 'entregadas', 'cobro'] as const;
export type StopFilter = (typeof STOP_FILTERS)[number];

export const STOP_FILTER_TEST: Record<StopFilter, (stop: DeliveryStop) => boolean> = {
  pendientes: isPendingStop,
  atencion: needsAttention,
  entregadas: (s) => s.status === 'entregada',
  cobro: (s) => isPendingStop(s) && collectsOnDelivery(s),
};

export function isStopFilter(value: unknown): value is StopFilter {
  return typeof value === 'string' && (STOP_FILTERS as readonly string[]).includes(value);
}

/**
 * ¿Es el mismo domicilio que la parada anterior? Mismo punto en el mapa o la
 * misma dirección escrita: el repartidor las entrega de una vuelta.
 */
const normAddress = (s: string | null | undefined) =>
  (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * La misma dirección escrita (sin importar mayúsculas ni espacios). Sin
 * dirección en la parada cuenta como la misma: va a la principal del cliente.
 */
export function sameAddressText(
  stopAddress: string | null | undefined,
  customerAddress: string | null | undefined,
): boolean {
  const stop = normAddress(stopAddress);
  return !stop || stop === normAddress(customerAddress);
}

export function sameAddress(a: DeliveryStop | undefined, b: DeliveryStop): boolean {
  if (!a) return false;
  // Dos direcciones escritas distintas no son el mismo domicilio aunque caigan
  // en el mismo punto.
  if (a.address && b.address && normAddress(a.address) !== normAddress(b.address)) return false;
  if (a.point && b.point) {
    return Math.abs(a.point.lat - b.point.lat) < 1e-5 && Math.abs(a.point.lng - b.point.lng) < 1e-5;
  }
  return Boolean(a.address) && normAddress(a.address) === normAddress(b.address);
}

export type RouteProgress = {
  total: number;
  delivered: number;
  failed: number;
  inTransit: number;
  pending: number;
  /** Entregadas + no entregadas: ya no esperan al conductor. */
  resolved: number;
  late: number;
  toReschedule: number;
};

export function routeProgress(stops: DeliveryStop[]): RouteProgress {
  const work = workStops(stops);
  const delivered = work.filter((s) => s.status === 'entregada').length;
  const failed = work.filter((s) => s.status === 'no_entregada').length;
  const inTransit = work.filter((s) => s.status === 'en_camino').length;
  return {
    total: work.length,
    delivered,
    failed,
    inTransit,
    pending: work.length - delivered - failed - inTransit,
    resolved: delivered + failed,
    late: work.filter((s) => s.late).length,
    toReschedule: stops.length - work.length,
  };
}

/** Parada en camino o, si no hay, la primera por entregar (en el orden de la ruta). */
export function nextStop(stops: DeliveryStop[]): DeliveryStop | null {
  return (
    stops.find((s) => s.status === 'en_camino') ??
    stops.find((s) => s.status === 'por_entregar') ??
    null
  );
}

/** ¿Se cobra al entregar? Contra entrega (`pendingPayment`) o saldo de una venta que no es a crédito. */
export function collectsOnDelivery(stop: DeliveryStop): boolean {
  return stop.balance > 0 && (stop.pendingPayment || stop.paymentMethod !== 'credito');
}

/** «Cobrar $950», «Saldo $1,200 · crédito» o «Pagada». */
export function collectLabel(stop: DeliveryStop): string {
  if (stop.balance <= 0) return 'Pagada';
  return collectsOnDelivery(stop)
    ? `Cobrar ${formatCurrency(stop.balance)}`
    : `Saldo ${formatCurrency(stop.balance)} · crédito`;
}

/** Lo que falta cobrar de las paradas que siguen pendientes. */
export function pendingToCollect(stops: DeliveryStop[]): number {
  return workStops(stops)
    .filter((s) => s.status !== 'entregada' && s.status !== 'no_entregada' && collectsOnDelivery(s))
    .reduce((sum, s) => sum + s.balance, 0);
}

export function collectedTotal(collected: Record<MoneyMethod, number>): number {
  return collected.efectivo + collected.transferencia + collected.tarjeta;
}

// ---------------------------------------------------------------------------
// El dinero del repartidor (0033)
// ---------------------------------------------------------------------------

export const ROUTE_EXPENSE_KINDS = ['gasolina', 'casetas', 'comida', 'reparacion', 'otro'] as const;
export type RouteExpenseKind = (typeof ROUTE_EXPENSE_KINDS)[number];

export const ROUTE_EXPENSE_LABEL: Record<RouteExpenseKind, string> = {
  gasolina: 'Gasolina',
  casetas: 'Casetas',
  comida: 'Comida',
  reparacion: 'Reparación',
  otro: 'Otro',
};

/** Cómo paga un repartidor lo que debe: efectivo (entra a la caja), nómina o se le perdona. */
export const DEBT_PAYMENT_METHODS = ['efectivo', 'nomina', 'perdon'] as const;
export type DebtPaymentMethod = (typeof DEBT_PAYMENT_METHODS)[number];

export const DEBT_PAYMENT_LABEL: Record<DebtPaymentMethod, string> = {
  efectivo: 'Efectivo',
  nomina: 'Descuento de nómina',
  perdon: 'Se le perdona',
};

export function isDebtPaymentMethod(value: unknown): value is DebtPaymentMethod {
  return typeof value === 'string' && (DEBT_PAYMENT_METHODS as readonly string[]).includes(value);
}

/**
 * El efectivo de una ruta: fondo + cobrado en efectivo − gastos = lo que trae
 * el repartidor (y lo que debe entregar al liquidar).
 */
export type RouteCash = { float: number; collected: number; spent: number; inHand: number };

export function routeCash(route: DeliveryRoute): RouteCash {
  const float = route.route?.floatAmount ?? 0;
  const collected = route.collected.efectivo;
  const spent = route.expenses.reduce((sum, e) => sum + e.amount, 0);
  return {
    float,
    collected,
    spent,
    inHand: Math.round((float + collected - spent) * 100) / 100,
  };
}

/** ¿La oficina puede cambiar el fondo? Hoy en adelante, sin liquidar y sin corte. */
export function canChangeFloat(route: DeliveryRoute, date: string, today: string): boolean {
  return (
    date >= today &&
    !route.route?.settledAt &&
    !route.route?.floatLocked &&
    route.route?.viaSettlement !== false
  );
}

/** ¿Puede cargar gastos? La ruta ya existe, no se ha liquidado y es de la regla nueva. */
export function canAddExpense(route: DeliveryRoute, date: string, today: string): boolean {
  return (
    date <= today &&
    Boolean(route.route) &&
    !route.route?.settledAt &&
    route.route?.viaSettlement !== false
  );
}

/** Una ruta en Liquidaciones (RPC `route_settlements`). */
export type SettlementRow = {
  id: string;
  date: string;
  status: RouteStatus;
  vehicle: { id: string; name: string };
  driver: { id: string; name: string } | null;
  float: number;
  collected: number;
  spent: number;
  expected: number;
  /** null = todavía no se liquida. */
  counted: number | null;
  difference: number | null;
  /** Lo cobrado por transferencia y tarjeta (va al banco: se verifica aparte). */
  otherMethods: number;
  settledAt: string | null;
  settledBy: string | null;
  notes: string | null;
  viaSettlement: boolean;
  settleLocked: boolean;
};

export type DebtEntry = {
  id: string;
  kind: 'faltante' | 'pago';
  amount: number;
  method: DebtPaymentMethod | null;
  notes: string | null;
  createdAt: string;
  by: string | null;
  route: { date: string; vehicle: string } | null;
  /** El pago en efectivo ya entró a un corte: ya no se quita. */
  locked: boolean;
};

export type DriverDebt = {
  driver: { id: string; name: string };
  /** Positivo = debe; negativo = a su favor. */
  balance: number;
  entries: DebtEntry[];
};

export type RouteSettlements = {
  routes: SettlementRow[];
  onRoute: OnRouteCash[];
  debts: DriverDebt[];
};

// ---------------------------------------------------------------------------
// Por asignar: el buzón de pedidos a domicilio (0034)
// ---------------------------------------------------------------------------

/** Un pedido a domicilio por entregar, con o sin repartidor (RPC `delivery_orders`). */
export type InboxOrder = {
  saleId: string;
  folio: string;
  saleDate: string;
  /** Día en que se debe entregar (YYYY-MM-DD). */
  deliveryDate: string;
  status: DeliveryStatus;
  createdAt: string;
  /** null = por asignar. */
  vehicle: { id: string; name: string } | null;
  /** Conductor de esa camioneta ese día (el de su ruta o el de la camioneta). */
  driver: string | null;
  customer: { id: string; name: string; phone: string | null };
  zone: { id: string; name: string } | null;
  address: string | null;
  references: string | null;
  total: number;
  paid: number;
  pendingPayment: boolean;
  paymentMethod: SalePaymentMethod;
  /** Quien levantó el pedido. */
  seller: string | null;
  lines: { productName: string; presentationName: string; qty: number }[];
};

export type InboxVehicle = {
  id: string;
  name: string;
  photoUrl: string | null;
  driver: { id: string; name: string } | null;
};

export type DeliveryInbox = {
  today: string;
  orders: InboxOrder[];
  vehicles: InboxVehicle[];
  /** Rutas ya creadas de hoy en adelante: su conductor del día y si ya terminó. */
  routes: { vehicleId: string; date: string; status: RouteStatus; driver: string | null }[];
};

/** Lo que falta cobrar de un pedido. */
export function inboxBalance(o: InboxOrder): number {
  return Math.max(Math.round((o.total - o.paid) * 100) / 100, 0);
}

/** «Cobrar $950 al entregar», «Pagado» o «Crédito · saldo $1,200». */
export function inboxCollectLabel(o: InboxOrder): string {
  const balance = inboxBalance(o);
  if (balance <= 0) return 'Pagado';
  if (o.pendingPayment || o.paymentMethod !== 'credito') {
    return `Cobrar ${formatCurrency(balance)} al entregar`;
  }
  return `Crédito · saldo ${formatCurrency(balance)}`;
}

/** El conductor que lleva una camioneta un día: el de su ruta si ya existe, si no el de la camioneta. */
export function driverOnDay(
  inbox: Pick<DeliveryInbox, 'routes'>,
  vehicle: InboxVehicle,
  date: string,
): string | null {
  const route = inbox.routes.find((r) => r.vehicleId === vehicle.id && r.date === date);
  return route ? route.driver : (vehicle.driver?.name ?? null);
}

/** ¿La ruta de esa camioneta ese día ya terminó? (ya no recibe paradas). */
export function routeFinishedOn(
  inbox: Pick<DeliveryInbox, 'routes'>,
  vehicleId: string,
  date: string,
): boolean {
  return inbox.routes.some(
    (r) => r.vehicleId === vehicleId && r.date === date && r.status === 'terminada',
  );
}

/**
 * Para elegir quién entrega: en el buzón y al generar el pedido (Alex
 * 10/11/2026). Las camionetas activas, sus rutas de hoy en adelante, cuántas
 * paradas lleva cada una por día y quién puede manejar.
 */
export type AssignChoices = {
  today: string;
  vehicles: InboxVehicle[];
  routes: DeliveryInbox['routes'];
  /** Paradas ya asignadas por camioneta y día (las atrasadas cuentan hoy). */
  stops: { vehicleId: string; date: string; count: number }[];
  drivers: DriverOption[];
};

/** Paradas por camioneta y día de un buzón, sin los pedidos que se están moviendo. */
export function inboxStops(
  inbox: DeliveryInbox,
  exclude: readonly string[] = [],
): AssignChoices['stops'] {
  const counts = new Map<string, { vehicleId: string; date: string; count: number }>();
  for (const o of inbox.orders) {
    if (!o.vehicle || exclude.includes(o.saleId)) continue;
    const date = o.deliveryDate < inbox.today ? inbox.today : o.deliveryDate;
    const key = `${o.vehicle.id}|${date}`;
    const entry = counts.get(key) ?? { vehicleId: o.vehicle.id, date, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()];
}

export type DriverChoice = {
  vehicle: InboxVehicle;
  /** El conductor de ese día (el de la ruta si ya existe; si no, el de la camioneta). */
  driver: string | null;
  /** null = todavía no hay día. */
  stops: number | null;
  /** Su ruta de ese día ya terminó: no recibe paradas. */
  finished: boolean;
  /** Maneja alguien que no es repartidor: nadie lo verá en Mi ruta. */
  notDriver: boolean;
};

/** Cada camioneta con su conductor, sus paradas y si su ruta ya terminó ese día. */
export function driverChoicesOn(choices: AssignChoices, day: string | null): DriverChoice[] {
  return choices.vehicles.map((v) => {
    const driver = day ? driverOnDay(choices, v, day) : (v.driver?.name ?? null);
    // La ruta del día solo trae el nombre: se busca por nombre (un aviso, no una regla).
    const notDriver = driver
      ? choices.drivers.some((d) => d.name === driver && !d.isDriver) &&
        !choices.drivers.some((d) => d.name === driver && d.isDriver)
      : false;
    return {
      vehicle: v,
      driver,
      stops: day
        ? (choices.stops.find((s) => s.vehicleId === v.id && s.date === day)?.count ?? 0)
        : null,
      finished: day ? routeFinishedOn(choices, v.id, day) : false,
      notDriver,
    };
  });
}

/** «Camioneta 1 · 2 paradas ese día», con los mismos avisos del buzón. */
export function driverChoiceDetail(o: DriverChoice): string {
  return [
    o.driver ? o.vehicle.name : 'Sin conductor asignado: nadie lo verá en Mi ruta',
    o.notDriver ? 'no es repartidor: ningún repartidor lo verá en Mi ruta' : null,
    o.finished
      ? 'ya terminó su ruta ese día'
      : o.stops !== null
        ? o.stops === 0
          ? 'sin paradas ese día'
          : `${o.stops === 1 ? '1 parada' : `${o.stops} paradas`} ese día`
        : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Liquidada pero ningún corte la ha tomado: todavía se corrige. */
export function canCorrectSettlement(route: DeliveryRoute): boolean {
  return Boolean(route.route?.settledAt && route.route.viaSettlement && !route.route.settleLocked);
}

export type BoardKpis = RouteProgress & {
  /** Atrasadas, no entregadas y por reprogramar. */
  attention: number;
  collected: number;
  collectedCash: number;
  toCollect: number;
  vehiclesOut: number;
  /** Camionetas con paradas que todavía no salen. */
  vehiclesWaiting: number;
};

export function boardKpis(routes: DeliveryRoute[]): BoardKpis {
  const stops = routes.flatMap((r) => r.stops);
  return {
    ...routeProgress(stops),
    attention: stops.filter(needsAttention).length,
    collected: routes.reduce((sum, r) => sum + collectedTotal(r.collected), 0),
    collectedCash: routes.reduce((sum, r) => sum + r.collected.efectivo, 0),
    toCollect: pendingToCollect(stops),
    vehiclesOut: routes.filter((r) => routeStage(r) === 'en_ruta').length,
    vehiclesWaiting: routes.filter(
      (r) => routeStage(r) === 'sin_salir' && r.stops.some(isPendingStop),
    ).length,
  };
}

/** Texto donde se busca una parada: cliente, folio, dirección, zona y teléfono. */
export function stopSearchText(stop: DeliveryStop): string {
  return [
    stop.customer.name,
    stop.folio,
    stop.address,
    stop.references,
    stop.zone?.name,
    phoneDigits(stop.customer.phone),
  ]
    .filter(Boolean)
    .join(' ');
}

// ---------------------------------------------------------------------------
// Carga
// ---------------------------------------------------------------------------

/** Totales por presentación: lo que hay que subir a la camioneta. */
export type LoadItem = {
  key: string;
  productName: string;
  presentationName: string;
  baseUnit: string;
  qty: number;
  pieces: number;
};

export function loadSheet(stops: DeliveryStop[]): LoadItem[] {
  const byKey = new Map<string, LoadItem>();
  for (const stop of stops) {
    for (const l of stop.lines) {
      const item = byKey.get(l.presentationId) ?? {
        key: l.presentationId,
        productName: l.productName,
        presentationName: l.presentationName,
        baseUnit: l.baseUnit,
        qty: 0,
        pieces: 0,
      };
      item.qty += l.qty;
      item.pieces += l.qty * l.factor;
      byKey.set(l.presentationId, item);
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      a.productName.localeCompare(b.productName, 'es') || b.pieces / b.qty - a.pieces / a.qty,
  );
}

/** Lo que sube: todo lo de hoy que no se ha entregado (las atrasadas también). */
export function stopsToLoad(stops: DeliveryStop[]): DeliveryStop[] {
  return workStops(stops).filter((s) => s.status === 'por_entregar' || s.status === 'en_camino');
}

/** Lo que regresa a la bodega: lo que salió y no se entregó. */
export function stopsToReturn(stops: DeliveryStop[]): DeliveryStop[] {
  return workStops(stops).filter((s) => s.status !== 'entregada');
}

/** Paradas agrupadas por zona para hacer la ruta de corrido; «Sin zona» al final. */
export function byZone(stops: DeliveryStop[]): { zone: string; stops: DeliveryStop[] }[] {
  const groups = new Map<string, DeliveryStop[]>();
  for (const stop of stops) {
    const key = stop.zone?.name ?? '';
    groups.set(key, [...(groups.get(key) ?? []), stop]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'es')))
    .map(([zone, stops]) => ({ zone: zone || 'Sin zona', stops }));
}

/** «2 Caja Huevo blanco · 1 Cono Huevo rojo». */
export function linesSummary(lines: DeliveryLine[]): string {
  return lines.map((l) => `${formatQty(l.qty)} ${l.presentationName} ${l.productName}`).join(' · ');
}

export function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '');
}

// ---------------------------------------------------------------------------
// Mapa, navegación y avisos
// ---------------------------------------------------------------------------

/** Distancia en km entre dos puntos (haversine). */
export function distanceKm(a: Coordinates, b: Coordinates): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/**
 * Orden por cercanía (vecino más cercano) desde `start` o, sin él, desde la
 * primera parada con ubicación. Las paradas sin ubicación van al final en su
 * orden actual. Devuelve los ids de venta.
 */
export function nearestOrder(stops: DeliveryStop[], start?: Coordinates | null): string[] {
  const located = stops.filter((s) => s.point);
  const rest = stops.filter((s) => !s.point).map((s) => s.saleId);
  const ordered: string[] = [];
  let current = start ?? located[0]?.point ?? null;
  const left = [...located];
  while (left.length > 0 && current) {
    let best = 0;
    for (let i = 1; i < left.length; i++) {
      if (distanceKm(current, left[i]!.point!) < distanceKm(current, left[best]!.point!)) best = i;
    }
    const [stop] = left.splice(best, 1);
    ordered.push(stop!.saleId);
    current = stop!.point;
  }
  return [...ordered, ...rest];
}

/** Google Maps con la parada como destino (coordenadas, link o dirección). */
export function navigationUrl(stop: DeliveryStop): string | null {
  if (stop.point) {
    return `https://www.google.com/maps/dir/?api=1&destination=${stop.point.lat},${stop.point.lng}&travelmode=driving`;
  }
  if (stop.mapsUrl && /^https?:\/\//i.test(stop.mapsUrl)) return stop.mapsUrl;
  if (stop.address) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop.address)}&travelmode=driving`;
  }
  return null;
}

export function wazeUrl(stop: DeliveryStop): string | null {
  return stop.point
    ? `https://waze.com/ul?ll=${stop.point.lat},${stop.point.lng}&navigate=yes`
    : null;
}

/**
 * Google Maps con las siguientes paradas en orden (con ubicación). Google
 * acepta hasta 9 escalas más el destino.
 */
export function routeNavigationUrl(stops: DeliveryStop[]): string | null {
  const points = stops
    .filter((s) => s.point && (s.status === 'por_entregar' || s.status === 'en_camino'))
    .slice(0, 10)
    .map((s) => `${s.point!.lat},${s.point!.lng}`);
  if (points.length === 0) return null;
  const destination = points[points.length - 1]!;
  const waypoints = points.slice(0, -1);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}${
    waypoints.length ? `&waypoints=${encodeURIComponent(waypoints.join('|'))}` : ''
  }&travelmode=driving`;
}

/** wa.me con el mensaje escrito (vive en `lib/customers/phone`; aquí por compatibilidad). */
export { whatsappUrl } from '@/lib/customers/phone';

export function onTheWayMessage(stop: DeliveryStop, driverName: string | null): string {
  const who = driverName
    ? `, soy ${driverName.split(' ')[0]} de Doña Huevos`
    : ' de parte de Doña Huevos';
  return `Hola${who}. Su pedido ${stop.folio} va en camino, en unos minutos llegamos.`;
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

/** «Nissan NP300 2021». */
export function vehicleModelLine(v: Pick<DeliveryVehicle, 'brand' | 'model' | 'year'>): string {
  return [v.brand, v.model, v.year ? String(v.year) : null].filter(Boolean).join(' ');
}

/** «Nissan NP300 2021 · YUC-12-34». */
export function vehicleDescription(
  v: Pick<DeliveryVehicle, 'brand' | 'model' | 'year' | 'plates'>,
): string {
  return [vehicleModelLine(v), v.plates].filter(Boolean).join(' · ');
}

/** «Hoy», «Mañana», «Ayer» o la fecha. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Hoy';
  if (date === toIsoDate(addDays(parseIsoDate(today), 1))) return 'Mañana';
  if (date === toIsoDate(addDays(parseIsoDate(today), -1))) return 'Ayer';
  return formatDate(date);
}

export const EVENT_LABEL: Record<DeliveryEventKind, string> = {
  en_camino: 'En camino',
  entregada: 'Entregada',
  no_entregada: 'No entregada',
  por_entregar: 'Regresó a por entregar',
  reprogramada: 'Reprogramada',
  cobro: 'Cobro',
  asignada: 'Repartidor asignado',
};
