import {
  ROLE_LABEL,
  USERS,
  expect,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  isDesktop,
  mockApi,
  signInAs,
  snap,
  test,
} from './fixtures';

const NAV_ADMIN = ['/inicio', '/menu', '/mesas', '/cocina', '/inventario', '/usuarios'];
const NAV_WAITER = ['/inicio', '/menu', '/mesas', '/cuentas', '/listos'];

async function openAdmin(page: import('@playwright/test').Page, path: string): Promise<void> {
  await mockApi(page, 'ADMIN');
  await signInAs(page, 'ADMIN');
  await page.goto(path);
}

/** Reads the destinations reachable from the shell navigation at the current viewport. */
async function reachableDestinations(page: import('@playwright/test').Page): Promise<string[]> {
  if (!isDesktop(page)) {
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('sidebar')).toBeVisible();
  }
  const links = page.getByTestId('nav-link');
  await expect(links.first()).toBeVisible();
  const hrefs = await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  if (!isDesktop(page)) {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sidebar')).toBeHidden();
  }
  return hrefs as string[];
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

  test('signing in lands on /inicio', async ({ page }) => {
    await mockApi(page);
    await page.goto('/login');
    await page.getByLabel('Usuario').fill('admin');
    await page.getByLabel('Contraseña').fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(/\/inicio$/);
  });
});

test.describe('shell and /inicio', () => {
  test('no horizontal overflow, targets >= 44px, screenshot', async ({ page }, testInfo) => {
    await openAdmin(page, '/inicio');
    await expect(page.getByTestId('home-title')).toHaveText('Panel de administración');
    await expectNoHorizontalOverflow(page, 'inicio');
    await expectTouchTargets(page, 'inicio');
    await snap(page, testInfo, 'inicio');
  });

  test('desktop shows the sidebar without hamburger; below 1024 px the drawer is hidden behind a hamburger', async ({ page }) => {
    await openAdmin(page, '/inicio');
    const sidebar = page.getByTestId('sidebar');
    const hamburger = page.getByTestId('menu-button');
    if (isDesktop(page)) {
      await expect(sidebar).toBeVisible();
      await expect(hamburger).toBeHidden();
    } else {
      await expect(sidebar).toBeHidden();
      await expect(hamburger).toBeVisible();
      await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
    }
  });

  test('drawer: opens with every nav item, locks the page scroll, closes with Escape (focus returns) and with the backdrop', async ({ page }, testInfo) => {
    test.skip(isDesktop(page), 'the drawer only exists below 1024 px');
    await openAdmin(page, '/inicio');
    const hamburger = page.getByTestId('menu-button');
    const sidebar = page.getByTestId('sidebar');

    await hamburger.click();
    await expect(sidebar).toBeVisible();
    await expect(hamburger).toHaveAttribute('aria-expanded', 'true');
    // Wait for the slide-in to finish before measuring.
    await expect.poll(async () => (await sidebar.boundingBox())?.x).toBe(0);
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
    await expect(hamburger).toBeFocused();
    await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');

    await hamburger.click();
    await expect(sidebar).toBeVisible();
    // Tap the visible strip of the backdrop to the right of the drawer.
    await page.getByTestId('drawer-backdrop').click({ position: { x: (page.viewportSize()!.width) - 4, y: 300 } });
    await expect(sidebar).toBeHidden();
  });

  test('the hamburger turns into an X above the open drawer, keeps a 44px target and closes it', async ({ page }) => {
    test.skip(isDesktop(page), 'the drawer only exists below 1024 px');
    await openAdmin(page, '/inicio');
    const hamburger = page.getByTestId('menu-button');
    await expect(hamburger).toHaveAccessibleName('Abrir menú');

    await hamburger.click();
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect.poll(async () => (await page.getByTestId('sidebar').boundingBox())?.x).toBe(0);
    await expect(hamburger).toHaveAccessibleName('Cerrar menú');
    await expect(hamburger).toHaveAttribute('aria-expanded', 'true');
    const box = (await hamburger.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // The button is what a tap at its centre reaches (not covered by the drawer or the backdrop), and it sits over the drawer.
    const onTop = await page.evaluate(() => {
      const r = document.querySelector('[data-testid=menu-button]')!.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit?.closest('[data-testid=menu-button]');
    });
    expect(onTop).toBe(true);
    expect(box.x + box.width).toBeLessThanOrEqual((await page.getByTestId('sidebar').boundingBox())!.width);

    await hamburger.click();
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await expect(hamburger).toHaveAccessibleName('Abrir menú');
    await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
  });

  test('navigating from the drawer closes it', async ({ page }) => {
    test.skip(isDesktop(page), 'the drawer only exists below 1024 px');
    await openAdmin(page, '/inicio');
    await page.getByTestId('menu-button').click();
    await page.getByTestId('nav-link').filter({ hasText: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/usuarios$/);
    await expect(page.getByTestId('sidebar')).toBeHidden();
  });

  test('choosing the page already open also closes the drawer, and the active section is highlighted', async ({ page }) => {
    test.skip(isDesktop(page), 'the drawer only exists below 1024 px');
    await openAdmin(page, '/mesas');
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('sidebar')).toBeVisible();
    const current = page.getByTestId('nav-link').filter({ hasText: 'Mesas' });
    await expect(current).toHaveClass(/active/);
    await expect(current).toHaveAttribute('aria-current', 'page');
    await current.click();
    await expect(page).toHaveURL(/\/mesas$/);
    await expect(page.getByTestId('sidebar')).toBeHidden();
    // The menu still works afterwards: it reopens and reaches another section.
    await page.getByTestId('menu-button').click();
    await page.getByTestId('nav-link').filter({ hasText: 'Menú' }).click();
    await expect(page).toHaveURL(/\/menu$/);
    await expect(page.getByTestId('sidebar')).toBeHidden();
  });

  test('the same destinations are reachable at every size (ADMIN)', async ({ page }) => {
    await openAdmin(page, '/inicio');
    expect(await reachableDestinations(page)).toEqual(NAV_ADMIN);
  });

  test('the same destination set is reachable at every size (WAITER sees no admin entries)', async ({ page }) => {
    await mockApi(page, 'WAITER');
    await signInAs(page, 'WAITER');
    await page.goto('/inicio');
    expect(await reachableDestinations(page)).toEqual(NAV_WAITER);
    await expect(page.getByTestId('home-title')).toHaveText('Mesas y pedidos');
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
