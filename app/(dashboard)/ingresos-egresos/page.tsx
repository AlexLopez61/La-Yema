import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/ingresos-egresos');

export const metadata: Metadata = { title: 'Ingresos y egresos' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('ingresos.ver', 'egresos.ver');
  return <ModulePlaceholder title="Ingresos y egresos" description={ITEM?.description} />;
}
