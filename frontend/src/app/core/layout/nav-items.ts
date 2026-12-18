import { Role } from '../auth/role';
import { IconName } from '../../shared/icons/icon';

export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
  /** Roles that see the entry. */
  readonly roles: readonly Role[];
  /** Per-role label override. */
  readonly labelByRole?: Partial<Record<Role, string>>;
  /** Per-role position override (default: 10 × the index in NAV_ITEMS), so one role can start with its own module. */
  readonly orderByRole?: Partial<Record<Role, number>>;
  /** Roles for which the entry stays in the bottom bar of a phone when the role has more entries than fit. */
  readonly primaryFor?: readonly Role[];
  /** Shows the count of dishes ready to deliver (E6-4). */
  readonly readyBadge?: boolean;
  /** Active only on this exact URL, not on the ones nested under it (Arqueo vs Arqueo/historial). */
  readonly exact?: boolean;
}

/**
 * Navigation policy: only destinations that exist are listed. The order of this array is the order of every role's menu
 * (the administrator's matches docs/04: Dashboard, Cuentas, Pedidos, Caja, Arqueo, Historial, Menú, Opciones, Mesas, Cocina,
 * Inventario, Informes, Usuarios). The same list feeds the desktop sidebar, the user drawer and the phone bar, so no
 * destination is lost on small screens: what does not fit in the bar goes to "Más".
 */
export const NAV_ITEMS: readonly NavItem[] = [
  // Only the administrator has a dashboard; every other role starts on its own module (see HOME_PATHS).
  { path: 'dashboard', label: 'Dashboard', icon: 'dashboard', roles: ['ADMIN'], primaryFor: ['ADMIN'] },
  { path: 'cuentas', label: 'Cuentas', icon: 'cuenta', roles: ['ADMIN', 'WAITER'], primaryFor: ['ADMIN'] },
  { path: 'pedidos', label: 'Pedidos', icon: 'pedidos', roles: ['ADMIN'], primaryFor: ['ADMIN'] },
  { path: 'listos', label: 'Listos', icon: 'bell', roles: ['WAITER'], readyBadge: true },
  { path: 'cobros', label: 'Cobros', icon: 'cobros', roles: ['CASHIER'] },
  { path: 'caja', label: 'Caja', icon: 'caja', roles: ['ADMIN'], primaryFor: ['ADMIN'] },
  { path: 'arqueo', label: 'Arqueo de caja', icon: 'arqueo', roles: ['ADMIN'], exact: true },
  { path: 'arqueo/historial', label: 'Historial de caja', icon: 'historial', roles: ['ADMIN'] },
  { path: 'menu', label: 'Menú', icon: 'carta', roles: ['ADMIN'] },
  { path: 'opciones', label: 'Opciones', icon: 'opciones', roles: ['ADMIN'] },
  { path: 'mesas', label: 'Mesas', icon: 'mesa', roles: ['ADMIN', 'WAITER', 'CASHIER'], orderByRole: { WAITER: 5, CASHIER: 45 } },
  // The kitchen only works on its board: no dashboard and no menu.
  { path: 'cocina', label: 'Cocina', icon: 'cocina', roles: ['ADMIN', 'KITCHEN'] },
  { path: 'inventario', label: 'Inventario', icon: 'inventario', roles: ['ADMIN'] },
  { path: 'compras', label: 'Compras', icon: 'cart', roles: ['ADMIN'] },
  { path: 'proveedores', label: 'Proveedores', icon: 'truck', roles: ['ADMIN'] },
  { path: 'costos', label: 'Costos', icon: 'costos', roles: ['ADMIN'] },
  { path: 'informes', label: 'Informes', icon: 'informes', roles: ['ADMIN'] },
  { path: 'usuarios', label: 'Usuarios', icon: 'users', roles: ['ADMIN'] },
  { path: 'configuracion', label: 'Configuración', icon: 'settings', roles: ['ADMIN'] },
];

/** Entries a phone bar shows (the role's primary ones plus "Más") before the rest move into the "Más" panel. */
export const BOTTOM_BAR_SLOTS = 5;

export function navItemsFor(role: Role | null): readonly NavItem[] {
  if (!role) {
    return [];
  }
  const position = (item: NavItem) => item.orderByRole?.[role] ?? NAV_ITEMS.indexOf(item) * 10;
  return NAV_ITEMS.filter((i) => i.roles.includes(role)).sort((a, b) => position(a) - position(b));
}

export function navLabel(item: NavItem, role: Role | null): string {
  return (role && item.labelByRole?.[role]) || item.label;
}

/** Whether `url` is on the destination of `item` (exact for Arqueo, prefix for the rest). */
export function isNavActive(item: Pick<NavItem, 'path' | 'exact'>, url: string): boolean {
  const path = '/' + url.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  const target = '/' + item.path;
  return item.exact ? path === target : path === target || path.startsWith(target + '/');
}

/**
 * Phone bar of a role: every entry when they fit, otherwise the role's primary entries and the rest for "Más".
 * Nothing is dropped: `bar` plus `more` is always the whole menu of the role.
 */
export function bottomBarFor<T extends NavItem>(items: readonly T[], role: Role | null): { bar: readonly T[]; more: readonly T[] } {
  if (items.length <= BOTTOM_BAR_SLOTS) {
    return { bar: items, more: [] };
  }
  const bar = items.filter((i) => role && i.primaryFor?.includes(role)).slice(0, BOTTOM_BAR_SLOTS - 1);
  return { bar, more: items.filter((i) => !bar.includes(i)) };
}
