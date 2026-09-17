import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/compras');

export const metadata: Metadata = { title: 'Compras' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('compras.ver');
  return <ModulePlaceholder title="Compras" description={ITEM?.description} />;
}
