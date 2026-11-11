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
/** ¿La app cuenta inventario? (Configuración › Inventario, 0039). */
const InventoryContext = React.createContext(true);

export function PermissionsProvider({
  permissions,
  inventoryEnabled = true,
  children,
}: {
  permissions: readonly string[];
  inventoryEnabled?: boolean;
  children: React.ReactNode;
}) {
  const value = React.useMemo(() => new Set(permissions), [permissions]);
  return (
    <PermissionsContext.Provider value={value}>
      <InventoryContext.Provider value={inventoryEnabled}>{children}</InventoryContext.Provider>
    </PermissionsContext.Provider>
  );
}

/**
 * ¿La app cuenta inventario? Con él apagado los permisos ya llegan sin
 * `inventario.*`; esto es para lo que no depende de un permiso (el «regresa
 * en buen estado» de una cancelación, el almacén de una compra).
 */
export function useInventoryEnabled(): boolean {
  return React.useContext(InventoryContext);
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
