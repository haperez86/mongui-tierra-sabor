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
  /** Shows the count of dishes ready to deliver (E6-4). */
  readonly readyBadge?: boolean;
}

/**
 * Navigation policy: only destinations that exist are listed. Entries for modules of later phases
 * (orders, kitchen, cash...) are NOT shown, not even disabled, so no one meets a dead link;
 * each phase adds its entries here with the roles of docs/04-flujos-roles-permisos.md.
 * The same list feeds the desktop sidebar and the mobile drawer, so no destination is lost on small screens.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: 'inicio', label: 'Inicio', icon: 'home', roles: ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'] },
  { path: 'menu', label: 'Menú', icon: 'carta', roles: ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'] },
  { path: 'mesas', label: 'Mesas', icon: 'mesa', roles: ['ADMIN', 'WAITER', 'CASHIER'] },
  { path: 'cuentas', label: 'Cuentas', icon: 'cuenta', roles: ['WAITER'] },
  { path: 'listos', label: 'Listos', icon: 'bell', roles: ['WAITER'], readyBadge: true },
  { path: 'cobros', label: 'Cobros', icon: 'cuenta', roles: ['CASHIER'] },
  { path: 'caja', label: 'Caja', icon: 'inventario', roles: ['CASHIER'] },
  { path: 'cocina', label: 'Cocina', icon: 'cuenta', roles: ['ADMIN', 'KITCHEN'] },
  { path: 'inventario', label: 'Inventario', icon: 'inventario', roles: ['ADMIN'] },
  { path: 'informes', label: 'Informes', icon: 'cuenta', roles: ['ADMIN'] },
  { path: 'usuarios', label: 'Usuarios', icon: 'users', roles: ['ADMIN'] },
];

export function navItemsFor(role: Role | null): readonly NavItem[] {
  return role ? NAV_ITEMS.filter((i) => i.roles.includes(role)) : [];
}

export function navLabel(item: NavItem, role: Role | null): string {
  return (role && item.labelByRole?.[role]) || item.label;
}
