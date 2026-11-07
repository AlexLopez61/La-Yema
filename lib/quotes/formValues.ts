/**
 * Valores del formulario de cotización (M7), compartidos por las páginas de
 * servidor (que arman el estado inicial) y el componente cliente.
 */

import type { InitialDeliveryAddress } from '@/components/customers/AddressPicker';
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
  /** Precio manual que se guarda como precio del cliente al guardar la nota (`precios.editar`). */
  savePrice?: boolean;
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
  /** El cliente pidió factura de este pedido (0035). */
  requiresInvoice: boolean;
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
    // El formulario la prende sola si el cliente siempre pide factura.
    requiresInvoice: false,
    // Sin renglones: el buscador de productos agrega cada uno (M7 · captura con resumen).
    lines: [],
  };
}

/**
 * Entrega con la que abre la nota de una cotización guardada (vive fuera de
 * react-hook-form). Una fecha que ya pasó se mueve a hoy; una cotización de
 * antes de la nota única con dirección escrita abre como «a domicilio».
 */
export type NoteDeliveryInitial = {
  kind: 'mostrador' | 'domicilio' | '';
  /** YYYY-MM-DD; vacío = todavía no se elige el día. */
  date: string;
  customerId: string;
  address: InitialDeliveryAddress | null;
};

export function quoteToDeliveryInitial(quote: QuoteRow, today: string): NoteDeliveryInitial {
  const d = quote.delivery;
  const written = Boolean(quote.address || quote.location);
  const kind = d.kind ?? (written ? 'domicilio' : '');
  return {
    kind,
    date: d.date ? (d.date > today ? d.date : today) : '',
    customerId: quote.customer.id,
    address:
      kind === 'domicilio'
        ? {
            addressId: d.addressId,
            address: quote.address,
            references: quote.deliveryReferences,
            location: quote.location,
            zoneId: d.zoneId,
          }
        : null,
  };
}

/**
 * Estado inicial a partir de una cotización existente. Al duplicar se reinician
 * la fecha y la vigencia y se sueltan los precios manuales: la copia vuelve a
 * tomar los precios automáticos de hoy. Al renovar una vencida (`renew`) se
 * reinician la fecha y la vigencia; los precios automáticos se vuelven a
 * resolver y los manuales se conservan. Se omiten las presentaciones que no
 * vengan en `availablePresentationIds`: al duplicar, lo que salió del catálogo;
 * al editar, la página también pasa esas (`retired`) y el renglón se conserva.
 */
export function quoteToFormValues(
  quote: QuoteRow,
  options: {
    duplicate: boolean;
    renew?: boolean;
    today: string;
    availablePresentationIds: Set<string>;
  },
): QuoteFormValues {
  const restart = options.duplicate || Boolean(options.renew);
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
    date: restart ? options.today : quote.date,
    validUntil: restart ? defaultValidUntil(options.today) : quote.validUntil,
    proposedPayment: quote.proposedPayment ?? '',
    globalDiscount: quote.globalDiscount > 0 ? String(quote.globalDiscount) : '',
    location: quote.location ?? '',
    address: quote.address ?? '',
    deliveryReferences: quote.deliveryReferences ?? '',
    notes: quote.notes ?? '',
    requiresInvoice: quote.requiresInvoice,
    lines,
  };
}
