import type { Route } from 'next';
import {
  Activity,
  ArrowLeftRight,
  ChartColumn,
  FileText,
  HandCoins,
  Home,
  LayoutGrid,
  ListTree,
  MapPinned,
  Package,
  PackageCheck,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Truck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { CONFIG_PERMISSIONS, type PermissionKey } from '@/lib/permissions';

/**
 * Navegación del shell (propuesta §3). La leen el sidebar (`AppSidebar`), el
 * breadcrumb (`SiteHeader`), la rejilla de módulos del inicio y las páginas
 * de relleno.
 *
 * - Grupo sin `label`: sus items van planos al nivel superior.
 * - `drilldown`: el sidebar se reemplaza por los items del grupo con «Volver».
 * - `permission`: el item se muestra solo si el usuario tiene ese permiso (o
 *   alguno de la lista). Sin `permission`, lo ve todo usuario con sesión.
 */
export type NavItem = {
  href: Route;
  label: string;
  icon: LucideIcon;
  /** Una línea para las cards de módulo (inicio, hub de configuración). */
  description?: string;
  permission?: PermissionKey | readonly PermissionKey[];
  /** Additional permissions which must all be present. */
  allPermissions?: readonly PermissionKey[];
};

export type NavGroup = {
  label?: string;
  icon?: LucideIcon;
  drilldown?: boolean;
  items: NavItem[];
};

export const NAVIGATION: NavGroup[] = [
  {
    items: [
      { href: '/' as Route, label: 'Inicio', icon: Home },
      {
        href: '/ventas' as Route,
        label: 'Ventas',
        icon: ShoppingCart,
        description: 'Registra ventas y consulta el historial por cliente, zona y forma de pago.',
        permission: 'ventas.ver',
      },
      {
        href: '/entregas' as Route,
        label: 'Entregas',
        icon: PackageCheck,
        description: 'Rutas por camioneta, mapa, avance de las entregas y cobro en ruta.',
        permission: ['entregas.ver', 'entregas.marcar', 'entregas.despachar', 'entregas.vehiculos'],
      },
      {
        href: '/cotizaciones' as Route,
        label: 'Cotizaciones',
        icon: FileText,
        description: 'Arma cotizaciones, genera el PDF, compártelas y conviértelas en venta.',
        permission: 'cotizaciones.ver',
      },
      {
        href: '/clientes' as Route,
        label: 'Clientes',
        icon: Users,
        description: 'Directorio con tipo, zona, crédito, precios especiales y adeudos.',
        permission: 'clientes.ver',
      },
      {
        href: '/inventario' as Route,
        label: 'Inventario',
        icon: Package,
        description: 'Existencias en bodega, ajustes, traslados y merma.',
        permission: 'inventario.ver',
      },
      {
        href: '/cuentas-por-cobrar' as Route,
        label: 'Cuentas por cobrar',
        icon: HandCoins,
        description: 'Ventas a crédito, días de atraso y registro de abonos.',
        permission: 'cobranza.ver',
      },
      {
        href: '/caja' as Route,
        label: 'Caja',
        icon: Wallet,
        description: 'Corte de caja del día e historial de cortes.',
        permission: 'caja.ver',
      },
    ],
  },
  {
    label: 'Más',
    icon: LayoutGrid,
    drilldown: true,
    items: [
      {
        href: '/ubicaciones' as Route,
        label: 'Ubicaciones',
        icon: MapPinned,
        description: 'Clientes con compras en el mapa, agrupados por colonia o zona.',
        permission: 'clientes.ver',
        allPermissions: ['ventas.ver'],
      },
      {
        href: '/compras' as Route,
        label: 'Compras',
        icon: ShoppingBag,
        description: 'Compras a proveedores que alimentan el inventario y el historial de precios.',
        permission: 'compras.ver',
      },
      {
        href: '/proveedores' as Route,
        label: 'Proveedores',
        icon: Truck,
        description: 'Directorio de proveedores, productos que surten y precios de compra.',
        permission: 'proveedores.ver',
      },
      {
        href: '/ingresos-egresos' as Route,
        label: 'Ingresos y egresos',
        icon: ArrowLeftRight,
        description: 'Ingresos y gastos, automáticos y manuales, por categoría.',
        permission: ['ingresos.ver', 'egresos.ver'],
      },
      {
        href: '/reportes' as Route,
        label: 'Reportes',
        icon: ChartColumn,
        description: 'Ventas, clientes, productos, zonas, cobranza y cortes por periodo.',
        permission: 'reportes.ver',
      },
      {
        href: '/configuracion' as Route,
        label: 'Configuración',
        icon: Settings,
        description: 'Usuarios, roles y permisos, catálogos y actividad del sistema.',
        permission: CONFIG_PERMISSIONS,
      },
    ],
  },
];

/** Secciones de Configuración (hub `/configuracion`, molde M10). */
export const CONFIG_SECTIONS: NavItem[] = [
  {
    href: '/configuracion/usuarios' as Route,
    label: 'Usuarios',
    icon: UserRound,
    description: 'Cuentas de acceso, rol de cada persona y su almacén por defecto.',
    permission: 'configuracion.usuarios',
  },
  {
    href: '/configuracion/roles' as Route,
    label: 'Roles y permisos',
    icon: ShieldCheck,
    description: 'Niveles jerárquicos y la matriz de permisos por módulo.',
    permission: 'configuracion.roles',
  },
  {
    href: '/configuracion/catalogos' as Route,
    label: 'Catálogos',
    icon: ListTree,
    description: 'Zonas, tipos de cliente y categorías de ingresos y egresos.',
    permission: 'configuracion.catalogos',
  },
  {
    href: '/configuracion/entregas' as Route,
    label: 'Entregas',
    icon: PackageCheck,
    description: 'Qué pide la prueba de entrega: firma de quien recibe y foto.',
    permission: 'configuracion.entregas',
  },
  {
    href: '/configuracion/actividad' as Route,
    label: 'Actividad',
    icon: Activity,
    description: 'Bitácora de lo que cada usuario ha hecho en el sistema.',
    permission: 'configuracion.actividad',
  },
];

export function canSeeNavItem(item: NavItem, permissions: ReadonlySet<string>): boolean {
  if (item.allPermissions?.some((key) => !permissions.has(key))) return false;
  if (!item.permission) return true;
  const keys = Array.isArray(item.permission)
    ? item.permission
    : [item.permission as PermissionKey];
  return keys.some((k) => permissions.has(k));
}

/** Grupos visibles para un conjunto de permisos; los grupos vacíos se omiten. */
export function filterNavigation(permissions: ReadonlySet<string>): NavGroup[] {
  return NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => canSeeNavItem(item, permissions)),
  })).filter((group) => group.items.length > 0);
}

/** Item de navegación por ruta exacta (menú principal y secciones de configuración). */
export function findNavItem(href: string): NavItem | undefined {
  for (const group of NAVIGATION) {
    const hit = group.items.find((item) => item.href === href);
    if (hit) return hit;
  }
  return CONFIG_SECTIONS.find((item) => item.href === href);
}
