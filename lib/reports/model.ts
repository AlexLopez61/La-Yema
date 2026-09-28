/**
 * Reportes y tablero: tipos y helpers compartidos por servidor y cliente (sin
 * dependencias de servidor; las consultas viven en `queries.ts`). Espejo de
 * las RPCs de `0010_reports.sql`.
 */

import type { SalePaymentMethod } from '@/lib/quotes/model';
import type { SalePaymentStatus, SaleStatus } from '@/lib/sales/model';

/** Tabs de Reportes (tope siete; Cortes vive como vista dentro de «Ingresos y egresos»). */
export const REPORT_TABS = [
  { value: 'ventas', label: 'Ventas', finance: false },
  { value: 'clientes', label: 'Clientes', finance: false },
  { value: 'productos', label: 'Productos', finance: false },
  { value: 'zonas', label: 'Zonas', finance: false },
  { value: 'por-cobrar', label: 'Cuentas por cobrar', finance: true },
  { value: 'ingresos-egresos', label: 'Ingresos y egresos', finance: true },
  { value: 'compras', label: 'Compras', finance: true },
] as const;

export type ReportTab = (typeof REPORT_TABS)[number]['value'];

/** Reportes exportables a CSV (`/api/reports/[report]/csv`). */
export const REPORT_EXPORTS = [
  'ventas',
  'clientes',
  'tipos-de-cliente',
  'productos',
  'zonas',
  'por-cobrar',
  'ingresos-egresos',
  'compras',
  'cortes',
] as const;

export type ReportExport = (typeof REPORT_EXPORTS)[number];

export function isReportExport(value: string): value is ReportExport {
  return (REPORT_EXPORTS as readonly string[]).includes(value);
}

/** Los que exigen `reportes.ver_finanzas` además de `reportes.ver`. */
export const FINANCE_EXPORTS: readonly ReportExport[] = [
  'por-cobrar',
  'ingresos-egresos',
  'compras',
  'cortes',
];

export type SalesSummary = {
  total: number;
  count: number;
  avgTicket: number;
  cashTotal: number;
  creditTotal: number;
  cancelledCount: number;
  cancelledTotal: number;
  byDay: { date: string; total: number; count: number }[];
  byMethod: { method: SalePaymentMethod; total: number; count: number }[];
};

export type ZoneSales = {
  zoneId: string | null;
  zone: string;
  total: number;
  sales: number;
  customers: number;
};

/** Ventas por el tipo que el cliente tiene hoy (`report_sales_by_customer_type`). */
export type CustomerTypeSales = {
  customerTypeId: string;
  customerType: string;
  total: number;
  sales: number;
  customers: number;
};

export type TopCustomer = {
  customerId: string;
  folio: string;
  name: string;
  zone: string | null;
  total: number;
  sales: number;
  /** Saldo a crédito de hoy (no del periodo). */
  balance: number;
};

export type TopProduct = {
  productId: string;
  product: string;
  baseUnit: string;
  qtyBase: number;
  /** Con su parte del descuento global: la suma cuadra con lo vendido. */
  total: number;
  sales: number;
};

export type CategoryTotal = { category: string; total: number; count: number };

export type IncomeExpenseReport = {
  incomeTotal: number;
  expenseTotal: number;
  /** Utilidad estimada = ingresos − egresos del periodo. */
  profit: number;
  incomeByCategory: CategoryTotal[];
  expenseByCategory: CategoryTotal[];
  byDay: { date: string; income: number; expense: number }[];
};

export type PurchasesReport = {
  total: number;
  count: number;
  bySupplier: { supplierId: string; supplier: string; total: number; count: number }[];
  byProduct: { product: string; baseUnit: string; qtyBase: number; total: number }[];
};

export const RECEIVABLE_BUCKETS = ['current', 'd1_7', 'd8_30', 'd31_plus'] as const;
export type ReceivableBucket = (typeof RECEIVABLE_BUCKETS)[number];

export const RECEIVABLE_BUCKET_LABEL: Record<ReceivableBucket, string> = {
  current: 'Al corriente',
  d1_7: '1 a 7 días',
  d8_30: '8 a 30 días',
  d31_plus: 'Más de 30 días',
};

/** Cuentas por cobrar al día de hoy (no lleva periodo). */
export type ReceivablesReport = {
  total: number;
  overdue: number;
  customers: number;
  buckets: { key: ReceivableBucket; total: number; count: number }[];
  byCustomer: {
    customerId: string;
    name: string;
    phone: string | null;
    balance: number;
    overdue: number;
    sales: number;
    maxDaysLate: number;
  }[];
};

export type CashClosingReportRow = {
  id: string;
  folio: string;
  date: string;
  openingCash: number;
  cashSales: number;
  transferSales: number;
  cardSales: number;
  otherIncome: number;
  cashExpenses: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  closedBy: string | null;
};

/** Todo lo que pinta la página de Reportes; lo que el rol no ve llega en null. */
export type ReportsData = {
  sales: SalesSummary;
  zones: ZoneSales[];
  customers: TopCustomer[];
  customerTypes: CustomerTypeSales[];
  products: TopProduct[];
  receivables: ReceivablesReport | null;
  incomeExpense: IncomeExpenseReport | null;
  purchases: PurchasesReport | null;
  closings: CashClosingReportRow[] | null;
};

// --- Tablero de Inicio ------------------------------------------------------

export type DashboardSale = {
  id: string;
  folio: string;
  customer: string;
  total: number;
  paymentMethod: SalePaymentMethod;
  status: SaleStatus;
  paymentStatus: SalePaymentStatus;
  date: string;
};

/** Un bloque por permiso (RPC `dashboard_summary`); null = el rol no lo ve. */
export type DashboardSummary = {
  today: string;
  sales: {
    todayTotal: number;
    todayCount: number;
    monthTotal: number;
    monthCount: number;
    latest: DashboardSale[];
  } | null;
  finance: {
    incomeToday: number;
    incomeMonth: number;
    expenseToday: number;
    expenseMonth: number;
    /** Utilidad estimada del mes = ingresos − egresos. */
    profitMonth: number;
    receivableTotal: number;
    receivableOverdue: number;
    overdueSales: number;
    customersWithDebt: number;
  } | null;
  inventory: {
    units: { unit: string; qty: number; products: number }[];
    low: { id: string; name: string; unit: string; qty: number; minStock: number }[];
  } | null;
  cash: { closedToday: boolean; lastDate: string | null } | null;
};

// --- Búsqueda global ----------------------------------------------------------

export type SearchResults = {
  customers: { id: string; folio: string; name: string; phone: string | null }[];
  sales: {
    id: string;
    folio: string;
    customer: string;
    total: number;
    date: string;
    status: SaleStatus;
  }[];
};

export const EMPTY_SEARCH: SearchResults = { customers: [], sales: [] };
