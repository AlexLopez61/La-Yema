import 'server-only';

import type { MaterialRow } from '@/lib/materials/model';
import { createClient } from '@/lib/supabase/server';

export type { MaterialRow } from '@/lib/materials/model';

/**
 * Catálogo de materiales con las presentaciones que lleva cada uno (RLS:
 * `productos.ver`). Nunca hace fallar la página: sin permiso o en una base sin
 * la 0031, llega vacío.
 */
export async function listMaterials(): Promise<MaterialRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('materials')
    .select(
      'id, name, unit, cost, notes, is_active, created_at, updated_at, presentation_materials ( qty, product_presentations ( id, name, deleted_at, products ( name ) ) )',
    )
    .order('name', { ascending: true });
  if (error) {
    console.error('materials:', error.message);
    return [];
  }
  return (data ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    unit: m.unit,
    cost: Number(m.cost),
    notes: m.notes,
    isActive: m.is_active,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    usedBy: (m.presentation_materials ?? [])
      .flatMap((pm) => {
        const pres = pm.product_presentations;
        if (!pres || pres.deleted_at) return [];
        return [
          {
            presentationId: pres.id,
            productName: pres.products?.name ?? '—',
            presentationName: pres.name,
            qty: Number(pm.qty),
          },
        ];
      })
      .sort(
        (a, b) =>
          a.productName.localeCompare(b.productName, 'es') ||
          a.presentationName.localeCompare(b.presentationName, 'es'),
      ),
  }));
}
