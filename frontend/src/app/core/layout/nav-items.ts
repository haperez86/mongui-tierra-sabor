import { Role } from '../auth/role';
import { IconName } from '../../shared/icons/icon';

export type NavSectionId = 'operacion' | 'caja' | 'menu' | 'inventario' | 'administracion';

export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
  /** Roles that see the entry. */
  readonly roles: readonly Role[];
  /** Section of the drawer and the sidebar the entry belongs to. */
  readonly section: NavSectionId;
  /** Per-role section override (the cashier's tables sit with its cash work, the waiter's accounts with its service). */
  readonly sectionByRole?: Partial<Record<Role, NavSectionId>>;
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
 * (grouped by section: Operación, Caja, Menú, Inventario, Administración). The same list feeds the desktop sidebar, the user drawer and the phone bar, so no
 * destination is lost on small screens: what does not fit in the bar goes to "Más".
 */
export const NAV_ITEMS: readonly NavItem[] = [
  // Only the administrator has a dashboard; every other role starts on its own module (see HOME_PATHS).
  { path: 'dashboard', label: 'Dashboard', icon: 'dashboard', roles: ['ADMIN'], section: 'operacion', primaryFor: ['ADMIN'] },
  { path: 'pedidos', label: 'Pedidos', icon: 'pedidos', roles: ['ADMIN'], section: 'operacion', primaryFor: ['ADMIN'] },
  // The kitchen only works on its board: no dashboard and no menu.
  { path: 'cocina', label: 'Cocina', icon: 'cocina', roles: ['ADMIN', 'KITCHEN'], section: 'operacion' },
  {
    path: 'mesas',
    label: 'Mesas',
    icon: 'mesa',
    roles: ['ADMIN', 'WAITER', 'CASHIER'],
    section: 'operacion',
    sectionByRole: { CASHIER: 'caja' },
    orderByRole: { WAITER: 5, CASHIER: 65 },
  },
  { path: 'cuentas', label: 'Cuentas', icon: 'cuenta', roles: ['ADMIN', 'WAITER'], section: 'caja', sectionByRole: { WAITER: 'operacion' }, primaryFor: ['ADMIN'] },
  { path: 'listos', label: 'Listos', icon: 'bell', roles: ['WAITER'], section: 'operacion', readyBadge: true },
  { path: 'cobros', label: 'Cobros', icon: 'cobros', roles: ['CASHIER'], section: 'caja' },
  { path: 'caja', label: 'Caja', icon: 'caja', roles: ['ADMIN'], section: 'caja', primaryFor: ['ADMIN'] },
  { path: 'arqueo', label: 'Arqueo de caja', icon: 'arqueo', roles: ['ADMIN'], section: 'caja', exact: true },
  { path: 'arqueo/historial', label: 'Historial de caja', icon: 'historial', roles: ['ADMIN'], section: 'caja' },
  { path: 'menu', label: 'Menú', icon: 'carta', roles: ['ADMIN'], section: 'menu' },
  { path: 'opciones', label: 'Opciones', icon: 'opciones', roles: ['ADMIN'], section: 'menu' },
  { path: 'inventario', label: 'Inventario', icon: 'inventario', roles: ['ADMIN'], section: 'inventario' },
  { path: 'compras', label: 'Compras', icon: 'cart', roles: ['ADMIN'], section: 'inventario' },
  { path: 'proveedores', label: 'Proveedores', icon: 'truck', roles: ['ADMIN'], section: 'inventario' },
  { path: 'costos', label: 'Costos', icon: 'costos', roles: ['ADMIN'], section: 'inventario' },
  { path: 'informes', label: 'Informes', icon: 'informes', roles: ['ADMIN'], section: 'administracion' },
  { path: 'usuarios', label: 'Usuarios', icon: 'users', roles: ['ADMIN'], section: 'administracion' },
  { path: 'configuracion', label: 'Configuración', icon: 'settings', roles: ['ADMIN'], section: 'administracion' },
  { path: 'correcciones', label: 'Correcciones', icon: 'undo', roles: ['ADMIN'], section: 'administracion' },
];

/** Drawer and sidebar sections, in display order. A section without entries for the role is not shown. */
export const NAV_SECTIONS: readonly { readonly id: NavSectionId; readonly label: string }[] = [
  { id: 'operacion', label: 'Operación' },
  { id: 'caja', label: 'Caja' },
  { id: 'menu', label: 'Menú' },
  { id: 'inventario', label: 'Inventario' },
  { id: 'administracion', label: 'Administración' },
];

export interface NavGroup<T extends NavItem = NavItem> {
  readonly id: NavSectionId;
  readonly label: string;
  readonly items: readonly T[];
}

/** Splits the (already role-ordered) entries into sections; keeps the order inside each one and drops empty sections. */
export function groupNavItems<T extends NavItem>(items: readonly T[], role: Role | null): NavGroup<T>[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: items.filter((i) => ((role && i.sectionByRole?.[role]) || i.section) === section.id),
  })).filter((group) => group.items.length > 0);
}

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
