export type Role = 'ADMIN' | 'CASHIER' | 'WAITER' | 'KITCHEN';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  CASHIER: 'Cajero',
  WAITER: 'Mesero',
  KITCHEN: 'Cocina',
};

/** Landing screen of every role: only the administrator has a dashboard; the others land on their operational module. */
export const HOME_PATHS: Record<Role, string> = {
  ADMIN: '/dashboard',
  CASHIER: '/cobros',
  WAITER: '/mesas',
  KITCHEN: '/cocina',
};

export function homePathFor(role: Role | null): string {
  return role ? HOME_PATHS[role] : '/login';
}
