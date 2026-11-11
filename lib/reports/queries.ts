import 'server-only';

import {
  RECEIVABLE_BUCKETS,
  type CashClosingReportRow,
  type CategoryTotal,
  type DashboardSummary,
  type IncomeExpenseReport,
  type PurchasesReport,
  type ReceivableBucket,
  type ReceivablesReport,
  type ReportsData,
  type SalesSummary,
  type SearchResults,
  type TopCustomer,
  type TopProduct,
  type ZoneSales,
  type CustomerTypeSales,
} from '@/lib/reports/model';
import { isOrderStage } from '@/lib/orders/model';
import type { SalePaymentMethod } from '@/lib/quotes/model';
import { getInventoryEnabled } from '@/lib/inventory/settings';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

export type Period = { from: string; to: string };

type Obj = Record<string, Json | undefined>;

function obj(data: Json | null | undefined): Obj {
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Obj) : {};
}
function list(data: Json | null | undefined): Obj[] {
  return Array.isArray(data) ? data.map(obj) : [];
}
const num = (v: Json | undefined): number => Number(v ?? 0);
const str = (v: Json | undefined): string => (typeof v === 'string' ? v : String(v ?? ''));
const strOrNull = (v: Json | undefined): string | null => (typeof v === 'string' ? v : null);

/** Resumen de ventas del periodo (RPC `report_sales_summary`, con `reportes.ver`). */
export async function getSalesSummary(period: Period): Promise<SalesSummary> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_sales_summary', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`report_sales_summary: ${error.message}`);
  const o = obj(data);
  return {
    total: num(o.total),
    count: num(o.count),
    avgTicket: num(o.avg_ticket),
    cashTotal: num(o.cash_total),
    creditTotal: num(o.credit_total),
    cancelledCount: num(o.cancelled_count),
    cancelledTotal: num(o.cancelled_total),
    byDay: list(o.by_day).map((d) => ({
      date: str(d.date),
      total: num(d.total),
      count: num(d.count),
    })),
    byMethod: list(o.by_method).map((m) => ({
      method: str(m.method) as SalesSummary['byMethod'][number]['method'],
      total: num(m.total),
      count: num(m.count),
    })),
  };
}

export async function getSalesByZone(period: Period): Promise<ZoneSales[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_sales_by_zone', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`report_sales_by_zone: ${error.message}`);
  return (data ?? []).map((z) => ({
    zoneId: z.zone_id,
    zone: z.zone,
    total: Number(z.total),
    sales: z.sales,
    customers: z.customers,
  }));
}

export async function getSalesByCustomerType(period: Period): Promise<CustomerTypeSales[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_sales_by_customer_type', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`report_sales_by_customer_type: ${error.message}`);
  return (data ?? []).map((t) => ({
    customerTypeId: t.customer_type_id,
    customerType: t.customer_type,
    total: Number(t.total),
    sales: t.sales,
    customers: t.customers,
  }));
}

export async function getTopCustomers(period: Period, limit = 20): Promise<TopCustomer[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_top_customers', {
    p_from: period.from,
    p_to: period.to,
    p_limit: limit,
  });
  if (error) throw new Error(`report_top_customers: ${error.message}`);
  return (data ?? []).map((c) => ({
    customerId: c.customer_id,
    folio: c.folio,
    name: c.name,
    zone: c.zone,
    total: Number(c.total),
    sales: c.sales,
    balance: Number(c.balance),
  }));
}

export async function getTopProducts(period: Period, limit = 20): Promise<TopProduct[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_top_products', {
    p_from: period.from,
    p_to: period.to,
    p_limit: limit,
  });
  if (error) throw new Error(`report_top_products: ${error.message}`);
  return (data ?? []).map((p) => ({
    productId: p.product_id,
    product: p.product,
    baseUnit: p.base_unit,
    qtyBase: Number(p.qty_base),
    total: Number(p.total),
    sales: p.sales,
  }));
}

function categories(data: Json | undefined): CategoryTotal[] {
  return list(data).map((c) => ({
    category: str(c.category),
    total: num(c.total),
    count: num(c.count),
  }));
}

/** Ingresos, egresos y utilidad estimada (RPC `report_income_expense`, con `reportes.ver_finanzas`). */
export async function getIncomeExpense(period: Period): Promise<IncomeExpenseReport> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_income_expense', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`report_income_expense: ${error.message}`);
  const o = obj(data);
  return {
    incomeTotal: num(o.income_total),
    expenseTotal: num(o.expense_total),
    profit: num(o.profit),
    incomeByCategory: categories(o.income_by_category),
    expenseByCategory: categories(o.expense_by_category),
    byDay: list(o.by_day).map((d) => ({
      date: str(d.date),
      income: num(d.income),
      expense: num(d.expense),
    })),
  };
}

export async function getPurchasesReport(period: Period): Promise<PurchasesReport> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_purchases', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`report_purchases: ${error.message}`);
  const o = obj(data);
  return {
    total: num(o.total),
    count: num(o.count),
    bySupplier: list(o.by_supplier).map((s) => ({
      supplierId: str(s.supplier_id),
      supplier: str(s.supplier),
      total: num(s.total),
      count: num(s.count),
    })),
    byProduct: list(o.by_product).map((p) => ({
      product: str(p.product),
      baseUnit: str(p.base_unit),
      qtyBase: num(p.qty_base),
      total: num(p.total),
    })),
  };
}

/** Cuentas por cobrar al día de hoy (RPC `report_receivables`). */
export async function getReceivablesReport(): Promise<ReceivablesReport> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_receivables');
  if (error) throw new Error(`report_receivables: ${error.message}`);
  const o = obj(data);
  return {
    total: num(o.total),
    overdue: num(o.overdue),
    customers: num(o.customers),
    buckets: list(o.buckets).flatMap((b) => {
      const key = str(b.key) as ReceivableBucket;
      return RECEIVABLE_BUCKETS.includes(key)
        ? [{ key, total: num(b.total), count: num(b.count) }]
        : [];
    }),
    byCustomer: list(o.by_customer).map((c) => ({
      customerId: str(c.customer_id),
      name: str(c.name),
      phone: strOrNull(c.phone),
      balance: num(c.balance),
      overdue: num(c.overdue),
      sales: num(c.sales),
      maxDaysLate: num(c.max_days_late),
    })),
  };
}

export async function getCashClosingsReport(period: Period): Promise<CashClosingReportRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_cash_closings', {
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`report_cash_closings: ${error.message}`);
  return (data ?? []).map((c) => ({
    id: c.id,
    folio: c.folio,
    date: c.date,
    openingCash: Number(c.opening_cash),
    cashSales: Number(c.cash_sales),
    transferSales: Number(c.transfer_sales),
    cardSales: Number(c.card_sales),
    otherIncome: Number(c.other_income),
    cashExpenses: Number(c.cash_expenses),
    routeCash: Number(c.route_cash ?? 0),
    expectedCash: Number(c.expected_cash),
    countedCash: Number(c.counted_cash),
    difference: Number(c.difference),
    closedBy: c.closed_by,
  }));
}

/** Todos los reportes del periodo en paralelo; los de finanzas solo si el rol los ve. */
/**
 * Los reportes que este rol puede ver: `reportes.ver` los de venta,
 * `reportes.ver_finanzas` los de dinero y `reportes.ver_compras` (o finanzas)
 * el de compras. Lo que no puede ver no se consulta y llega en null.
 */
export type ReportAccess = { sales: boolean; finance: boolean; purchases: boolean };

export async function getReportsData(period: Period, access: ReportAccess): Promise<ReportsData> {
  const [
    sales,
    zones,
    customers,
    customerTypes,
    products,
    receivables,
    incomeExpense,
    purchases,
    closings,
  ] = await Promise.all([
    access.sales ? getSalesSummary(period) : null,
    access.sales ? getSalesByZone(period) : null,
    access.sales ? getTopCustomers(period) : null,
    access.sales ? getSalesByCustomerType(period) : null,
    access.sales ? getTopProducts(period) : null,
    access.finance ? getReceivablesReport() : null,
    access.finance ? getIncomeExpense(period) : null,
    access.purchases ? getPurchasesReport(period) : null,
    access.finance ? getCashClosingsReport(period) : null,
  ]);
  return {
    sales,
    zones,
    customers,
    customerTypes,
    products,
    receivables,
    incomeExpense,
    purchases,
    closings,
  };
}

/** Tablero de Inicio (RPC `dashboard_summary`): cada bloque llega solo con su permiso. */
export async function getDashboardSummary(): Promise<DashboardSummary> {
  const supabase = await createClient();
  const [{ data, error }, inventoryEnabled] = await Promise.all([
    supabase.rpc('dashboard_summary'),
    getInventoryEnabled(),
  ]);
  if (error) throw new Error(`dashboard_summary: ${error.message}`);
  const o = obj(data);
  // Con el control de inventario apagado (0039) el Inicio no habla de existencias.
  if (!inventoryEnabled) o.inventory = null;
  const sales = o.sales ? obj(o.sales) : null;
  const finance = o.finance ? obj(o.finance) : null;
  const inventory = o.inventory ? obj(o.inventory) : null;
  const cash = o.cash ? obj(o.cash) : null;
  const purchases = o.purchases ? obj(o.purchases) : null;
  const seller = o.seller ? obj(o.seller) : null;

  return {
    today: str(o.today),
    sales: sales && {
      todayTotal: num(sales.today_total),
      todayCount: num(sales.today_count),
      monthTotal: num(sales.month_total),
      monthCount: num(sales.month_count),
      latest: list(sales.latest).map((s) => ({
        id: str(s.id),
        folio: str(s.folio),
        customer: str(s.customer),
        total: num(s.total),
        paymentMethod: str(s.payment_method) as SalePaymentMethod,
        status: s.status === 'cancelada' ? ('cancelada' as const) : ('activa' as const),
        paymentStatus:
          s.payment_status === 'pagado' || s.payment_status === 'parcial'
            ? s.payment_status
            : ('pendiente' as const),
        date: str(s.date),
      })),
      pendingOrders: num(sales.pending_orders),
    },
    finance: finance && {
      incomeToday: num(finance.income_today),
      incomeMonth: num(finance.income_month),
      expenseToday: num(finance.expense_today),
      expenseMonth: num(finance.expense_month),
      profitMonth: num(finance.income_month) - num(finance.expense_month),
      receivableTotal: num(finance.receivable_total),
      receivableOverdue: num(finance.receivable_overdue),
      overdueSales: num(finance.overdue_sales),
      customersWithDebt: num(finance.customers_with_debt),
    },
    inventory: inventory && {
      units: list(inventory.units).map((u) => ({
        unit: str(u.unit),
        qty: num(u.qty),
        products: num(u.products),
      })),
      low: list(inventory.low).map((l) => ({
        id: str(l.id),
        name: str(l.name),
        unit: str(l.unit),
        qty: num(l.qty),
        minStock: num(l.min_stock),
      })),
    },
    cash: cash && {
      closedToday: cash.closed_today === true,
      lastDate: strOrNull(cash.last_date),
    },
    purchases: purchases && {
      monthTotal: num(purchases.month_total),
      monthCount: num(purchases.month_count),
      pendingCosts: num(purchases.pending_costs),
      latest: list(purchases.latest).map((p) => ({
        id: str(p.id),
        folio: str(p.folio),
        supplier: str(p.supplier),
        total: num(p.total),
        date: str(p.date),
      })),
    },
    seller: seller && {
      monthTotal: num(seller.month_total),
      monthCount: num(seller.month_count),
      toConfirm: num(seller.to_confirm),
      openQuotes: num(seller.open_quotes),
      toDeliver: num(seller.to_deliver),
      latest: list(seller.latest).flatMap((l) => {
        const stage = str(l.stage);
        if (!isOrderStage(stage)) return [];
        return [
          {
            id: str(l.id),
            folio: str(l.sale_folio || l.quote_folio),
            customer: str(l.customer),
            total: num(l.total),
            stage,
            date: str(l.date),
          },
        ];
      }),
    },
  };
}

/** Búsqueda global (RPC `global_search`, SECURITY INVOKER: manda la RLS). */
export async function searchEverything(query: string): Promise<SearchResults> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('global_search', { p_query: query });
  if (error) throw new Error(`global_search: ${error.message}`);
  const o = obj(data);
  return {
    customers: list(o.customers).map((c) => ({
      id: str(c.id),
      folio: str(c.folio),
      name: str(c.name),
      phone: strOrNull(c.phone),
    })),
    sales: list(o.sales).map((s) => ({
      id: str(s.id),
      folio: str(s.folio),
      customer: str(s.customer),
      total: num(s.total),
      date: str(s.date),
      status: s.status === 'cancelada' ? ('cancelada' as const) : ('activa' as const),
    })),
    suppliers: list(o.suppliers).map((s) => ({
      id: str(s.id),
      folio: str(s.folio),
      name: str(s.name),
      phone: strOrNull(s.phone),
    })),
    purchases: list(o.purchases).map((p) => ({
      id: str(p.id),
      folio: str(p.folio),
      supplier: str(p.supplier),
      total: num(p.total),
      date: str(p.date),
    })),
  };
}
