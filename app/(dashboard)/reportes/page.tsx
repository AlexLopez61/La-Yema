import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/reportes');

export const metadata: Metadata = { title: 'Reportes' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('reportes.ver');
  return <ModulePlaceholder title="Reportes" description={ITEM?.description} />;
}
