import type { Metadata } from 'next';

import { ModulePlaceholder } from '@/components/shell/ModulePlaceholder';
import { requirePagePermission } from '@/lib/auth/requirePermission';
import { findNavItem } from '@/lib/navigation';

const ITEM = findNavItem('/cotizaciones');

export const metadata: Metadata = { title: 'Cotizaciones' };

/** Relleno hasta que el módulo se construya con su molde (PLAN.md). */
export default async function Page() {
  await requirePagePermission('cotizaciones.ver');
  return <ModulePlaceholder title="Cotizaciones" description={ITEM?.description} />;
}
