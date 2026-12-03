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
});
