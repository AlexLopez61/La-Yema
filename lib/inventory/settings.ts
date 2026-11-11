import 'server-only';

import { cache } from 'react';

import { createClient } from '@/lib/supabase/server';

/**
 * ¿La app cuenta inventario? (Configuración › Inventario, 0039). Cacheado por
 * request. Si la lectura falla —sin la 0039 aplicada, por ejemplo— cuenta,
 * como siempre.
 */
export const getInventoryEnabled = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('inventory_enabled');
  if (error || typeof data !== 'boolean') return true;
  return data;
});
