/**
 * Valores del formulario de venta (M7), compartidos por las páginas de servidor
 * (que arman el estado inicial) y el componente cliente. Las líneas tienen la
 * misma forma que las de una cotización.
 */

import type { MoneyMethod } from '@/lib/finance/money';
import { EMPTY_QUOTE_LINE, type QuoteLineValues } from '@/lib/quotes/formValues';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import type { SaleRow } from '@/lib/sales/model';

export type SaleFormValues = {
  customerId: string;
  warehouseId: string;
  paymentMethod: SalePaymentMethod | '';
  initialPayment: string;
  initialPaymentMethod: MoneyMethod | '';
  globalDiscount: string;
  notes: string;
  lines: QuoteLineValues[];
  /** Solo en edición, cuando el total baja de lo cobrado: por qué se regresa dinero. */
  reason: string;
  /** Solo en edición con devolución: cómo se regresa el dinero. */
  refundMethod: MoneyMethod | '';
};

export const EMPTY_SALE_LINE = EMPTY_QUOTE_LINE;

export function newSaleValues(options: {
  customerId?: string;
  warehouseId?: string;
}): SaleFormValues {
  return {
    customerId: options.customerId ?? '',
    warehouseId: options.warehouseId ?? '',
    paymentMethod: '',
    initialPayment: '',
    initialPaymentMethod: '',
    globalDiscount: '',
    notes: '',
    lines: [EMPTY_SALE_LINE],
    reason: '',
    refundMethod: '',
  };
}

/**
 * Estado inicial para editar una venta: cada línea conserva SU precio (se
 * manda tal cual y el servidor lo respeta mientras no cambie).
 */
export function saleToFormValues(sale: SaleRow): SaleFormValues {
  return {
    customerId: sale.customer.id,
    warehouseId: sale.warehouse.id,
    paymentMethod: sale.paymentMethod,
    initialPayment: '',
    initialPaymentMethod: '',
    globalDiscount: sale.globalDiscount > 0 ? String(sale.globalDiscount) : '',
    notes: sale.notes ?? '',
    reason: '',
    refundMethod: '',
    lines: sale.lines.map((l) => ({
      presentationId: l.presentation.id,
      qty: String(l.qty),
      unitPrice: String(l.unitPrice),
      lineDiscountPct: l.lineDiscountPct > 0 ? String(l.lineDiscountPct) : '',
      manual: true,
      autoPrice: '',
      autoSource: l.priceSource,
    })),
  };
}
