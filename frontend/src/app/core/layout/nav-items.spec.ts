import { Role } from '../auth/role';
import { NAV_ITEMS, navItemsFor, navLabel } from './nav-items';

describe('navigation items', () => {
  it.each<[Role, string[]]>([
    ['ADMIN', ['inicio', 'cuentas', 'pedidos', 'caja', 'arqueo', 'arqueo/historial', 'menu', 'inventario', 'informes', 'usuarios']],
    ['CASHIER', ['inicio', 'menu', 'mesas', 'cobros']],
    ['WAITER', ['inicio', 'menu', 'mesas', 'cuentas', 'listos']],
    ['KITCHEN', ['inicio', 'menu', 'cocina']],
  ])('%s sees %j', (role, paths) => {
    expect(navItemsFor(role).map((i) => i.path)).toEqual(paths);
  });

  it('shows nothing without a role', () => {
    expect(navItemsFor(null)).toEqual([]);
  });

  it('lists only destinations that exist (no entries for later phases)', () => {
    expect(NAV_ITEMS.map((i) => i.path)).toEqual(['inicio', 'menu', 'mesas', 'cuentas', 'pedidos', 'listos', 'cobros', 'caja', 'arqueo', 'arqueo/historial', 'cocina', 'inventario', 'informes', 'usuarios']);
  });

  it('the administrator has no Mesas or Cocina in the menu (they are Dashboard accesses), and the others keep them', () => {
    expect(navItemsFor('ADMIN').map((i) => i.path)).not.toContain('mesas');
    expect(navItemsFor('ADMIN').map((i) => i.path)).not.toContain('cocina');
    expect(navItemsFor('CASHIER').map((i) => i.path)).toContain('mesas');
    expect(navItemsFor('WAITER').map((i) => i.path)).toContain('mesas');
    expect(navItemsFor('KITCHEN').map((i) => i.path)).toContain('cocina');
  });

  it('the first entry reads "Dashboard" for the administrator only', () => {
    const home = NAV_ITEMS[0];
    expect(navLabel(home, 'ADMIN')).toBe('Dashboard');
    for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
      expect(navLabel(home, role)).toBe('Inicio');
    }
  });

  it('the cash register belongs to the administrator only: the cashier has neither Caja nor Arqueo', () => {
    for (const path of ['caja', 'arqueo', 'arqueo/historial']) {
      expect(navItemsFor('ADMIN').map((i) => i.path)).toContain(path);
      for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
        expect(navItemsFor(role).map((i) => i.path)).not.toContain(path);
      }
    }
  });

  it('uses the per-role label when there is one, the default otherwise', () => {
    const item = { ...NAV_ITEMS[0], labelByRole: { WAITER: 'Mis mesas' } } as const;
    expect(navLabel(item, 'WAITER')).toBe('Mis mesas');
    expect(navLabel(item, 'ADMIN')).toBe('Inicio');
    expect(navLabel(item, null)).toBe('Inicio');
  });
});
