import { Role } from '../auth/role';
import { NAV_ITEMS, navItemsFor, navLabel } from './nav-items';

describe('navigation items', () => {
  it.each<[Role, string[]]>([
    ['ADMIN', ['inicio', 'menu', 'mesas', 'cocina', 'inventario', 'informes', 'usuarios']],
    ['CASHIER', ['inicio', 'menu', 'mesas', 'cobros', 'caja']],
    ['WAITER', ['inicio', 'menu', 'mesas', 'cuentas', 'listos']],
    ['KITCHEN', ['inicio', 'menu', 'cocina']],
  ])('%s sees %j', (role, paths) => {
    expect(navItemsFor(role).map((i) => i.path)).toEqual(paths);
  });

  it('shows nothing without a role', () => {
    expect(navItemsFor(null)).toEqual([]);
  });

  it('lists only destinations that exist (no entries for later phases)', () => {
    expect(NAV_ITEMS.map((i) => i.path)).toEqual(['inicio', 'menu', 'mesas', 'cuentas', 'listos', 'cobros', 'caja', 'cocina', 'inventario', 'informes', 'usuarios']);
  });

  it('uses the per-role label when there is one, the default otherwise', () => {
    const item = { ...NAV_ITEMS[0], labelByRole: { WAITER: 'Mis mesas' } } as const;
    expect(navLabel(item, 'WAITER')).toBe('Mis mesas');
    expect(navLabel(item, 'ADMIN')).toBe('Inicio');
    expect(navLabel(item, null)).toBe('Inicio');
  });
});
