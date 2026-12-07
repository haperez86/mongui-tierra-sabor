import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Role } from '../../core/auth/role';
import { storeTestSession } from '../../core/auth/testing';
import { HomePage } from './home-page';

describe('HomePage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).match(() => true);
    localStorage.clear();
  });

  const labelsIn = (el: HTMLElement, sel: string) =>
    Array.from(el.querySelectorAll(sel)).map((n) => n.textContent?.trim());

  function render(role: Role): HTMLElement {
    storeTestSession(role);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it.each<[Role, string]>([
    ['ADMIN', 'Dashboard'],
    ['CASHIER', 'Cobros'],
    ['WAITER', 'Mesas y pedidos'],
    ['KITCHEN', 'Cocina'],
  ])('%s sees the title "%s"', (role, title) => {
    expect(render(role).querySelector('h1')?.textContent?.trim()).toBe(title);
  });

  it('the administrator gets the live dashboard, without the "Disponible ahora" and "Próximamente" blocks', () => {
    const admin = render('ADMIN');
    expect(admin.querySelector('[data-testid="admin-dashboard"]')).not.toBeNull();
    expect(admin.querySelector('[data-testid="home-available"]')).toBeNull();
    expect(admin.querySelector('[data-testid="home-soon"]')).toBeNull();
    expect(admin.textContent).not.toContain('Próximamente');
  });

  it('the administrator gets shortcuts to Mesas, Cocina, Pedidos, Inventario, Informes and Usuarios', () => {
    const admin = render('ADMIN');
    const links = Array.from(admin.querySelectorAll('[data-testid="home-operations"] a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/mesas', '/cocina', '/pedidos', '/inventario', '/informes', '/usuarios']);
  });

  it('every other role keeps its own static home and never sees the dashboard', () => {
    const upcoming = {
      CASHIER: 'Registro de pagos',
      WAITER: 'Pedidos por mesa',
      KITCHEN: 'Comandas pendientes',
    } as const;
    for (const role of Object.keys(upcoming) as (keyof typeof upcoming)[]) {
      const el = render(role);
      expect(el.querySelector('[data-testid="admin-dashboard"]')).toBeNull();
      expect(labelsIn(el, '[data-testid="home-soon"] li')).toContain(upcoming[role]);
      expect(el.querySelectorAll('[data-testid="home-available"] a').length).toBe(0);
      expect(el.querySelector('[data-testid="home-available"]')?.textContent).toContain('se habilitarán en las próximas etapas');
      expect(el.querySelector('[data-testid="home-operations"]')).toBeNull();
    }
  });

  it('only the administrator makes the six dashboard requests', () => {
    const urls = ['/reports/sales', '/cash-sessions/current', '/accounts', '/tables', '/kitchen/board', '/inventory/alerts'];
    for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
      render(role);
      expect(TestBed.inject(HttpTestingController).match(() => true).map((r) => r.request.url)).toEqual([]);
    }
    render('ADMIN');
    const sent = TestBed.inject(HttpTestingController).match(() => true).map((r) => r.request.url);
    expect(sent).toHaveLength(6);
    for (const url of urls) {
      expect(sent.some((s) => s.includes(url)), url).toBe(true);
    }
  });
});
