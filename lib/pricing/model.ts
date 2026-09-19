/**
 * Precios especiales por cliente: tipos compartidos por servidor y cliente
 * (sin dependencias de servidor; las consultas viven en `queries.ts`).
 */

export type CustomerPriceStatus = 'vigente' | 'programado' | 'vencido' | 'inactivo';

export const CUSTOMER_PRICE_STATUS_LABEL: Record<CustomerPriceStatus, string> = {
  vigente: 'Vigente',
  programado: 'Programado',
  vencido: 'Vencido',
  inactivo: 'Inactivo',
};

export function isCustomerPriceStatus(value: string | null): value is CustomerPriceStatus {
  return value !== null && value in CUSTOMER_PRICE_STATUS_LABEL;
}

export type CustomerPriceRow = {
  id: string;
  customerId: string;
  presentationId: string;
  presentationName: string;
  productName: string;
  /** Precio general de la presentación, para comparar («precio normal»). */
  generalPrice: number;
  price: number;
  /** YYYY-MM-DD o null = sin límite. */
  startsAt: string | null;
  endsAt: string | null;
  notes: string | null;
  status: CustomerPriceStatus;
};

/** Presentación elegible para un precio especial o una línea de cotización. */
export type PresentationOption = {
  id: string;
  label: string;
  productId: string;
  productName: string;
  presentationName: string;
  baseUnit: string;
  factor: number;
  generalPrice: number;
  wholesalePrice: number;
  wholesaleMinQty: number | null;
};
