import * as React from 'react';
import type { Metadata } from 'next';

import { CashEntriesView } from '@/components/cash/CashEntriesView';
import { ModuleTabs } from '@/components/shared/ModuleTabs';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import type { CashCategoryOption, CashEntryKind, CashEntryRow } from '@/lib/cash/model';
import { listCashCategories, listCashEntries } from '@/lib/cash/queries';
import { MONEY_METHODS, type MoneyMethod } from '@/lib/finance/money';
import { listSuppliers } from '@/lib/suppliers/queries';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

export const metadata: Metadata = { title: 'Ingresos y egresos' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TAB_KIND: Record<string, CashEntryKind> = { ingresos: 'income', egresos: 'expense' };

function isMoneyMethod(value: string | undefined): value is MoneyMethod {
  return value !== undefined && (MONEY_METHODS as string[]).includes(value);
}

/**
 * Ingresos y egresos (Más) · M0 con tabs de módulo (`?tab=`): Ingresos con
 * `ingresos.ver` y Egresos con `egresos.ver`; la página abre con cualquiera
 * de los dos. Periodo (mes en curso por defecto), categoría y forma de pago
 * viven en la URL (`?desde&hasta&preset&categoria&forma`) y se resuelven
 * aquí. Como el cambio de tab es shallow (no vuelve al servidor), se cargan
 * las dos listas visibles; la categoría solo aplica al tab donde se eligió.
 */
export default async function IngresosEgresosPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    desde?: string;
    hasta?: string;
    preset?: string;
    categoria?: string;
    forma?: string;
  }>;
}) {
  const profile = await requirePagePermission('ingresos.ver', 'egresos.ver');
  const canSeeIncome = profile.permissions.includes('ingresos.ver');
  const canSeeExpense = profile.permissions.includes('egresos.ver');
  const canRegisterExpense = profile.permissions.includes('egresos.registrar');
  const params = await searchParams;

  // Mismo criterio que ModuleTabs: el tab de la URL si es visible, si no el primero.
  const visibleKinds: CashEntryKind[] = [
    ...(canSeeIncome ? (['income'] as const) : []),
    ...(canSeeExpense ? (['expense'] as const) : []),
  ];
  const requested = params.tab ? TAB_KIND[params.tab] : undefined;
  const activeKind = requested && visibleKinds.includes(requested) ? requested : visibleKinds[0];

  const isDefaultRange = !params.preset && !params.desde && !params.hasta;
  const dateWindow = resolveDateWindow(isDefaultRange ? { preset: 'this_month' } : params);
  const categoryId = params.categoria && UUID.test(params.categoria) ? params.categoria : undefined;
  const method = isMoneyMethod(params.forma) ? params.forma : undefined;

  const filtersFor = (kind: CashEntryKind) => ({
    from: dateWindow.from,
    to: dateWindow.to,
    method,
    categoryId: kind === activeKind ? categoryId : undefined,
  });

  const [incomes, incomeCategories, expenses, expenseCategories, suppliers] = await Promise.all([
    canSeeIncome ? listCashEntries('income', filtersFor('income')) : ([] as CashEntryRow[]),
    canSeeIncome ? listCashCategories('income') : ([] as CashCategoryOption[]),
    canSeeExpense ? listCashEntries('expense', filtersFor('expense')) : ([] as CashEntryRow[]),
    canSeeExpense ? listCashCategories('expense') : ([] as CashCategoryOption[]),
    canRegisterExpense ? listSuppliers() : [],
  ]);

  const range = { from: dateWindow.from, to: dateWindow.to, preset: dateWindow.preset };
  const viewFilters = (kind: CashEntryKind) => ({
    range,
    isDefaultRange,
    method,
    categoryId: kind === activeKind ? categoryId : undefined,
  });

  return (
    <React.Suspense fallback={null}>
      <ModuleTabs
        tabs={[
          { value: 'ingresos', label: 'Ingresos', visible: canSeeIncome },
          { value: 'egresos', label: 'Egresos', visible: canSeeExpense },
        ]}
        panels={{
          ingresos: (
            <CashEntriesView
              kind="income"
              entries={incomes}
              categories={incomeCategories}
              suppliers={[]}
              filters={viewFilters('income')}
            />
          ),
          egresos: (
            <CashEntriesView
              kind="expense"
              entries={expenses}
              categories={expenseCategories}
              suppliers={suppliers
                .filter((s) => s.isActive)
                .map((s) => ({ id: s.id, name: s.name }))}
              filters={viewFilters('expense')}
            />
          ),
        }}
      />
    </React.Suspense>
  );
}
