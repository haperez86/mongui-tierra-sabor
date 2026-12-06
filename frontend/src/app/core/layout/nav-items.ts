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
  /** Per-role position override (default: 10 × the index in NAV_ITEMS), so one role can have its own order. */
  readonly orderByRole?: Partial<Record<Role, number>>;
  /** Shows the count of dishes ready to deliver (E6-4). */
  readonly readyBadge?: boolean;
  /** Active only on this exact URL, not on the ones nested under it (Arqueo vs Arqueo/historial). */
  readonly exact?: boolean;
}

/**
 * Navigation policy: only destinations that exist are listed. Entries for modules of later phases
 * (orders, kitchen, cash...) are NOT shown, not even disabled, so no one meets a dead link;
 * each phase adds its entries here with the roles of docs/04-flujos-roles-permisos.md.
 * The same list feeds the desktop sidebar and the mobile drawer, so no destination is lost on small screens.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: 'inicio', label: 'Inicio', icon: 'home', roles: ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'], labelByRole: { ADMIN: 'Dashboard' } },
  { path: 'menu', label: 'Menú', icon: 'carta', roles: ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'], orderByRole: { ADMIN: 45 } },
  // The administrator reaches /mesas and /cocina from the Dashboard (operational accesses), not from the menu.
  { path: 'mesas', label: 'Mesas', icon: 'mesa', roles: ['WAITER', 'CASHIER'] },
  { path: 'cuentas', label: 'Cuentas', icon: 'cuenta', roles: ['ADMIN', 'WAITER'] },
  { path: 'pedidos', label: 'Pedidos', icon: 'cuenta', roles: ['ADMIN'] },
  { path: 'listos', label: 'Listos', icon: 'bell', roles: ['WAITER'], readyBadge: true },
  { path: 'cobros', label: 'Cobros', icon: 'cuenta', roles: ['CASHIER'] },
  { path: 'caja', label: 'Caja', icon: 'inventario', roles: ['ADMIN'], orderByRole: { ADMIN: 42 } },
  { path: 'arqueo', label: 'Arqueo de caja', icon: 'cuenta', roles: ['ADMIN'], orderByRole: { ADMIN: 43 }, exact: true },
  { path: 'arqueo/historial', label: 'Historial de caja', icon: 'cuenta', roles: ['ADMIN'], orderByRole: { ADMIN: 44 } },
  { path: 'cocina', label: 'Cocina', icon: 'cuenta', roles: ['KITCHEN'] },
  { path: 'inventario', label: 'Inventario', icon: 'inventario', roles: ['ADMIN'] },
  { path: 'informes', label: 'Informes', icon: 'cuenta', roles: ['ADMIN'] },
  { path: 'usuarios', label: 'Usuarios', icon: 'users', roles: ['ADMIN'] },
];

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
