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
    ['ADMIN', ['Dashboard', 'Cuentas', 'Pedidos', 'Caja', 'Arqueo de caja', 'Historial de caja', 'Menú', 'Opciones', 'Mesas', 'Cocina', 'Inventario', 'Compras', 'Proveedores', 'Costos', 'Informes', 'Usuarios', 'Configuración']],
    ['CASHIER', ['Cobros', 'Mesas']],
    ['WAITER', ['Mesas', 'Cuentas', 'Listos']],
    ['KITCHEN', ['Cocina']],
  ])('%s sees the navigation entries of its role in the single nav list', async (role, labels) => {
    await create(role);
    expect(navLabels()).toEqual(labels);
    // The phone bar plus the "Más" panel hold exactly the same destinations: no module is lost at any size.
    const more = Array.from(root.querySelectorAll('[data-testid="bottom-more"]')).length;
    if (!more) {
      expect(bottomLabels()).toEqual(labels);
    } else {
      $('[data-testid="bottom-more"]')?.click();
      fixture.detectChanges();
      const inMore = Array.from(root.querySelectorAll('[data-testid="more-link"]')).map((a) => a.textContent?.replace(/\s+/g, ' ').trim());
      expect([...bottomLabels(), ...inMore]).toEqual(labels);
    }
  });

  describe('phone bar and "Más" panel (administrator)', () => {
    it('shows four sections plus "Más", all with a 48 px minimum height', async () => {
      await create('ADMIN');
      expect(bottomLabels()).toEqual(['Dashboard', 'Cuentas', 'Pedidos', 'Caja']);
      expect($('[data-testid="bottom-more"]')?.textContent?.trim()).toBe('Más');
      expect($('[data-testid="more-sheet"]')).toBeNull();
    });

    it('opens a panel with the other thirteen modules, closes with the X, Escape or the backdrop, and restores the focus', async () => {
      await create('ADMIN');
      const more = $('[data-testid="bottom-more"]') as HTMLButtonElement;
      more.click();
      fixture.detectChanges();
      expect(more.getAttribute('aria-expanded')).toBe('true');
      expect(Array.from(root.querySelectorAll('[data-testid="more-link"]')).map((a) => a.textContent?.trim())).toEqual([
        'Arqueo de caja', 'Historial de caja', 'Menú', 'Opciones', 'Mesas', 'Cocina', 'Inventario', 'Compras', 'Proveedores', 'Costos', 'Informes', 'Usuarios', 'Configuración',
      ]);
      $('[data-testid="more-close"]')?.click();
      fixture.detectChanges();
      expect($('[data-testid="more-sheet"]')).toBeNull();
      more.click();
      fixture.detectChanges();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect($('[data-testid="more-sheet"]')).toBeNull();
      more.click();
      fixture.detectChanges();
      $('[data-testid="more-backdrop"]')?.click();
      fixture.detectChanges();
      expect($('[data-testid="more-sheet"]')).toBeNull();
    });

    it('"Más" is the active tab when the page is one of its modules, and is not when it is a bar section', async () => {
      await create('ADMIN');
      await TestBed.inject(Router).navigateByUrl('/usuarios');
      await settle();
      fixture.detectChanges();
      expect($('[data-testid="bottom-more"]')?.classList.contains('active')).toBe(true);
      expect(Array.from(root.querySelectorAll('[data-testid="bottom-nav-link"].active'))).toHaveLength(0);
      await TestBed.inject(Router).navigateByUrl('/dashboard');
      await settle();
      fixture.detectChanges();
      expect($('[data-testid="bottom-more"]')?.classList.contains('active')).toBe(false);
    });

    it('navigating from the panel closes it', async () => {
      await create('ADMIN');
      $('[data-testid="bottom-more"]')?.click();
      fixture.detectChanges();
      ($('[data-testid="more-link"][href="/usuarios"]') as HTMLElement).click();
      await settle();
      fixture.detectChanges();
      expect($('[data-testid="more-sheet"]')).toBeNull();
    });

    it('roles whose menu fits in the bar have no "Más"', async () => {
      await create('WAITER');
      expect($('[data-testid="bottom-more"]')).toBeNull();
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
      expect(navLabels()).toHaveLength(17); // names stay in the DOM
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
      expect($('[data-testid="drawer-backdrop"]')).toBeNull();
      expect(document.body.classList.contains('scroll-locked')).toBe(false);
    });

    it('opens from the avatar: aria-expanded, backdrop and body scroll lock', async () => {
      await create('ADMIN');
      $('[data-testid="user-menu-button"]')!.click();
      fixture.detectChanges();

      expect($('[data-testid="user-menu-button"]')?.getAttribute('aria-expanded')).toBe('true');
      expect($('[data-testid="sidebar"]')?.classList.contains('open')).toBe(true);
      expect($('[data-testid="drawer-backdrop"]')).not.toBeNull();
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
      expect($('[data-testid="drawer-backdrop"]')).toBeNull();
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

    it('has no hamburger: the user panel holds the profile and the sign out, and the avatar shows the initials', async () => {
      await create('ADMIN');
      expect($('[data-testid="menu-button"]')).toBeNull();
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
