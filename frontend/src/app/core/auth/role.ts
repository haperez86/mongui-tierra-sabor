export type Role = 'ADMIN' | 'CASHIER' | 'WAITER' | 'KITCHEN';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  CASHIER: 'Cajero',
  WAITER: 'Mesero',
  KITCHEN: 'Cocina',
};

/** Landing screen of every role. Phase 1 has one placeholder home; later phases may point roles elsewhere. */
export const HOME_PATHS: Record<Role, string> = {
  ADMIN: '/inicio',
  CASHIER: '/inicio',
  WAITER: '/inicio',
  KITCHEN: '/inicio',
};

export function homePathFor(role: Role | null): string {
  return role ? HOME_PATHS[role] : '/login';
}
