'use client';

import { ModuleCard } from '@/components/inicio/ModuleCard';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { filterNavigation } from '@/lib/navigation';

/**
 * Rejilla de módulos del inicio: los mismos items del sidebar (sin Inicio),
 * filtrados por los permisos del usuario. Componente de cliente para que los
 * iconos no crucen la frontera servidor → cliente como props.
 */
export function ModuleGrid() {
  const permissions = usePermissions();
  const entries = filterNavigation(permissions)
    .flatMap((group) => group.items)
    .filter((item) => item.href !== '/');

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => (
        <li key={entry.href} className="min-w-0">
          <ModuleCard entry={entry} />
        </li>
      ))}
    </ul>
  );
}
