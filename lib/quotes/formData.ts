import 'server-only';

import type { NoteCustomerCredit, QuoteCustomerOption } from '@/components/quotes/QuoteForm';
import type { PriceTier } from '@/lib/catalogs/catalogs';
import { listCustomers } from '@/lib/customers/queries';
import { listStock } from '@/lib/inventory/queries';
import { presentationOptions, type PresentationOption } from '@/lib/pricing/queries';
import { listProducts } from '@/lib/products/queries';
import { listCustomerCredit, listCustomerOverdueDays } from '@/lib/sales/queries';
import { createClient } from '@/lib/supabase/server';

/**
 * Catálogos del formulario de cotización: clientes activos (más `keepCustomerId`,
 * el de la cotización que se edita aunque ya esté inactivo) y presentaciones
 * activas.
 */
export async function loadQuoteFormData(keepCustomerId?: string): Promise<{
  customers: QuoteCustomerOption[];
  presentations: PresentationOption[];
  zones: { id: string; name: string }[];
  customerTypes: { id: string; name: string; priceTier: PriceTier }[];
}> {
  const supabase = await createClient();
  const [customers, products, zones, types] = await Promise.all([
    listCustomers(),
    listProducts(),
    supabase.from('zones').select('id, name').eq('is_active', true).order('name'),
    supabase
      .from('customer_types')
      .select('id, name, default_price_tier')
      .eq('is_active', true)
      .order('name'),
  ]);
  return {
    zones: zones.data ?? [],
    customerTypes: (types.data ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      priceTier: t.default_price_tier,
    })),
    customers: customers
      .filter((c) => c.isActive || c.id === keepCustomerId)
      .map((c) => ({
        id: c.id,
        folio: c.folio,
        name: c.name,
        businessName: c.businessName,
        phone: c.phone,
        typeName: c.customerTypeName,
        priceTier: c.priceTier,
        address: c.address,
        mapsUrl: c.mapsUrl,
        zoneName: c.zoneName,
      })),
    presentations: presentationOptions(products),
  };
}

/**
 * Lo que la nota necesita para vender directo: crédito de cada cliente
 * (límite, días, saldo y atrasos) y existencias por almacén. Las existencias solo
 * llegan con `inventario.ver`; sin eso la nota no muestra el aviso y valida
 * el servidor.
 */
export async function loadNoteSaleData(options: { canSeeStock: boolean }): Promise<{
  credit: Record<string, NoteCustomerCredit>;
  stock: Record<string, Record<string, number>>;
}> {
  const [customers, balances, overdueDays, stock] = await Promise.all([
    listCustomers(),
    listCustomerCredit(),
    listCustomerOverdueDays(),
    options.canSeeStock ? listStock() : Promise.resolve([]),
  ]);
  const balanceById = new Map(balances.map((b) => [b.customerId, b]));
  return {
    credit: Object.fromEntries(
      customers.map((c) => [
        c.id,
        {
          limit: c.creditLimit,
          days: c.creditDays,
          balance: balanceById.get(c.id)?.balance ?? 0,
          overdue: balanceById.get(c.id)?.overdueBalance ?? 0,
          overdueDays: overdueDays[c.id] ?? 0,
        },
      ]),
    ),
    stock: Object.fromEntries(stock.map((s) => [s.productId, s.byWarehouse])),
  };
}
