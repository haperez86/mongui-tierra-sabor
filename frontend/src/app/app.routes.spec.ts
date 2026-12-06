import { routes } from './app.routes';

describe('routes', () => {
  const shell = routes.find((r) => r.children);
  const child = (path: string) => shell?.children?.find((r) => r.path === path);

  it('every route title ends with "· Monguí"', () => {
    expect(routes.find((r) => r.path === 'login')?.title).toBe('Iniciar sesión · Monguí');
    expect(child('inicio')?.title).toBe('Inicio · Monguí');
    expect(child('menu')?.title).toBe('Menú · Monguí');
    expect(child('mesas')?.title).toBe('Mesas · Monguí');
    expect(child('inventario')?.title).toBe('Inventario · Monguí');
    expect(child('mesas/hoja-qr')?.title).toBe('Hoja de QR · Monguí');
    expect(child('usuarios')?.title).toBe('Usuarios · Monguí');
  });

  it('/usuarios is restricted to ADMIN and /inicio is open to every role', () => {
    expect(child('usuarios')?.data?.['roles']).toEqual(['ADMIN']);
    expect(child('inicio')?.data?.['roles']).toEqual(['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN']);
    expect(child('menu')?.data?.['roles']).toEqual(['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN']);
    expect(child('mesas')?.data?.['roles']).toEqual(['ADMIN', 'WAITER', 'CASHIER']);
    expect(child('inventario')?.data?.['roles']).toEqual(['ADMIN']);
    expect(child('informes')?.data?.['roles']).toEqual(['ADMIN']);
    expect(child('informes')?.title).toBe('Informes · Monguí');
    expect(child('mesas/hoja-qr')?.data?.['roles']).toEqual(['ADMIN']);
  });

  it('/cobros is for the CASHIER only (ADMIN, WAITER and KITCHEN cannot reach it) and has its title', () => {
    expect(child('cobros')?.data?.['roles']).toEqual(['CASHIER']);
    expect(child('cobros')?.title).toBe('Cobros · Monguí');
  });

  it('/caja and /arqueo are for the ADMIN only (the cashier, the waiter and the kitchen cannot reach them) and have their titles', () => {
    expect(child('caja')?.data?.['roles']).toEqual(['ADMIN']);
    expect(child('caja')?.title).toBe('Caja · Monguí');
    expect(child('arqueo')?.data?.['roles']).toEqual(['ADMIN']);
    expect(child('arqueo')?.title).toBe('Arqueo de caja · Monguí');
    expect(child('arqueo/historial')?.data?.['roles']).toEqual(['ADMIN']);
    expect(child('arqueo/historial')?.title).toBe('Historial de caja · Monguí');
  });

  it('the cash register is not under any cashier route; /cobros stays the cashier only', () => {
    for (const path of ['caja', 'arqueo', 'arqueo/historial']) {
      expect(child(path)?.data?.['roles']).not.toContain('CASHIER');
    }
    expect(child('cobros')?.data?.['roles']).toEqual(['CASHIER']);
  });
});
