import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/cuentas-por-cobrar');

export const metadata: Metadata = { title: 'Cuentas por cobrar' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('cobranza.ver');
  return <ModulePlaceholder title="Cuentas por cobrar" description={ITEM?.description} />;
}
