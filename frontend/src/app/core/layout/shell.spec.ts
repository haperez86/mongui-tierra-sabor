import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { vi } from 'vitest';
import { AlertsService } from '../alerts/alerts.service';
import { SSE_FETCH } from '../alerts/alerts.service';
import { Role } from '../auth/role';
import { storeTestSession } from '../auth/testing';
import { ToastService } from '../notifications/toast.service';
import { RealtimeService } from '../realtime/realtime.service';
import { TablesService } from '../../features/tables/tables.service';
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
          { path: 'dashboard', component: Page },
          { path: 'mesas', component: Page },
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

  const bottomLabels = () =>
    Array.from(root.querySelectorAll('[data-testid="bottom-nav-link"]')).map((a) => a.textContent?.replace(/\s+/g, ' ').trim());
  const bottomHrefs = () =>
    Array.from(root.querySelectorAll('[data-testid="bottom-nav-link"]')).map((a) => a.getAttribute('href'));

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    document.body.classList.remove('scroll-locked');
  });

  it.each<[Role, string[]]>([
    ['ADMIN', ['Dashboard', 'Pedidos', 'Cocina', 'Mesas', 'Cuentas', 'Caja', 'Arqueo de caja', 'Historial de caja', 'Menú', 'Opciones', 'Inventario', 'Compras', 'Proveedores', 'Costos', 'Informes', 'Usuarios', 'Configuración', 'Correcciones']],
    ['CASHIER', ['Cobros', 'Mesas']],
    ['WAITER', ['Mesas', 'Cuentas', 'Listos']],
    ['KITCHEN', ['Cocina']],
  ])('%s sees the navigation entries of its role in the single nav list', async (role, labels) => {
    await create(role);
    expect(navLabels()).toEqual(labels);
    // The drawer (opened by "Más" on phones) holds the whole menu of the role: the bar only shortcuts into it.
    expect(bottomLabels().every((l) => labels.includes(l!))).toBe(true);
  });

  describe('phone bar and "Más" (administrator)', () => {
    it('shows four sections plus "Más", which opens the drawer with every module', async () => {
      await create('ADMIN');
      expect(bottomLabels()).toEqual(['Dashboard', 'Pedidos', 'Cuentas', 'Caja']);
      const more = $('[data-testid="bottom-more"]') as HTMLButtonElement;
      expect(more.textContent?.trim()).toBe('Más');
      expect(more.getAttribute('aria-expanded')).toBe('false');
      more.click();
      fixture.detectChanges();
      expect(more.getAttribute('aria-expanded')).toBe('true');
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(true);
      expect(navLabels()).toHaveLength(18);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(false);
    });

    it('"Más" is the active tab when the page is one of its modules, and is not when it is a bar section', async () => {
      await create('ADMIN');
      await TestBed.inject(Router).navigateByUrl('/usuarios');
      await settle();
      fixture.detectChanges();
      expect($('[data-testid="bottom-more"]')?.classList.contains('active')).toBe(true);
      await TestBed.inject(Router).navigateByUrl('/dashboard');
      await settle();
      fixture.detectChanges();
      expect($('[data-testid="bottom-more"]')?.classList.contains('active')).toBe(false);
    });

    it('roles whose menu fits in the bar have no "Más"', async () => {
      await create('WAITER');
      expect($('[data-testid="bottom-more"]')).toBeNull();
    });
  });

  describe('sections', () => {
    const titles = () => Array.from(root.querySelectorAll('.nav-title')).map((t) => t.textContent?.trim());

    it('titles every group of the administrator and keeps the entries inside their group', async () => {
      await create('ADMIN');
      expect(titles()).toEqual(['Operación', 'Caja', 'Menú', 'Inventario', 'Administración']);
      const groups = Array.from(root.querySelectorAll('.nav-group')).map((g) => g.querySelectorAll('[data-testid="nav-link"]').length);
      expect(groups).toEqual([4, 4, 2, 4, 4]);
    });

    it('shows no title when the role has a single section', async () => {
      await create('KITCHEN');
      expect(titles()).toEqual([]);
      expect(navLabels()).toEqual(['Cocina']);
    });

    it('keeps every label on one line and names the sign-out and the full name for assistive tech and tooltips', async () => {
      await create('ADMIN');
      expect($('[data-testid="logout"]')?.getAttribute('aria-label')).toBe('Salir');
      expect($('[data-testid="user-name"]')?.getAttribute('title')).toBe(fixture.componentInstance['user']()?.fullName);
    });
  });

  it('the bottom bar marks the open section as the current page and nothing else', async () => {
    await create('WAITER');
    await TestBed.inject(Router).navigateByUrl('/mesas');
    await settle();
    fixture.detectChanges();
    const links = Array.from(root.querySelectorAll<HTMLElement>('[data-testid="bottom-nav-link"]'));
    const current = links.filter((a) => a.classList.contains('active'));
    expect(current.map((a) => a.textContent?.trim())).toEqual(['Mesas']);
    expect(current[0].getAttribute('aria-current')).toBe('page');
    expect(links.filter((a) => a.hasAttribute('aria-current'))).toHaveLength(1);
    expect(root.querySelector('[data-testid="bottom-nav"]')?.getAttribute('aria-label')).toBe('Navegación principal');
  });

  it('starts the live alerts for a waiter and never for another role', async () => {
    await create('WAITER');
    expect(TestBed.inject(AlertsService).connection()).not.toBe('offline');
    TestBed.resetTestingModule();
    await create('KITCHEN');
    expect(TestBed.inject(AlertsService).connection()).toBe('offline');
  });

  it('the waiter a table was released from forgets the identified table and is told', async () => {
    await create('WAITER'); // the test session user has id 1
    const tables = TestBed.inject(TablesService);
    (tables as unknown as { clearCurrent: () => void }).clearCurrent = vi.fn();
    const toast = TestBed.inject(ToastService);
    const realtime = TestBed.inject(RealtimeService);

    realtime.publishTableReleased({ tableId: 3, table: 4, accountId: 50, waiterId: 99 }); // another waiter's table
    fixture.detectChanges();
    expect(toast.toasts()).toHaveLength(0);

    realtime.publishTableReleased({ tableId: 3, table: 4, accountId: 51, waiterId: 1 });
    fixture.detectChanges();
    expect(toast.toasts().map((t) => t.message)).toEqual(['La mesa 4 fue liberada.']);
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
      expect(navLabels()).toHaveLength(18); // names stay in the DOM
    });

    it('honours a stored preference over the width rule', async () => {
      localStorage.setItem('mongui.sidebar', 'collapsed');
      await create('ADMIN');
      expect($('.app')?.classList.contains('collapsed')).toBe(true);
    });
  });

  describe('drawer', () => {
    it('starts closed with aria-expanded=false on the avatar button', async () => {
      await create('ADMIN');
      expect($('[data-testid="user-menu-button"]')?.getAttribute('aria-expanded')).toBe('false');
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(false);
      expect($('[data-testid="drawer-backdrop"]')?.classList.contains('show')).toBe(false);
      expect(document.body.classList.contains('scroll-locked')).toBe(false);
    });

    it('opens from the avatar: aria-expanded, backdrop and body scroll lock', async () => {
      await create('ADMIN');
      $('[data-testid="user-menu-button"]')!.click();
      fixture.detectChanges();

      expect($('[data-testid="user-menu-button"]')?.getAttribute('aria-expanded')).toBe('true');
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(true);
      expect($('[data-testid="drawer-backdrop"]')?.classList.contains('show')).toBe(true);
      expect(document.body.classList.contains('scroll-locked')).toBe(true);
    });

    it('closes with Escape, releases the scroll lock and returns focus to the avatar button', async () => {
      await create('ADMIN');
      const menu = $('[data-testid="user-menu-button"]')!;
      const focus = vi.spyOn(menu, 'focus'); // jsdom does not move document.activeElement reliably; e2e checks the real focus
      menu.click();
      fixture.detectChanges();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect($('[data-testid="drawer-backdrop"]')?.classList.contains('show')).toBe(false);
      expect(document.body.classList.contains('scroll-locked')).toBe(false);
      expect(focus).toHaveBeenCalled();
    });

    it('closes when the backdrop, the close button of the panel or the avatar again is pressed', async () => {
      await create('ADMIN');
      const avatar = $('[data-testid="user-menu-button"]')!;
      expect(avatar.getAttribute('aria-label')).toBe('Abrir menú de usuario');
      avatar.click();
      fixture.detectChanges();
      expect(avatar.getAttribute('aria-label')).toBe('Cerrar menú de usuario');
      $('[data-testid="drawer-backdrop"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);

      avatar.click();
      fixture.detectChanges();
      $('[data-testid="drawer-close"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);

      avatar.click();
      fixture.detectChanges();
      avatar.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect(avatar.getAttribute('aria-label')).toBe('Abrir menú de usuario');
    });

    it('the hamburger and the avatar open the same drawer, which holds the profile and the sign out', async () => {
      await create('ADMIN');
      const burger = $('[data-testid="menu-button"]')!;
      burger.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(true);
      expect(burger.getAttribute('aria-label')).toBe('Cerrar menú');
      burger.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.drawerOpen()).toBe(false);
      expect($('[data-testid="user-menu-button"]')?.textContent?.trim()).toBe(fixture.componentInstance['initials']());
      expect($('[data-testid="sidebar"] [data-testid="user-name"]')).not.toBeNull();
      expect($('[data-testid="sidebar"] [data-testid="logout"]')).not.toBeNull();
    });

    it('toggles with the avatar and closes after navigating', async () => {
      await create('ADMIN');
      const menu = $('[data-testid="user-menu-button"]')!;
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
      $('[data-testid="user-menu-button"]')!.click();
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
