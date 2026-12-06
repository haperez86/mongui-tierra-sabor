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
            { path: 'inicio', component: Blank, data: { roles: ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'] } },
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
    expect(await go('/inicio')).toBe('/login');
    expect(await go('/usuarios')).toBe('/login');
    expect(await go('/')).toBe('/login');
  });

  it.each<Role>(['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN'])(
    '%s: "/", unknown routes and /login lead to /inicio',
    async (role) => {
      storeTestSession(role);
      setup();
      expect(await go('/')).toBe('/inicio');
      expect(await go('/no-existe')).toBe('/inicio');
      expect(await go('/login')).toBe('/inicio');
    },
  );

  it.each<Role>(['CASHIER', 'WAITER', 'KITCHEN'])('%s opening /usuarios is redirected to /inicio', async (role) => {
    storeTestSession(role);
    setup();
    expect(await go('/usuarios')).toBe('/inicio');
  });

  it('lets the admin open /usuarios', async () => {
    storeTestSession('ADMIN');
    setup();
    expect(await go('/usuarios')).toBe('/usuarios');
  });

  it('returns to the login with a notice when the session expired', async () => {
    storeTestSession('ADMIN', new Date(Date.now() - 1000).toISOString());
    setup();
    expect(await go('/inicio')).toBe('/login');
    expect(TestBed.inject(ToastService).toasts()[0]).toMatchObject({
      kind: 'error',
      message: 'Tu sesión expiró. Inicia sesión de nuevo.',
    });
  });
});
