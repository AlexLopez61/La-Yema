/**
 * Catálogo de permisos. La fuente de verdad es la semilla de
 * `supabase/migrations/0002_access.sql`; este archivo la refleja para tipar
 * `requirePermission`, la navegación y los gates de la UI. Al agregar un
 * permiso en una migración, se agrega aquí.
 */

export const PERMISSION_KEYS = [
  'clientes.ver',
  'clientes.crear',
  'clientes.editar',
  'clientes.desactivar',
  'productos.ver',
  'productos.crear',
  'productos.editar',
  'productos.desactivar',
  'proveedores.ver',
  'proveedores.crear',
  'proveedores.editar',
  'proveedores.desactivar',
  'inventario.ver',
  'inventario.ajustar',
  'inventario.trasladar',
  'inventario.merma',
  'compras.ver',
  'compras.registrar',
  'precios.ver',
  'precios.editar',
  'cotizaciones.ver',
  'cotizaciones.crear',
  'cotizaciones.editar',
  // `cotizaciones.convertir` desapareció en la 0015: confirmar una venta pide `ventas.crear`.
  'ventas.ver',
  'ventas.crear',
  'ventas.modificar',
  'ventas.cancelar',
  'ventas.cambiar_precio',
  'ventas.exceder_credito',
  'cobranza.ver',
  'cobranza.registrar_abono',
  'facturas.ver',
  'facturas.registrar',
  'entregas.ver',
  'entregas.marcar',
  'entregas.cobrar',
  'entregas.despachar',
  'entregas.vehiculos',
  'portal.pedidos',
  'portal.clientes',
  'ingresos.ver',
  'ingresos.registrar',
  'egresos.ver',
  'egresos.registrar',
  'caja.ver',
  'caja.corte',
  'reportes.ver',
  'reportes.ver_finanzas',
  'reportes.ver_compras',
  'reportes.exportar',
  'configuracion.catalogos',
  'configuracion.usuarios',
  'configuracion.roles',
  'configuracion.actividad',
  'configuracion.entregas',
  'configuracion.inventario',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

const KEY_SET: ReadonlySet<string> = new Set(PERMISSION_KEYS);

export function isPermissionKey(value: string): value is PermissionKey {
  return KEY_SET.has(value);
}

/** Módulos en el orden en que se muestran en la matriz de permisos. */
export const PERMISSION_MODULES: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'clientes', label: 'Clientes' },
  { key: 'productos', label: 'Productos' },
  { key: 'proveedores', label: 'Proveedores' },
  { key: 'inventario', label: 'Inventario' },
  { key: 'compras', label: 'Compras' },
  { key: 'precios', label: 'Precios por cliente' },
  { key: 'cotizaciones', label: 'Cotizaciones' },
  { key: 'ventas', label: 'Ventas' },
  { key: 'cobranza', label: 'Cuentas por cobrar' },
  { key: 'facturas', label: 'Facturas' },
  { key: 'entregas', label: 'Entregas' },
  { key: 'portal', label: 'Portal de vendedores' },
  { key: 'ingresos', label: 'Ingresos' },
  { key: 'egresos', label: 'Egresos' },
  { key: 'caja', label: 'Caja' },
  { key: 'reportes', label: 'Reportes' },
  { key: 'configuracion', label: 'Configuración' },
];

export function moduleLabel(module: string): string {
  return PERMISSION_MODULES.find((m) => m.key === module)?.label ?? module;
}

/** Permisos que dan acceso a Configuración (basta uno). */
export const CONFIG_PERMISSIONS: readonly PermissionKey[] = [
  'configuracion.usuarios',
  'configuracion.roles',
  'configuracion.catalogos',
  'configuracion.actividad',
  'configuracion.entregas',
  'configuracion.inventario',
];
