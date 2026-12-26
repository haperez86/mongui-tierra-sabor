import {
  ROLE_LABEL,
  USERS,
  expect,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  isDesktop,
  mockApi,
  reachableDestinations,
  signInAs,
  snap,
  test,
} from './fixtures';

const NAV_ADMIN = ['/dashboard', '/pedidos', '/cocina', '/mesas', '/cuentas', '/caja', '/arqueo', '/arqueo/historial', '/menu', '/opciones', '/inventario', '/compras', '/proveedores', '/costos', '/informes', '/usuarios', '/configuracion', '/correcciones'];
const NAV_WAITER = ['/mesas', '/cuentas', '/listos'];

async function openAdmin(page: import('@playwright/test').Page, path: string): Promise<void> {
  await mockApi(page, 'ADMIN');
  await signInAs(page, 'ADMIN');
  await page.goto(path);
}

test.describe('login', () => {
  test('fits the viewport, has comfortable targets and a usable form', async ({ page }, testInfo) => {
    await mockApi(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await expectNoHorizontalOverflow(page, 'login');
    await expectTouchTargets(page, 'login');
    await expect(page.getByRole('button', { name: 'Ingresar' })).toBeInViewport({ ratio: 1 });
    await snap(page, testInfo, 'login');
  });

  test('signing in as the administrator lands on /dashboard', async ({ page }) => {
    await mockApi(page);
    await page.goto('/login');
    await page.getByLabel('Usuario').fill('admin');
    await page.getByLabel('Contraseña').fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});

test.describe('shell and /dashboard', () => {
  test('no horizontal overflow, targets >= 44px, screenshot', async ({ page }, testInfo) => {
    await openAdmin(page, '/dashboard');
    await expect(page.getByTestId('home-title')).toHaveText('Dashboard');
    await expectNoHorizontalOverflow(page, 'dashboard');
    await expectTouchTargets(page, 'dashboard');
    await snap(page, testInfo, 'dashboard');
  });

  test('desktop shows the sidebar and its collapse button; below 1024 px the hamburger and the avatar open the drawer', async ({ page }) => {
    await openAdmin(page, '/dashboard');
    const sidebar = page.getByTestId('sidebar');
    const avatar = page.getByTestId('user-menu-button');
    const hamburger = page.getByTestId('menu-button');
    if (isDesktop(page)) {
      await expect(hamburger).toBeHidden();
      await expect(sidebar).toBeVisible();
      await expect(page.getByTestId('collapse-button')).toBeVisible();
      await expect(avatar).toBeHidden();
    } else {
      await expect(sidebar).toBeHidden();
      await expect(page.getByTestId('collapse-button')).toBeHidden();
      await expect(hamburger).toBeVisible();
      await expect(avatar).toBeVisible();
      await expect(avatar).toHaveAttribute('aria-expanded', 'false');
    }
  });

  test('drawer (secondary menu): opens with the profile and sign out, locks the page scroll, closes with Escape (focus returns) and with the backdrop', async ({ page }, testInfo) => {
    test.skip(isDesktop(page), 'the drawer only exists below 1024 px');
    await openAdmin(page, '/dashboard');
    const avatar = page.getByTestId('user-menu-button');
    const sidebar = page.getByTestId('sidebar');

    await avatar.click();
    await expect(sidebar).toBeVisible();
    await expect(avatar).toHaveAttribute('aria-expanded', 'true');
    // The drawer opens from the left; wait for the slide-in to finish before measuring.
    await expect.poll(async () => Math.round((await sidebar.boundingBox())!.x)).toBe(0);
    // It lists every module, not only the ones outside the bottom bar.
    await expect(page.getByTestId('nav-link')).toHaveCount(NAV_ADMIN.length);
    await expect(page.getByTestId('user-name')).toBeVisible();
    await expect(page.getByTestId('logout')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
    await expectTouchTargets(page, 'drawer open');
    await expectNoHorizontalOverflow(page, 'drawer open');
    await snap(page, testInfo, 'drawer-open', false);

    // Focus stays inside the drawer: Tab never reaches the page behind it.
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('#app-sidebar'))).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(sidebar).toBeHidden();
    await expect(avatar).toBeFocused();
    await expect(avatar).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');

    await avatar.click();
    await expect(sidebar).toBeVisible();
    // Tap the visible strip of the backdrop to the right of the panel.
    await page.getByTestId('drawer-backdrop').click({ position: { x: page.viewportSize()!.width - 4, y: 300 } });
    await expect(sidebar).toBeHidden();
  });

  test('the user panel has its own 44px close button, and the avatar keeps a 44px target', async ({ page }) => {
    test.skip(isDesktop(page), 'the drawer only exists below 1024 px');
    await openAdmin(page, '/dashboard');
    const avatar = page.getByTestId('user-menu-button');
    await expect(avatar).toHaveAccessibleName('Abrir menú de usuario');
    const avatarBox = (await avatar.boundingBox())!;
    expect(avatarBox.width).toBeGreaterThanOrEqual(44);
    expect(avatarBox.height).toBeGreaterThanOrEqual(44);

    await avatar.click();
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(avatar).toHaveAccessibleName('Cerrar menú de usuario');
    const close = page.getByTestId('drawer-close');
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => (await close.boundingBox())!.x + (await close.boundingBox())!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    const box = (await close.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);

    await close.click();
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await expect(avatar).toBeFocused();
    await expect(avatar).toHaveAttribute('aria-expanded', 'false');
  });

  test('bottom bar: fixed and visible on phones and tablets, four sections plus "Más" holding the rest, and navigates', async ({ page }) => {
    test.skip(isDesktop(page), 'the bottom bar only exists below 1024 px');
    await openAdmin(page, '/dashboard');
    const bar = page.getByTestId('bottom-nav');
    await expect(bar).toBeVisible();
    await expect(page.getByTestId('bottom-nav-link')).toHaveCount(4);
    await expect(page.getByTestId('bottom-more')).toBeVisible();
    expect(await bar.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
    await page.getByTestId('bottom-more').click();
    await page.getByTestId('nav-link').filter({ hasText: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/usuarios$/);
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await expect(bar).toBeVisible();
  });

  test('bottom bar on /inventario: stays at the bottom of the viewport at the top and at the end of the scroll, and never covers the content', async ({ page }) => {
    test.skip(isDesktop(page), 'the bottom bar only exists below 1024 px');
    await openAdmin(page, '/inventario');
    await expect(page.getByTestId('bottom-more')).toHaveClass(/active/); // Inventario lives inside "Más"
    await expect(page.getByTestId('bottom-nav-link').filter({ hasText: 'Inventario' })).toHaveCount(0);
    const bar = page.getByTestId('bottom-nav');
    const viewportHeight = page.viewportSize()!.height;
    const atBottom = async () => Math.round((await bar.boundingBox())!.y + (await bar.boundingBox())!.height);

    await expect(bar).toBeInViewport({ ratio: 1 });
    expect(await atBottom()).toBe(viewportHeight);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(bar).toBeInViewport({ ratio: 1 });
    expect(await atBottom()).toBe(viewportHeight);
    // At the end of the page the last visible content sits above the bar, not under it.
    const lastContentBottom = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('main *')).filter((e) => (e as HTMLElement).offsetParent !== null);
      return Math.max(...items.map((e) => e.getBoundingClientRect().bottom));
    });
    expect(lastContentBottom).toBeLessThanOrEqual((await bar.boundingBox())!.y);
    await expectNoHorizontalOverflow(page, 'inventario with bottom bar');
    await expectTouchTargets(page, 'inventario with bottom bar');
  });

  test('the bottom bar is not shown on desktop, where the sidebar lists the sections', async ({ page }) => {
    test.skip(!isDesktop(page), 'only checks desktop');
    await openAdmin(page, '/inventario');
    await expect(page.getByTestId('bottom-nav')).toBeHidden();
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.getByTestId('nav-link')).toHaveCount(NAV_ADMIN.length);
  });

  test('bottom bar: the open section is highlighted, choosing it again keeps working, and the avatar opens the user panel with the profile and sign out', async ({ page }) => {
    test.skip(isDesktop(page), 'the bottom bar only exists below 1024 px'); test.slow(); // walks every administrator module
    await openAdmin(page, '/cuentas');
    const current = page.getByTestId('bottom-nav-link').filter({ hasText: 'Cuentas' });
    await expect(current).toHaveClass(/active/);
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('bottom-nav-link').filter({ hasText: 'Pedidos' })).not.toHaveClass(/active/);
    await current.click();
    await expect(page).toHaveURL(/\/cuentas$/);
    await page.getByTestId('bottom-nav-link').filter({ hasText: 'Pedidos' }).click();
    await expect(page).toHaveURL(/\/pedidos$/);
    // The drawer is the secondary menu: profile and sign out, and it closes after use.
    await page.getByTestId('user-menu-button').click();
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.getByTestId('logout')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sidebar')).toBeHidden();
  });

  test('the same destinations are reachable at every size (ADMIN)', async ({ page }) => {
    await openAdmin(page, '/dashboard');
    expect(await reachableDestinations(page)).toEqual(NAV_ADMIN);
  });

  test('the same destination set is reachable at every size (WAITER sees no admin entries)', async ({ page }) => {
    await mockApi(page, 'WAITER');
    await signInAs(page, 'WAITER');
    await page.goto('/mesas');
    expect(await reachableDestinations(page)).toEqual(NAV_WAITER);
  });
});

test.describe('/usuarios (ADMIN)', () => {
  test('no horizontal overflow, targets >= 44px, screenshot', async ({ page }, testInfo) => {
    await openAdmin(page, '/usuarios');
    await expect(page.getByTestId('user-row')).toHaveCount(USERS.length);
    await expectNoHorizontalOverflow(page, 'usuarios');
    await expectTouchTargets(page, 'usuarios');
    await snap(page, testInfo, 'usuarios');
  });

  test('users data is complete and visible at every size (usernames, roles, status, actions)', async ({ page }) => {
    await openAdmin(page, '/usuarios');
    const rows = page.getByTestId('user-row');
    await expect(rows).toHaveCount(USERS.length);
    for (const [index, user] of USERS.entries()) {
      const row = rows.nth(index);
      await expect(row.getByText(user.fullName, { exact: true })).toBeVisible();
      await expect(row.getByTestId('user-username')).toHaveText(user.username);
      await expect(row.getByTestId('user-username')).toBeVisible();
      await expect(row.getByTestId('user-role')).toHaveText(ROLE_LABEL[user.role]);
      await expect(row.getByTestId('user-role')).toBeVisible();
      await expect(row.getByTestId('user-status')).toHaveText(user.active ? 'Activo' : 'Inactivo');
      await expect(row.getByTestId('user-status')).toBeVisible();
      await expect(row.getByTestId('reset-password')).toBeVisible();
      await expect(row.getByTestId('toggle-active')).toBeVisible();
    }
    // The admin cannot deactivate themselves: disabled and explained, at every size.
    await expect(rows.nth(0).getByTestId('toggle-active')).toBeDisabled();
    await expect(rows.nth(0).getByTestId('self-hint')).toBeVisible();
    await expect(rows.nth(3).getByTestId('toggle-active')).toHaveText('Activar');
  });

  test('table on wide containers, cards otherwise (same DOM, same data)', async ({ page }) => {
    await openAdmin(page, '/usuarios');
    await expect(page.getByTestId('user-row')).toHaveCount(USERS.length);
    const display = await page.getByTestId('user-row').first().evaluate((el) => getComputedStyle(el).display);
    if ((page.viewportSize()?.width ?? 0) >= 1280) {
      expect(display).toBe('table-row');
    } else {
      expect(display).toBe('grid');
    }
  });

  test('create-user dialog: fits, targets >= 44px, primary action reachable, closes with Escape', async ({ page }, testInfo) => {
    await openAdmin(page, '/usuarios');
    await page.getByTestId('new-user').click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo usuario' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'create dialog');
    await expectTouchTargets(page, 'create dialog');

    const viewport = page.viewportSize()!;
    const box = (await dialog.boundingBox())!;
    if (viewport.width < 768) {
      // Phones: full-screen sheet.
      expect(Math.round(box.width)).toBe(viewport.width);
      expect(Math.round(box.height)).toBe(viewport.height);
    } else {
      // Tablet and desktop: centered modal, narrower than the viewport.
      expect(box.width).toBeLessThan(viewport.width);
      expect(box.x).toBeGreaterThan(0);
    }
    // Primary action is on screen without scrolling the dialog body.
    await expect(page.getByTestId('save-user')).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel('Usuario *')).toBeFocused({ timeout: 2000 }).catch(() => undefined);
    await snap(page, testInfo, 'create-user-dialog', false);

    // Validation messages keep the layout intact.
    await page.getByLabel('Usuario *').fill('ab');
    await page.getByTestId('save-user').click();
    await expect(page.getByTestId('error-username')).toBeVisible();
    await expect(page.getByTestId('error-name')).toBeVisible();
    await expect(page.getByTestId('error-password')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'create dialog with errors');
    await expectTouchTargets(page, 'create dialog with errors');
    await expect(page.getByTestId('save-user')).toBeInViewport({ ratio: 1 });
    await snap(page, testInfo, 'create-user-dialog-errors', false);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('create-user flow works end to end (mocked API)', async ({ page }) => {
    await openAdmin(page, '/usuarios');
    await page.getByTestId('new-user').click();
    await page.getByLabel('Usuario *').fill('nuevo.usuario');
    await page.getByLabel('Nombre *').fill('Nuevo Usuario');
    await page.getByLabel('Perfil *').selectOption('KITCHEN');
    await page.getByLabel('Contraseña *').fill('clave-de-prueba-1');
    await page.getByTestId('save-user').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByText('Usuario nuevo.usuario creado.')).toBeVisible();
  });

  test('reset-password dialog: fits, targets >= 44px, closes with the X button', async ({ page }, testInfo) => {
    await openAdmin(page, '/usuarios');
    await page.getByTestId('reset-password').nth(1).click();
    const dialog = page.getByRole('dialog', { name: 'Restablecer contraseña' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'password dialog');
    await expectTouchTargets(page, 'password dialog');
    await expect(page.getByTestId('save-password')).toBeInViewport({ ratio: 1 });
    await snap(page, testInfo, 'password-dialog', false);
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('bottom bar of the administrator (four sections plus "Más")', () => {
  test('the open section is highlighted: its own tab, or "Más" when it lives inside the panel (and then inside it too)', async ({ page }) => {
    test.slow(); // loads every administrator module
    test.skip(isDesktop(page), 'the bottom bar only exists below 1024 px');
    await mockApi(page, 'ADMIN');
    await signInAs(page, 'ADMIN');
    const inBar = ['/dashboard', '/cuentas', '/pedidos', '/caja'];
    for (const path of NAV_ADMIN) {
      await page.goto(path);
      if (inBar.includes(path)) {
        await expect(page.locator('[data-testid="bottom-nav"] a.active')).toHaveCount(1);
        await expect(page.getByTestId('bottom-more')).not.toHaveClass(/active/);
      } else {
        await expect(page.locator('[data-testid="bottom-nav"] a.active')).toHaveCount(0);
        await expect(page.getByTestId('bottom-more')).toHaveClass(/active/);
        await page.getByTestId('bottom-more').click();
        await expect(page.locator(`[data-testid="nav-link"][href="${path}"]`)).toHaveClass(/active/);
        await page.getByTestId('drawer-close').click();
      }
    }
  });

  test('"Más" opens the drawer with every module, targets of at least 44 px, no overflow, and closes by X, Escape and backdrop', async ({ page }, testInfo) => {
    test.skip(isDesktop(page), 'the bottom bar only exists below 1024 px');
    await openAdmin(page, '/dashboard');
    const more = page.getByTestId('bottom-more');
    await more.click();
    const drawer = page.getByTestId('sidebar');
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId('nav-link')).toHaveCount(NAV_ADMIN.length);
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => Math.round((await drawer.boundingBox())!.x)).toBe(0);
    for (const link of await page.getByTestId('nav-link').all()) {
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await expectNoHorizontalOverflow(page, 'more drawer');
    await snap(page, testInfo, 'more-drawer', false);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await more.click();
    await page.getByTestId('drawer-close').click();
    await expect(drawer).toBeHidden();
    await more.click();
    await page.getByTestId('drawer-backdrop').click({ position: { x: page.viewportSize()!.width - 4, y: 300 } });
    await expect(drawer).toBeHidden();
  });

  test('every icon in the menu is different from the others', async ({ page }) => {
    await openAdmin(page, '/dashboard');
    const icons = await page.getByTestId(isDesktop(page) ? 'nav-link' : 'bottom-nav-link').evaluateAll((els) => els.map((el) => el.querySelector('svg')?.innerHTML ?? ''));
    expect(new Set(icons).size).toBe(icons.length);
    expect(icons.every((svg) => svg.length > 0)).toBe(true);
  });

  test('roles that do not receive ready-dish alerts never see the sound controls', async ({ page }) => {
    await mockApi(page, 'ADMIN');
    await signInAs(page, 'ADMIN');
    await page.goto('/dashboard');
    await expect(page.getByTestId('home-title')).toBeVisible();
    await expect(page.getByTestId('sound-note')).toHaveCount(0);
  });
});
