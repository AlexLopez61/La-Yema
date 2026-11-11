import type { Route } from 'next';
import {
  Activity,
  ArrowLeftRight,
  ChartColumn,
  ClipboardList,
  ClipboardPen,
  FilePlus2,
  FileText,
  HandCoins,
  Home,
  LayoutGrid,
  ListTree,
  MapPinned,
  Package,
  PackageCheck,
  Plus,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  UserPlus,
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
      // Portal de vendedores (0027): su menú es Inicio · Clientes · Mis pedidos.
      {
        href: '/portal/clientes' as Route,
        label: 'Clientes',
        icon: Store,
        description: 'Todos los clientes con su saldo, sus pedidos y dónde entregarles.',
        permission: 'portal.pedidos',
      },
      {
        href: '/portal/pedidos' as Route,
        label: 'Mis pedidos',
        icon: ClipboardPen,
        description: 'Las cotizaciones y los pedidos que levantaste, y en qué van.',
        permission: 'portal.pedidos',
      },
      {
        href: '/cotizaciones' as Route,
        label: 'Cotizaciones',
        icon: FileText,
        description:
          'Arma cotizaciones, mándalas por WhatsApp y vuélvelas pedido cuando el cliente diga que sí.',
        permission: 'cotizaciones.ver',
      },
      {
        href: '/pedidos' as Route,
        label: 'Pedidos',
        icon: ClipboardList,
        description:
          'Lo que el cliente ya aprobó, de la confirmación al cobro: qué falta confirmar, entregar y cobrar.',
        permission: ['ventas.ver', 'cotizaciones.ver'],
      },
      {
        href: '/entregas' as Route,
        label: 'Entregas',
        icon: PackageCheck,
        description: 'Rutas por camioneta, mapa, avance de las entregas y cobro en ruta.',
        permission: ['entregas.ver', 'entregas.marcar', 'entregas.despachar', 'entregas.vehiculos'],
      },
      {
        href: '/clientes' as Route,
        label: 'Clientes',
        icon: Users,
        description: 'Directorio con tipo, zona, crédito, precios por cliente y adeudos.',
        permission: 'clientes.ver',
      },
      {
        href: '/inventario' as Route,
        label: 'Inventario',
        icon: Package,
        description: 'Existencias en bodega, ajustes, traslados y merma.',
        // Sin `inventario.ver` (o con el control de inventario apagado, 0039)
        // el módulo se queda con el catálogo y se llama «Productos» (`withRole`).
        permission: ['inventario.ver', 'productos.ver'],
      },
      {
        href: '/cuentas-por-cobrar' as Route,
        label: 'Cuentas por cobrar',
        icon: HandCoins,
        description: 'Ventas a crédito, días de atraso y registro de abonos.',
        permission: 'cobranza.ver',
      },
      {
        href: '/facturas' as Route,
        label: 'Facturas',
        icon: ReceiptText,
        description:
          'Los pedidos que piden factura, las facturas registradas y las que hay que corregir.',
        permission: 'facturas.ver',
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
        description: 'Tus clientes en el mapa: quién está ubicado y quién falta.',
        permission: 'clientes.ver',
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
        description: 'Ventas, clientes, productos, zonas, cobranza, compras y cortes por periodo.',
        permission: ['reportes.ver', 'reportes.ver_compras'],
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
    href: '/configuracion/inventario' as Route,
    label: 'Inventario',
    icon: Package,
    description: 'Prender o apagar el control de inventario: si las ventas descuentan la bodega.',
    permission: 'configuracion.inventario',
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

/**
 * Inventario sin existencias: quien no tiene `inventario.ver` —o nadie, con el
 * control de inventario apagado (0039, Alex 11/11/2026)— llega al mismo
 * módulo con solo el catálogo, así que se llama «Productos».
 */
function withRole(item: NavItem, permissions: ReadonlySet<string>): NavItem {
  if (item.href !== '/inventario' || permissions.has('inventario.ver')) return item;
  return {
    ...item,
    label: 'Productos',
    description: 'Catálogo de productos y sus presentaciones, precios y materiales.',
  };
}

/** Grupos visibles para un conjunto de permisos; los grupos vacíos se omiten. */
export function filterNavigation(permissions: ReadonlySet<string>): NavGroup[] {
  const groups = NAVIGATION.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => canSeeNavItem(item, permissions))
      .map((item) => withRole(item, permissions)),
  })).filter((group) => group.items.length > 0);
  return withPortalSection(groups);
}

/** Destinos del portal de vendedores (0027). */
function isPortalItem(item: NavItem): boolean {
  return item.href.startsWith('/portal/');
}

/**
 * Quien tiene el portal y además la oficina (el Vendedor admin, 0038) vería
 * dos «Clientes»: su portal pasa a una sección propia, «Mi portal», justo
 * después de Inicio. El orden plano no cambia, así su barra de celular sigue
 * siendo Inicio · Clientes · Mis pedidos. Al Vendedor, que solo tiene el
 * portal, no le cambia nada.
 */
function withPortalSection(groups: NavGroup[]): NavGroup[] {
  const index = groups.findIndex((group) => !group.label && group.items.some(isPortalItem));
  const items = groups[index]?.items;
  if (!items) return groups;
  const first = items.findIndex(isPortalItem);
  const office = items.slice(first).filter((item) => !isPortalItem(item));
  if (office.length === 0) return groups;
  return [
    ...groups.slice(0, index),
    { items: items.slice(0, first) },
    { label: 'Mi portal', icon: Store, items: items.filter(isPortalItem) },
    { items: office },
    ...groups.slice(index + 1),
  ].filter((group) => group.items.length > 0);
}

/**
 * Item de navegación por ruta exacta (menú principal y secciones de
 * configuración). Con los permisos, con el nombre que ese rol ve.
 */
export function findNavItem(href: string, permissions?: ReadonlySet<string>): NavItem | undefined {
  for (const group of NAVIGATION) {
    const hit = group.items.find((item) => item.href === href);
    if (hit) return permissions ? withRole(hit, permissions) : hit;
  }
  return CONFIG_SECTIONS.find((item) => item.href === href);
}

/**
 * Acciones de crear. En escritorio son los accesos rápidos del Inicio; en
 * celular son la hoja que abre el «+» de `MobileTabBar`, que es la única
 * primaria azul de la pantalla (docs/02-moldes.md M0).
 */
export type QuickAction = {
  href: Route;
  label: string;
  icon: LucideIcon;
  /** Basta uno. */
  permission: PermissionKey | readonly PermissionKey[];
  /** Primer segmento de la ruta del módulo dueño de la acción. */
  module: string;
  /**
   * Lo que crea. Quien tiene el portal y la oficina (el Vendedor admin) tiene
   * la misma acción dos veces: se le ofrece una (ver `quickActionsFor`).
   */
  creates?: 'pedido' | 'cotizacion' | 'cliente';
};

export const QUICK_ACTIONS: QuickAction[] = [
  {
    href: '/ventas/nueva' as Route,
    label: 'Nuevo pedido',
    icon: Plus,
    permission: 'ventas.crear',
    module: 'pedidos',
    creates: 'pedido',
  },
  {
    href: '/cotizaciones/nueva' as Route,
    label: 'Nueva cotización',
    icon: FilePlus2,
    permission: 'cotizaciones.crear',
    module: 'cotizaciones',
    creates: 'cotizacion',
  },
  {
    href: '/clientes?nuevo=1' as Route,
    label: 'Registrar cliente',
    icon: UserPlus,
    permission: 'clientes.crear',
    module: 'clientes',
    creates: 'cliente',
  },
  {
    href: '/portal/nuevo' as Route,
    label: 'Nuevo pedido',
    icon: Plus,
    permission: 'portal.pedidos',
    module: 'portal',
    creates: 'pedido',
  },
  {
    href: '/portal/nuevo?tipo=cotizacion' as Route,
    label: 'Nueva cotización',
    icon: FilePlus2,
    permission: 'portal.pedidos',
    module: 'portal',
    creates: 'cotizacion',
  },
  {
    href: '/portal/clientes?nuevo=1' as Route,
    label: 'Cliente nuevo',
    icon: UserPlus,
    permission: 'portal.clientes',
    module: 'portal',
    creates: 'cliente',
  },
  {
    href: '/cuentas-por-cobrar' as Route,
    label: 'Registrar pago',
    icon: HandCoins,
    permission: 'cobranza.registrar_abono',
    module: 'cuentas-por-cobrar',
  },
  {
    href: '/compras/nueva' as Route,
    label: 'Registrar compra',
    icon: ShoppingBag,
    permission: 'compras.registrar',
    module: 'compras',
  },
  {
    href: '/caja' as Route,
    label: 'Corte de caja',
    icon: Wallet,
    permission: 'caja.corte',
    module: 'caja',
  },
];

/**
 * Acciones de crear que este rol puede usar. La del módulo en pantalla va
 * primera: en celular encabeza la hoja del «+» y hace de primaria de la vista.
 *
 * Quien tiene el portal y la oficina (el Vendedor admin) recibe una sola de
 * cada tipo (`creates`), y siempre la de la oficina, también en el Inicio y en
 * el portal (Alex 11/11/2026: desde el Inicio caía en la captura del portal,
 * que no deja cambiar precios). El portal queda para el Vendedor, que solo
 * tiene el portal; a los demás roles no les cambia nada.
 */
export function quickActionsFor(
  permissions: ReadonlySet<string>,
  pathname?: string,
): QuickAction[] {
  const allowed = QUICK_ACTIONS.filter((action) => {
    const keys = Array.isArray(action.permission)
      ? action.permission
      : [action.permission as PermissionKey];
    return keys.some((key) => permissions.has(key));
  });
  const office = new Set(allowed.filter((a) => a.module !== 'portal').map((a) => a.creates));
  const unique = allowed.filter(
    (a) => !(a.module === 'portal' && a.creates && office.has(a.creates)),
  );
  const current = pathname?.split('/').filter(Boolean)[0];
  const own = current ? unique.filter((a) => a.module === current) : [];
  return own.length ? [...own, ...unique.filter((a) => a.module !== current)] : unique;
}

/**
 * La captura que le toca a este rol (Alex 11/11/2026). Quien también es la
 * oficina —el Vendedor admin— crea y edita en el formulario de la oficina
 * (precio a mano, descuentos, entrega y cobro); el portal (`/portal/nuevo`,
 * sin precio a mano y «por confirmar») queda para el Vendedor. Un pedido pide
 * `ventas.crear`; una cotización, `cotizaciones.crear`; editar,
 * `cotizaciones.editar`. Sin el permiso de la oficina, null: va al portal.
 *
 * `desde` es el id de la cotización a repetir: el formulario de la oficina
 * duplica cotizaciones, no ventas.
 */
export function officeOrderFormHref(
  permissions: { has: (key: string) => boolean },
  target:
    | { kind: 'pedido' | 'cotizacion'; cliente?: string | null; desde?: string | null }
    | { kind: 'editar'; quoteId: string },
): Route | null {
  if (target.kind === 'editar') {
    return permissions.has('cotizaciones.editar')
      ? (`/cotizaciones/${target.quoteId}/editar` as Route)
      : null;
  }
  const path =
    target.kind === 'pedido'
      ? permissions.has('ventas.crear')
        ? '/ventas/nueva'
        : null
      : permissions.has('cotizaciones.crear')
        ? '/cotizaciones/nueva'
        : null;
  if (!path) return null;
  const query = new URLSearchParams();
  if (target.desde) query.set('desde', target.desde);
  else if (target.cliente) query.set('cliente', target.cliente);
  const qs = query.toString();
  return `${path}${qs ? `?${qs}` : ''}` as Route;
}

/** Items visibles en orden plano: los primeros son los destinos de la barra de celular. */
export function flatNavItems(permissions: ReadonlySet<string>): NavItem[] {
  return filterNavigation(permissions).flatMap((group) => group.items);
}
