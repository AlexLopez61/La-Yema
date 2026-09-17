'use client';

import { ModuleCard } from '@/components/inicio/ModuleCard';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { canSeeNavItem, CONFIG_SECTIONS } from '@/lib/navigation';

/** Secciones de Configuración visibles para el usuario (hub M10). */
export function ConfigSectionsGrid() {
  const permissions = usePermissions();
  const entries = CONFIG_SECTIONS.filter((item) => canSeeNavItem(item, permissions));

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {entries.map((entry) => (
        <li key={entry.href} className="min-w-0">
          <ModuleCard entry={entry} />
        </li>
      ))}
    </ul>
  );
}
