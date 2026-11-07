import 'server-only';

import { MONEY_METHOD_LABEL } from '@/lib/finance/money';
import { formatDate } from '@/lib/i18n/formatters';
import { SALE_PAYMENT_METHOD_LABEL } from '@/lib/quotes/model';
import { RECEIVABLE_BUCKET_LABEL, type ReportExport } from '@/lib/reports/model';
import {
  getCashClosingsReport,
  getIncomeExpense,
  getPurchasesReport,
  getReceivablesReport,
  getSalesByCustomerType,
  getSalesByZone,
  getSalesSummary,
  getTopCustomers,
  getTopProducts,
  type Period,
} from '@/lib/reports/queries';

type Cell = string | number | null | undefined;
type Sheet = { filename: string; rows: Cell[][] };

/** BOM UTF-8: sin él Excel abre los acentos como «Ã³». */
const BOM = '﻿';

function cell(value: Cell): string {
  if (value === null || value === undefined) return '';
  // Los números van sin formato (punto decimal) para que Excel los sume.
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  // Una celda que empieza con = + - @ se neutraliza: Excel la evaluaría como fórmula.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV para Excel: BOM UTF-8, coma como separador y CRLF entre filas. */
export function toCsv(rows: Cell[][]): string {
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const blank: Cell[] = [];

/** Arma las filas de un reporte; quien llama ya validó los permisos. */
export async function buildReportSheet(report: ReportExport, period: Period): Promise<Sheet> {
  const span = `${period.from}_${period.to}`;
  const header: Cell[][] = [
    ['Doña Huevos'],
    ['Periodo', `${formatDate(period.from)} a ${formatDate(period.to)}`],
    blank,
  ];

  switch (report) {
    case 'ventas': {
      const r = await getSalesSummary(period);
      return {
        filename: `ventas_${span}.csv`,
        rows: [
          ['Doña Huevos · Ventas'],
          ...header.slice(1),
          ['Total vendido', r.total],
          ['Número de ventas', r.count],
          ['Ticket promedio', r.avgTicket],
          ['De contado', r.cashTotal],
          ['A crédito', r.creditTotal],
          ['Canceladas (no suman)', r.cancelledCount, r.cancelledTotal],
          blank,
          ['Forma de pago', 'Ventas', 'Total'],
          ...r.byMethod.map((m) => [SALE_PAYMENT_METHOD_LABEL[m.method], m.count, m.total]),
          blank,
          ['Fecha', 'Ventas', 'Total'],
          ...r.byDay.map((d) => [formatDate(d.date), d.count, d.total]),
        ],
      };
    }
    case 'clientes': {
      const rows = await getTopCustomers(period, 500);
      return {
        filename: `clientes_${span}.csv`,
        rows: [
          ['Doña Huevos · Clientes que más compran'],
          ...header.slice(1),
          ['Folio', 'Cliente', 'Zona', 'Ventas', 'Total comprado', 'Saldo a crédito hoy'],
          ...rows.map((c) => [c.folio, c.name, c.zone ?? '', c.sales, c.total, c.balance]),
        ],
      };
    }
    case 'productos': {
      const rows = await getTopProducts(period, 500);
      return {
        filename: `productos_${span}.csv`,
        rows: [
          ['Doña Huevos · Productos más vendidos'],
          ...header.slice(1),
          ['Producto', 'Cantidad', 'Unidad', 'Ventas', 'Total vendido'],
          ...rows.map((p) => [p.product, p.qtyBase, p.baseUnit, p.sales, p.total]),
        ],
      };
    }
    case 'tipos-de-cliente': {
      const rows = await getSalesByCustomerType(period);
      return {
        filename: `tipos-de-cliente_${span}.csv`,
        rows: [
          ['Doña Huevos · Ventas por tipo de cliente'],
          ...header.slice(1),
          ['Tipo de cliente', 'Ventas', 'Clientes', 'Total vendido'],
          ...rows.map((t) => [t.customerType, t.sales, t.customers, t.total]),
        ],
      };
    }
    case 'zonas': {
      const rows = await getSalesByZone(period);
      return {
        filename: `zonas_${span}.csv`,
        rows: [
          ['Doña Huevos · Ventas por zona'],
          ...header.slice(1),
          ['Zona', 'Ventas', 'Clientes', 'Total vendido'],
          ...rows.map((z) => [z.zone, z.sales, z.customers, z.total]),
        ],
      };
    }
    case 'por-cobrar': {
      const r = await getReceivablesReport();
      return {
        filename: `cuentas-por-cobrar_${period.to}.csv`,
        rows: [
          ['Doña Huevos · Cuentas por cobrar'],
          ['Al día', formatDate(period.to)],
          blank,
          ['Por cobrar', r.total],
          ['Vencido', r.overdue],
          ['Clientes con adeudo', r.customers],
          blank,
          ['Antigüedad', 'Ventas', 'Saldo'],
          ...r.buckets.map((b) => [RECEIVABLE_BUCKET_LABEL[b.key], b.count, b.total]),
          blank,
          ['Cliente', 'Teléfono', 'Ventas con saldo', 'Saldo', 'Vencido', 'Días de atraso (máx.)'],
          ...r.byCustomer.map((c) => [
            c.name,
            c.phone ?? '',
            c.sales,
            c.balance,
            c.overdue,
            c.maxDaysLate,
          ]),
        ],
      };
    }
    case 'ingresos-egresos': {
      const r = await getIncomeExpense(period);
      return {
        filename: `ingresos-egresos_${span}.csv`,
        rows: [
          ['Doña Huevos · Ingresos y egresos'],
          ...header.slice(1),
          ['Ingresos', r.incomeTotal],
          ['Egresos', r.expenseTotal],
          ['Utilidad estimada', r.profit],
          blank,
          ['Categoría de ingreso', 'Movimientos', 'Total'],
          ...r.incomeByCategory.map((c) => [c.category, c.count, c.total]),
          blank,
          ['Categoría de egreso', 'Movimientos', 'Total'],
          ...r.expenseByCategory.map((c) => [c.category, c.count, c.total]),
          blank,
          ['Fecha', 'Ingresos', 'Egresos', 'Diferencia'],
          ...r.byDay.map((d) => [formatDate(d.date), d.income, d.expense, d.income - d.expense]),
        ],
      };
    }
    case 'compras': {
      const r = await getPurchasesReport(period);
      return {
        filename: `compras_${span}.csv`,
        rows: [
          ['Doña Huevos · Compras'],
          ...header.slice(1),
          ['Total comprado', r.total],
          ['Número de compras', r.count],
          blank,
          ['Proveedor', 'Compras', 'Total'],
          ...r.bySupplier.map((s) => [s.supplier, s.count, s.total]),
          blank,
          ['Producto', 'Cantidad', 'Unidad', 'Total'],
          ...r.byProduct.map((p) => [p.product, p.qtyBase, p.baseUnit, p.total]),
        ],
      };
    }
    case 'cortes': {
      const rows = await getCashClosingsReport(period);
      return {
        filename: `cortes_${span}.csv`,
        rows: [
          ['Doña Huevos · Cortes de caja'],
          ...header.slice(1),
          [
            'Folio',
            'Fecha',
            'Caja inicial',
            `Ventas y abonos en ${MONEY_METHOD_LABEL.efectivo.toLowerCase()}`,
            'Transferencias',
            'Tarjeta',
            'Otros ingresos en efectivo',
            'Egresos en efectivo',
            'Rutas',
            'Efectivo esperado',
            'Efectivo contado',
            'Diferencia',
            'Cerró',
          ],
          ...rows.map((c) => [
            c.folio,
            formatDate(c.date),
            c.openingCash,
            c.cashSales,
            c.transferSales,
            c.cardSales,
            c.otherIncome,
            c.cashExpenses,
            c.routeCash,
            c.expectedCash,
            c.countedCash,
            c.difference,
            c.closedBy ?? '',
          ]),
        ],
      };
    }
  }
}
