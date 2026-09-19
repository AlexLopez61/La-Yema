/**
 * Valores del formulario de cotización (M7), compartidos por las páginas de
 * servidor (que arman el estado inicial) y el componente cliente.
 */

import type { PriceSource } from '@/lib/finance/pricing';
import { QUOTE_VALID_DAYS, type QuoteRow, type SalePaymentMethod } from '@/lib/quotes/model';
import { addDays, parseIsoDate, toIsoDate } from '@/lib/utils/dateWindow';

export type QuoteLineValues = {
  presentationId: string;
  qty: string;
  unitPrice: string;
  lineDiscountPct: string;
  /** El usuario fijó el precio a mano (requiere `ventas.cambiar_precio`). */
  manual: boolean;
  /** Último precio automático que devolvió `resolve_prices`. */
  autoPrice: string;
  autoSource: PriceSource | '';
};

export type QuoteFormValues = {
  customerId: string;
  date: string;
  validUntil: string;
  proposedPayment: SalePaymentMethod | '';
  globalDiscount: string;
  location: string;
  address: string;
  deliveryReferences: string;
  notes: string;
  lines: QuoteLineValues[];
};

export const EMPTY_QUOTE_LINE: QuoteLineValues = {
  presentationId: '',
  qty: '',
  unitPrice: '',
  lineDiscountPct: '',
  manual: false,
  autoPrice: '',
  autoSource: '',
};

function defaultValidUntil(date: string): string {
  return toIsoDate(addDays(parseIsoDate(date), QUOTE_VALID_DAYS));
}

export function newQuoteValues(today: string, customerId?: string): QuoteFormValues {
  return {
    customerId: customerId ?? '',
    date: today,
    validUntil: defaultValidUntil(today),
    proposedPayment: '',
    globalDiscount: '',
    location: '',
    address: '',
    deliveryReferences: '',
    notes: '',
    lines: [EMPTY_QUOTE_LINE],
  };
}

/**
 * Estado inicial a partir de una cotización existente. Al duplicar se reinician
 * la fecha y la vigencia y se sueltan los precios manuales: la copia vuelve a
 * tomar los precios automáticos de hoy. Las presentaciones que ya no están
 * disponibles se omiten.
 */
export function quoteToFormValues(
  quote: QuoteRow,
  options: { duplicate: boolean; today: string; availablePresentationIds: Set<string> },
): QuoteFormValues {
  const lines = quote.lines
    .filter((l) => options.availablePresentationIds.has(l.presentation.id))
    .map((l) => {
      const manual = !options.duplicate && l.priceSource === 'manual';
      return {
        presentationId: l.presentation.id,
        qty: String(l.qty),
        unitPrice: manual ? String(l.unitPrice) : '',
        lineDiscountPct: l.lineDiscountPct > 0 ? String(l.lineDiscountPct) : '',
        manual,
        autoPrice: '',
        autoSource: '' as const,
      };
    });

  return {
    customerId: quote.customer.id,
    date: options.duplicate ? options.today : quote.date,
    validUntil: options.duplicate ? defaultValidUntil(options.today) : quote.validUntil,
    proposedPayment: quote.proposedPayment ?? '',
    globalDiscount: quote.globalDiscount > 0 ? String(quote.globalDiscount) : '',
    location: quote.location ?? '',
    address: quote.address ?? '',
    deliveryReferences: quote.deliveryReferences ?? '',
    notes: quote.notes ?? '',
    lines: lines.length > 0 ? lines : [EMPTY_QUOTE_LINE],
  };
}
