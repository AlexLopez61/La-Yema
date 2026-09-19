import 'server-only';

import type { SaleCustomerOption } from '@/components/sales/SaleForm';
import { listCustomers } from '@/lib/customers/queries';
import type { WarehouseRow } from '@/lib/inventory/model';
import { listStock, listWarehouses } from '@/lib/inventory/queries';
import { presentationOptions, type PresentationOption } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';
import { listCustomerCredit } from '@/lib/sales/queries';

/**
 * Catálogos del formulario de venta: clientes activos con su saldo a crédito,
 * almacenes activos, presentaciones activas y existencias por almacén (solo
 * si el rol ve inventario; sin eso el formulario no muestra el aviso y valida
 * el servidor). `keep*` conserva el cliente y el almacén de la venta que se
 * edita aunque ya estén inactivos.
 */
export async function loadSaleFormData(options: {
  canSeeStock: boolean;
  keepCustomerId?: string;
  keepWarehouseId?: string;
}): Promise<{
  customers: SaleCustomerOption[];
  warehouses: WarehouseRow[];
  presentations: PresentationOption[];
  stock: Record<string, Record<string, number>>;
}> {
  const [customers, credit, warehouses, products, stock] = await Promise.all([
    listCustomers(),
    listCustomerCredit(),
    listWarehouses(),
    listProducts(),
    options.canSeeStock ? listStock() : Promise.resolve([]),
  ]);
  const creditById = new Map(credit.map((c) => [c.customerId, c]));

  return {
    customers: customers
      .filter((c) => c.isActive || c.id === options.keepCustomerId)
      .map((c) => ({
        id: c.id,
        folio: c.folio,
        name: c.name,
        businessName: c.businessName,
        phone: c.phone,
        typeName: c.customerTypeName,
        priceTier: c.priceTier,
        zoneName: c.zoneName,
        creditLimit: c.creditLimit,
        creditDays: c.creditDays,
        balance: creditById.get(c.id)?.balance ?? 0,
        overdueBalance: creditById.get(c.id)?.overdueBalance ?? 0,
      })),
    warehouses: warehouses.filter((w) => w.isActive || w.id === options.keepWarehouseId),
    presentations: presentationOptions(products),
    stock: Object.fromEntries(stock.map((s) => [s.productId, s.byWarehouse])),
  };
}
