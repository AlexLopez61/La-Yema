/**
 * Cotizaciones: las colas de trabajo y el estado de cada fila. Usan el mismo
 * renglón que Pedidos (vista `orders`, una fila por cotización con su venta),
 * así la cotización y el pedido son el mismo documento que avanza de etapa.
 * Sin dependencias de servidor.
 */

import { isoDateEnMexico } from '@/lib/i18n/formatters';
import { shortDate, type OrderPill, type OrderRow } from '@/lib/orders/model';

export type QuoteQueue = 'abiertas' | 'vencidas' | 'aceptadas' | 'perdidas' | 'todas';

export const QUOTE_QUEUES: QuoteQueue[] = [
  'abiertas',
  'vencidas',
  'aceptadas',
  'perdidas',
  'todas',
];

export const QUOTE_QUEUE_LABEL: Record<QuoteQueue, string> = {
  abiertas: 'Abiertas',
  vencidas: 'Vencidas',
  aceptadas: 'Aceptadas',
  perdidas: 'Perdidas',
  todas: 'Todas',
};

/** Qué explica cada cola (debajo de las pestañas). */
export const QUOTE_QUEUE_HINT: Record<QuoteQueue, string> = {
  abiertas:
    'Las que esperan respuesta del cliente, sin importar el mes. Las que falta mandar van primero.',
  vencidas:
    'Vencieron en los últimos 30 días sin respuesta: renuévalas con los precios de hoy o márcalas como perdidas.',
  aceptadas: 'Las que el cliente aprobó en el periodo: ya son pedidos.',
  perdidas: 'Las que el cliente no aceptó, con el motivo.',
  todas: 'Todas las cotizaciones del periodo.',
};

export function isQuoteQueue(value: string | null | undefined): value is QuoteQueue {
  return typeof value === 'string' && (QUOTE_QUEUES as string[]).includes(value);
}

/** Las colas de trabajo no dependen del periodo; las de consulta sí. */
export function quoteQueueUsesPeriod(queue: QuoteQueue): boolean {
  return queue === 'aceptadas' || queue === 'perdidas' || queue === 'todas';
}

/** Ya la aprobó: es pedido por confirmar o ya tiene venta. */
export function isAccepted(o: OrderRow): boolean {
  return o.stage === 'pedido' || o.sale !== null || o.stage === 'confirmado';
}

/** Día en que se volvió pedido: el de la venta o, sin ella, el día en que dijo que sí. */
function acceptedOn(o: OrderRow): string {
  if (o.sale || !o.orderedAt) return o.date;
  return isoDateEnMexico(o.orderedAt);
}

export function inQuoteQueue(
  o: OrderRow,
  queue: QuoteQueue,
  period: { from: string; to: string },
): boolean {
  if (!o.quote) return false;
  const inPeriod = (date: string) => date >= period.from && date <= period.to;
  switch (queue) {
    case 'abiertas':
      return o.stage === 'cotizacion';
    case 'vencidas':
      return o.stage === 'vencida';
    case 'aceptadas':
      return isAccepted(o) && inPeriod(acceptedOn(o));
    case 'perdidas':
      return o.stage === 'perdida' && inPeriod(o.date);
    case 'todas':
      return inPeriod(o.date);
  }
}

/** Orden de cada cola: lo que pide trabajo arriba. */
export function quoteQueueSort(queue: QuoteQueue) {
  return (a: OrderRow, b: OrderRow): number => {
    if (queue === 'abiertas') {
      // Las que falta mandar primero, la más reciente arriba (la que se acaba de
      // crear); luego las enviadas, la que vence antes arriba.
      const da = a.quote?.status === 'borrador';
      const db = b.quote?.status === 'borrador';
      if (da !== db) return da ? -1 : 1;
      if (da) return b.createdAt.localeCompare(a.createdAt);
      return (a.quote?.validUntil ?? '').localeCompare(b.quote?.validUntil ?? '');
    }
    if (queue === 'vencidas') {
      return (b.quote?.validUntil ?? '').localeCompare(a.quote?.validUntil ?? '');
    }
    if (queue === 'aceptadas') return acceptedOn(b).localeCompare(acceptedOn(a));
    return b.createdAt.localeCompare(a.createdAt);
  };
}

/** Estado de la cotización en la lista. */
export function quotePill(o: OrderRow): OrderPill {
  if (o.sale || o.stage === 'confirmado') return { label: 'Confirmada', tone: 'success' };
  switch (o.stage) {
    case 'pedido':
      // Igual que en Pedidos: dijo que sí, falta que la oficina la confirme.
      return o.orderedSource === 'cliente'
        ? { label: 'Aceptada', tone: 'info' }
        : { label: 'Pedido', tone: 'info' };
    case 'vencida':
      return { label: 'Vencida', tone: 'warning' };
    case 'perdida':
      return { label: 'Perdida', tone: 'neutral' };
    default:
      return o.quote?.status === 'enviada'
        ? { label: 'Enviada', tone: 'info' }
        : { label: 'Sin enviar', tone: 'neutral' };
  }
}

/**
 * Vigencia en la lista: «Vence hoy», «Vence 30/10» o «Venció 12/10»; null
 * cuando ya no aplica (aceptada, perdida).
 */
export function validityLabel(o: OrderRow, today: string): { text: string; alert: boolean } | null {
  const until = o.quote?.validUntil;
  if (!until || isAccepted(o) || o.stage === 'perdida') return null;
  if (until < today) return { text: `Venció ${shortDate(until)}`, alert: true };
  if (until === today) return { text: 'Vence hoy', alert: true };
  return { text: `Vence ${shortDate(until)}`, alert: false };
}
