import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { AlertsService } from '../alerts/alerts.service';
import { SSE_FETCH } from '../alerts/alerts.service';
import { Role } from '../auth/role';
import { storeTestSession } from '../auth/testing';
import { Shell } from './shell';

@Component({ template: 'page' })
class Page {}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Shell', () => {
  let fixture: ComponentFixture<Shell>;
  let root: HTMLElement;

  async function create(role: Role): Promise<void> {
    storeTestSession(role);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'inicio', component: Page },
          { path: 'usuarios', component: Page },
          { path: 'login', component: Page },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        // The live channel never reaches the network in these tests: it hangs until aborted.
        { provide: SSE_FETCH, useValue: () => new Promise<Response>(() => undefined) },
      ],
    });
    fixture = TestBed.createComponent(Shell);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const navLabels = () =>
    Array.from(root.querySelectorAll('[data-testid="nav-link"]')).map((a) => a.textContent?.replace(/\s+/g, ' ').trim());

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    document.body.classList.remove('scroll-locked');
  });

  it.each<[Role, string[]]>([
    ['ADMIN', ['Inicio', 'Menú', 'Mesas', 'Cocina', 'Inventario', 'Usuarios']],
    ['CASHIER', ['Inicio', 'Menú', 'Mesas']],
    ['WAITER', ['Inicio', 'Menú', 'Mesas', 'Cuentas', 'Listos']],
    ['KITCHEN', ['Inicio', 'Menú', 'Cocina']],
  ])('%s sees the navigation entries of its role in the single nav list', async (role, labels) => {
    await create(role);
    expect(navLabels()).toEqual(labels);
    expect(root.querySelectorAll('nav')).toHaveLength(1); // same list for drawer and sidebar: no destination is lost
  });

  it('starts the live alerts for a waiter and never for another role', async () => {
    await create('WAITER');
    expect(TestBed.inject(AlertsService).connection()).not.toBe('offline');
    TestBed.resetTestingModule();
    await create('KITCHEN');
    expect(TestBed.inject(AlertsService).connection()).toBe('offline');
  });

  it('stops the live alerts when the waiter logs out', async () => {
    await create('WAITER');
    $('[data-testid="logout"]')?.click();
    await settle();
    expect(TestBed.inject(AlertsService).connection()).toBe('offline');
  });

  it('shows the banner area and no ready badge while nothing is ready', async () => {
    await create('WAITER');
    expect($('[data-testid="ready-badge"]')).toBeNull();
    expect($('[data-testid="sound-note"]')).not.toBeNull();
  });

  it('shows the signed-in user, the role label and initials', async () => {
    await create('ADMIN');
    expect($('[data-testid="user-name"]')?.textContent?.trim()).toBe('Administrador demo');
    expect($('[data-testid="user-role"]')?.textContent?.trim()).toBe('Administrador');
    expect($('.topbar .avatar')?.textContent?.trim()).toBe('AD');
  });

  describe('collapsible sidebar (desktop)', () => {
    it('toggles the icon rail, updates its label and aria-expanded, and remembers the choice', async () => {
      localStorage.setItem('mongui.sidebar', 'expanded');
      await create('ADMIN');
      const button = $('[data-testid="collapse-button"]');
      expect($('.app')?.classList.contains('collapsed')).toBe(false);
      expect(button?.getAttribute('aria-label')).toBe('Contraer menú lateral');
      expect(button?.getAttribute('aria-expanded')).toBe('true');

      button?.click();
      fixture.detectChanges();
      expect($('.app')?.classList.contains('collapsed')).toBe(true);
      expect(button?.getAttribute('aria-label')).toBe('Expandir menú lateral');
      expect(button?.getAttribute('aria-expanded')).toBe('false');
      expect(localStorage.getItem('mongui.sidebar')).toBe('collapsed');
      expect(navLabels()).toEqual(['Inicio', 'Menú', 'Mesas', 'Cocina', 'Inventario', 'Usuarios']); // names stay in the DOM
    });

    it('honours a stored preference over the width rule', async () => {
      localStorage.setItem('mongui.sidebar', 'collapsed');
      await create('ADMIN');
      expect($('.app')?.classList.contains('collapsed')).toBe(true);
    });
  });

  describe('drawer', () => {
    it('starts closed with aria-expanded=false on the hamburger', async () => {
      await create('ADMIN');
      expect($('[data-testid="menu-button"]')?.getAttribute('aria-expanded')).toBe('false');
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(false);
      expect($('[data-testid="drawer-backdrop"]')).toBeNull();
      expect(document.body.classList.contains('scroll-locked')).toBe(false);
    });

    it('opens from the hamburger: aria-expanded, backdrop and body scroll lock', async () => {
      await create('ADMIN');
      $('[data-testid="menu-button"]')!.click();
      fixture.detectChanges();

      expect($('[data-testid="menu-button"]')?.getAttribute('aria-expanded')).toBe('true');
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(true);
      expect($('[data-testid="drawer-backdrop"]')).not.toBeNull();
      expect(document.body.classList.contains('scroll-locked')).toBe(true);
    });

    it('closes with Escape, releases the scroll lock and returns focus to the hamburger', async () => {
      await create('ADMIN');
      const menu = $('[data-testid="menu-button"]')!;
      const focus = vi.spyOn(menu, 'focus'); // jsdom does not move document.activeElement reliably; e2e checks the real focus
      menu.click();
      fixture.detectChanges();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect($('[data-testid="drawer-backdrop"]')).toBeNull();
      expect(document.body.classList.contains('scroll-locked')).toBe(false);
      expect(focus).toHaveBeenCalled();
    });

    it('closes when the backdrop or the same button (now an X) is pressed', async () => {
      await create('ADMIN');
      $('[data-testid="menu-button"]')!.click();
      fixture.detectChanges();
      $('[data-testid="drawer-backdrop"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);

      $('[data-testid="menu-button"]')!.click();
      fixture.detectChanges();
      const menu = $('[data-testid="menu-button"]')!;
      expect(menu.getAttribute('aria-label')).toBe('Cerrar menú');
      expect($('[data-testid="drawer-close"]')).toBeNull();
      menu.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect(menu.getAttribute('aria-label')).toBe('Abrir menú');
    });

    it('toggles with the hamburger and closes after navigating', async () => {
      await create('ADMIN');
      const menu = $('[data-testid="menu-button"]')!;
      menu.click();
      fixture.detectChanges();
      menu.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);

      menu.click();
      fixture.detectChanges();
      await TestBed.inject(Router).navigateByUrl('/usuarios');
      await settle();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect($('[data-testid="page-title"]')?.textContent?.trim()).toBe('Usuarios');
    });

    it('closes when the destination chosen is the page already open (the router emits no navigation for it)', async () => {
      await create('ADMIN');
      await TestBed.inject(Router).navigateByUrl('/usuarios');
      await settle();
      fixture.detectChanges();
      $('[data-testid="menu-button"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(true);

      const current = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="nav-link"]')).find(
        (el) => (el as HTMLElement).getAttribute('href') === '/usuarios',
      ) as HTMLElement;
      current.click();
      await settle();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect($('[data-testid="page-title"]')?.textContent?.trim()).toBe('Usuarios');
    });

    it('logout clears the session and goes to /login', async () => {
      await create('ADMIN');
      $('[data-testid="logout"]')!.click();
      await settle();
      expect(localStorage.getItem('mongui.session')).toBeNull();
      expect(TestBed.inject(Router).url).toBe('/login');
    });
  });
});
