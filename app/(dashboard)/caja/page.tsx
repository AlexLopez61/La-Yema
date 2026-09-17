import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/caja');

export const metadata: Metadata = { title: 'Caja' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('caja.ver');
  return <ModulePlaceholder title="Caja" description={ITEM?.description} />;
}
