import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ToastService } from '../notifications/toast.service';
import { authGuard, guestGuard, homeRedirect, roleGuard } from './auth.guards';
import { Role } from './role';
import { storeTestSession } from './testing';

@Component({ template: '' })
class Blank {}

function setup(): void {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'login', component: Blank, canActivate: [guestGuard] },
        {
          path: '',
          canActivate: [authGuard],
          canActivateChild: [roleGuard],
          children: [
            { path: '', pathMatch: 'full', redirectTo: homeRedirect },
            { path: 'inicio', pathMatch: 'full', redirectTo: homeRedirect },
            { path: 'dashboard', component: Blank, data: { roles: ['ADMIN'] } },
            { path: 'mesas', component: Blank, data: { roles: ['ADMIN', 'WAITER', 'CASHIER'] } },
            { path: 'cobros', component: Blank, data: { roles: ['CASHIER'] } },
            { path: 'cocina', component: Blank, data: { roles: ['KITCHEN', 'ADMIN'] } },
            { path: 'usuarios', component: Blank, data: { roles: ['ADMIN'] } },
          ],
        },
        { path: '**', redirectTo: homeRedirect },
      ]),
    ],
  });
}

let harness: RouterTestingHarness;

async function go(url: string): Promise<string> {
  harness ??= await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  return TestBed.inject(Router).url;
}

describe('auth guards', () => {
  beforeEach(() => {
    localStorage.clear();
    harness = undefined as unknown as RouterTestingHarness;
  });
  afterEach(() => localStorage.clear());

  it('sends anonymous users to the login', async () => {
    setup();
    expect(await go('/dashboard')).toBe('/login');
    expect(await go('/usuarios')).toBe('/login');
    expect(await go('/')).toBe('/login');
  });

  it.each<[Role, string]>([['ADMIN', '/dashboard'], ['CASHIER', '/cobros'], ['WAITER', '/mesas'], ['KITCHEN', '/cocina']])(
    '%s: "/", unknown routes and /login lead to its home %s',
    async (role, home) => {
      storeTestSession(role);
      setup();
      expect(await go('/')).toBe(home);
      expect(await go('/no-existe')).toBe(home);
      expect(await go('/login')).toBe(home);
    },
  );

  it.each<[Role, string]>([['CASHIER', '/cobros'], ['WAITER', '/mesas'], ['KITCHEN', '/cocina']])('%s opening /usuarios is redirected to %s', async (role, home) => {
    storeTestSession(role);
    setup();
    expect(await go('/usuarios')).toBe(home);
  });

  it.each<[Role, string]>([['ADMIN', '/dashboard'], ['CASHIER', '/cobros'], ['WAITER', '/mesas'], ['KITCHEN', '/cocina']])(
    '%s: the old /inicio bookmark lands on its own start %s',
    async (role, home) => {
      storeTestSession(role);
      setup();
      expect(await go('/inicio')).toBe(home);
    },
  );

  it.each<[Role, string]>([['CASHIER', '/dashboard'], ['WAITER', '/dashboard'], ['KITCHEN', '/dashboard']])(
    '%s cannot open %s (administrator only): it is sent back to its own start',
    async (role, url) => {
      storeTestSession(role);
      setup();
      const home = { CASHIER: '/cobros', WAITER: '/mesas', KITCHEN: '/cocina' }[role as 'CASHIER' | 'WAITER' | 'KITCHEN'];
      expect(await go(url)).toBe(home);
    },
  );

  it('lets the admin open /usuarios', async () => {
    storeTestSession('ADMIN');
    setup();
    expect(await go('/usuarios')).toBe('/usuarios');
  });

  it('returns to the login with a notice when the session expired', async () => {
    storeTestSession('ADMIN', new Date(Date.now() - 1000).toISOString());
    setup();
    expect(await go('/dashboard')).toBe('/login');
    expect(TestBed.inject(ToastService).toasts()[0]).toMatchObject({
      kind: 'error',
      message: 'Tu sesión expiró. Inicia sesión de nuevo.',
    });
  });
});
