import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Role } from '../../core/auth/role';
import { storeTestSession } from '../../core/auth/testing';
import { HomePage } from './home-page';

describe('HomePage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => localStorage.clear());

  it.each<[Role, string]>([
    ['ADMIN', 'Panel de administración'],
    ['CASHIER', 'Caja y cobros'],
    ['WAITER', 'Mesas y pedidos'],
    ['KITCHEN', 'Cocina'],
  ])('%s sees the title "%s"', (role, title) => {
    storeTestSession(role);
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe(title);
  });

  it('only the administrator gets the link to Usuarios', () => {
    storeTestSession('ADMIN');
    let fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="home-users-link"]')).not.toBeNull();

    storeTestSession('WAITER');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="home-users-link"]')).toBeNull();
  });

  const labelsIn = (el: HTMLElement, sel: string) =>
    Array.from(el.querySelectorAll(sel)).map((n) => n.textContent?.trim());

  function render(role: Role): HTMLElement {
    storeTestSession(role);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('every role gets its own modules, not a shared list', () => {
    const upcoming = {
      ADMIN: 'Mesas y códigos QR',
      CASHIER: 'Registro de pagos',
      WAITER: 'Pedidos por mesa',
      KITCHEN: 'Comandas pendientes',
    } as const;
    for (const role of Object.keys(upcoming) as Role[]) {
      const el = render(role);
      const soon = labelsIn(el, '[data-testid="home-soon"] li');
      expect(soon).toContain(upcoming[role]);
      for (const other of Object.keys(upcoming) as Role[]) {
        if (other !== role) expect(soon).not.toContain(upcoming[other]);
      }
    }
  });

  it('available modules are real links; upcoming ones are never links', () => {
    const admin = render('ADMIN');
    const links = Array.from(admin.querySelectorAll('[data-testid="home-available"] a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/usuarios']);
    expect(admin.querySelectorAll('[data-testid="home-soon"] a').length).toBe(0);
    // Usuarios is available now, so it is not announced as "Próximamente".
    expect(labelsIn(admin, '[data-testid="home-soon"] li')).not.toContain('Usuarios');
  });

  it('roles without an available module say so instead of showing an empty card', () => {
    for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
      const el = render(role);
      expect(el.querySelectorAll('[data-testid="home-available"] a').length).toBe(0);
      expect(el.querySelector('[data-testid="home-available"]')?.textContent).toContain(
        'se habilitarán en las próximas etapas',
      );
    }
  });

  it('the administrator gets two operational accesses: tables and QR codes, and kitchen supervision', () => {
    const admin = render('ADMIN');
    const cards = Array.from(admin.querySelectorAll('[data-testid="home-operations"] a'));
    expect(cards.map((a) => a.getAttribute('href'))).toEqual(['/mesas', '/cocina']);
    expect(admin.querySelector('[data-testid="home-op-mesas"]')?.textContent).toContain('Administrar mesas y códigos QR');
    expect(admin.querySelector('[data-testid="home-op-cocina"]')?.textContent).toContain('Supervisión de cocina');
  });

  it('the other roles do not get the operational accesses', () => {
    for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
      expect(render(role).querySelector('[data-testid="home-operations"]')).toBeNull();
    }
  });
});
