import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/proveedores');

export const metadata: Metadata = { title: 'Proveedores' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('proveedores.ver');
  return <ModulePlaceholder title="Proveedores" description={ITEM?.description} />;
}
