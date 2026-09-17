'use client';

import * as React from 'react';

import type { PermissionKey } from '@/lib/permissions';

/**
 * Permisos del usuario actual, provistos una vez desde el layout del dashboard
 * para que cualquier componente cliente decida qué renderizar (regla 12 del
 * kit: lo que no se puede hacer no se renderiza). El servidor sigue siendo la
 * autoridad: cada action y cada RPC vuelven a verificar.
 */
const PermissionsContext = React.createContext<ReadonlySet<string>>(new Set());

export function PermissionsProvider({
  permissions,
  children,
}: {
  permissions: readonly string[];
  children: React.ReactNode;
}) {
  const value = React.useMemo(() => new Set(permissions), [permissions]);
  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): ReadonlySet<string> {
  return React.useContext(PermissionsContext);
}

/** `true` si el usuario tiene el permiso (o alguno de la lista). */
export function useCan(key: PermissionKey | readonly PermissionKey[]): boolean {
  const permissions = usePermissions();
  const keys = Array.isArray(key) ? key : [key as PermissionKey];
  return keys.some((k) => permissions.has(k));
}
