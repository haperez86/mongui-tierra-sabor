import { Role, homePathFor } from '../auth/role';
import { ICON_PATHS } from '../../shared/icons/icon';
import { BOTTOM_BAR_SLOTS, NAV_ITEMS, bottomBarFor, groupNavItems, isNavActive, navItemsFor, navLabel } from './nav-items';

describe('navigation items', () => {
  it.each<[Role, string[]]>([
    ['ADMIN', ['dashboard', 'pedidos', 'cocina', 'mesas', 'cuentas', 'caja', 'arqueo', 'arqueo/historial', 'menu', 'opciones', 'inventario', 'compras', 'proveedores', 'costos', 'informes', 'usuarios', 'configuracion', 'correcciones']],
    ['CASHIER', ['cobros', 'mesas']],
    ['WAITER', ['mesas', 'cuentas', 'listos']],
    ['KITCHEN', ['cocina']],
  ])('%s sees %j', (role, paths) => {
    expect(navItemsFor(role).map((i) => i.path)).toEqual(paths);
  });

  it('shows nothing without a role', () => {
    expect(navItemsFor(null)).toEqual([]);
  });

  it('lists only destinations that exist (no entries for later phases)', () => {
    expect(NAV_ITEMS.map((i) => i.path)).toEqual(['dashboard', 'pedidos', 'cocina', 'mesas', 'cuentas', 'listos', 'cobros', 'caja', 'arqueo', 'arqueo/historial', 'menu', 'opciones', 'inventario', 'compras', 'proveedores', 'costos', 'informes', 'usuarios', 'configuracion', 'correcciones']);
  });

  it('the administrator keeps Mesas and Cocina in the menu; the kitchen only has its board (no Menú, no Dashboard)', () => {
    expect(navItemsFor('ADMIN').map((i) => i.path)).toEqual(expect.arrayContaining(['mesas', 'cocina']));
    expect(navItemsFor('KITCHEN').map((i) => i.path)).toEqual(['cocina']);
    expect(navItemsFor('CASHIER').map((i) => i.path)).toContain('mesas');
    expect(navItemsFor('WAITER').map((i) => i.path)).toContain('mesas');
  });

  it('every module of a role has its own icon (no repeated icon among different modules)', () => {
    for (const role of ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'] as const) {
      const icons = navItemsFor(role).map((i) => i.icon);
      expect(new Set(icons).size, role).toBe(icons.length);
    }
    expect(NAV_ITEMS.filter((i) => i.roles.includes('ADMIN')).map((i) => i.icon)).toHaveLength(18);
  });

  it('every icon used by the menu has drawn paths', () => {
    for (const item of NAV_ITEMS) {
      expect(ICON_PATHS[item.icon].length, item.icon).toBeGreaterThan(0);
    }
  });

  it('a phone bar holds at most five slots and nothing is lost: bar + "Más" is the whole menu of the role', () => {
    for (const role of ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'] as const) {
      const items = navItemsFor(role);
      const { bar, more } = bottomBarFor(items, role);
      expect(bar.length + (more.length ? 1 : 0), role).toBeLessThanOrEqual(BOTTOM_BAR_SLOTS);
      expect([...bar, ...more].map((i) => i.path).sort(), role).toEqual(items.map((i) => i.path).sort());
    }
    const admin = bottomBarFor(navItemsFor('ADMIN'), 'ADMIN');
    expect(admin.bar.map((i) => i.path)).toEqual(['dashboard', 'pedidos', 'cuentas', 'caja']);
    expect(admin.more.map((i) => i.path)).toEqual(['cocina', 'mesas', 'arqueo', 'arqueo/historial', 'menu', 'opciones', 'inventario', 'compras', 'proveedores', 'costos', 'informes', 'usuarios', 'configuracion', 'correcciones']);
    expect(bottomBarFor(navItemsFor('WAITER'), 'WAITER').more).toEqual([]);
  });

  it('isNavActive: prefix for sections, exact for Arqueo so Historial does not light it', () => {
    const arqueo = { path: 'arqueo', exact: true };
    expect(isNavActive(arqueo, '/arqueo')).toBe(true);
    expect(isNavActive(arqueo, '/arqueo/historial')).toBe(false);
    expect(isNavActive({ path: 'cuentas' }, '/cuentas/12?x=1')).toBe(true);
    expect(isNavActive({ path: 'cuentas' }, '/cuentas-viejas')).toBe(false);
  });

  it('only the administrator has a Dashboard entry; no role has a generic "Inicio"', () => {
    expect(navItemsFor('ADMIN')[0].path).toBe('dashboard');
    for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
      expect(navItemsFor(role).map((i) => i.path)).not.toContain('dashboard');
    }
    expect(NAV_ITEMS.map((i) => i.label)).not.toContain('Inicio');
  });

  it('each role starts on its own first module: the first menu entry is its landing page', () => {
    for (const role of ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'] as const) {
      expect('/' + navItemsFor(role)[0].path, role).toBe(homePathFor(role));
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
    expect(navLabel(item, 'ADMIN')).toBe('Dashboard');
    expect(navLabel(item, null)).toBe('Dashboard');
  });

  it('groups the entries by section in the agreed order and drops the sections a role has no entry in', () => {
    const grouped = (role: 'ADMIN' | 'CASHIER' | 'WAITER' | 'KITCHEN') =>
      groupNavItems(navItemsFor(role), role).map((g) => [g.label, g.items.map((i) => i.label)]);
    expect(grouped('ADMIN')).toEqual([
      ['Operación', ['Dashboard', 'Pedidos', 'Cocina', 'Mesas']],
      ['Caja', ['Cuentas', 'Caja', 'Arqueo de caja', 'Historial de caja']],
      ['Menú', ['Menú', 'Opciones']],
      ['Inventario', ['Inventario', 'Compras', 'Proveedores', 'Costos']],
      ['Administración', ['Informes', 'Usuarios', 'Configuración', 'Correcciones']],
    ]);
    expect(grouped('CASHIER')).toEqual([['Caja', ['Cobros', 'Mesas']]]);
    expect(grouped('WAITER')).toEqual([['Operación', ['Mesas', 'Cuentas', 'Listos']]]);
    expect(grouped('KITCHEN')).toEqual([['Operación', ['Cocina']]]);
    expect(groupNavItems(navItemsFor(null), null)).toEqual([]);
  });

  it('Configuración has its own gear and Opciones keeps its icon', () => {
    const icon = (path: string) => NAV_ITEMS.find((i) => i.path === path)?.icon;
    expect(icon('configuracion')).toBe('settings');
    expect(icon('opciones')).toBe('opciones');
    expect(ICON_PATHS['settings']).not.toEqual(ICON_PATHS['opciones']);
  });
});
