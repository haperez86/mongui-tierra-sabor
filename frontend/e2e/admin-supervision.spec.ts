import { Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, expectTouchTargets, isDesktop, mockApi, reachableDestinations, showStatus, signInAs, snap, test } from './fixtures';
import { Role } from '../src/app/core/auth/role';

async function openAsAdmin(page: Page, path: string): Promise<void> {
  await mockApi(page, 'ADMIN');
  await signInAs(page, 'ADMIN');
  await page.goto(path);
}

test.describe('admin: supervise accounts and orders (Phase 7A)', () => {
  test('/cuentas lists every account with its waiter and fits the viewport', async ({ page }, testInfo) => {
    await openAsAdmin(page, '/cuentas');
    await expect(page.getByTestId('account-row')).toHaveCount(1);
    await expect(page.getByTestId('account-row')).toContainText('Mesa 4');
    await expect(page.getByTestId('account-waiter')).toContainText('Mesero: Usuario de prueba');
    await expectNoHorizontalOverflow(page, 'admin accounts');
    await expectTouchTargets(page, 'admin accounts');
    await snap(page, testInfo, 'admin-accounts');
  });

  test('the account detail is read-only for the administrator', async ({ page }, testInfo) => {
    await openAsAdmin(page, '/cuentas/5');
    await expect(page.getByTestId('account-item')).toHaveCount(2);
    await expect(page.getByTestId('account-waiter')).toBeVisible();
    for (const id of ['add-items', 'deliver', 'request-close', 'reopen']) {
      await expect(page.getByTestId(id), `${id} is a waiter action`).toHaveCount(0);
    }
    await expectNoHorizontalOverflow(page, 'admin account detail');
    await expectTouchTargets(page, 'admin account detail');
    await snap(page, testInfo, 'admin-account');
  });

  test('/pedidos lists the commands, filters by status and opens the detail', async ({ page }, testInfo) => {
    await openAsAdmin(page, '/pedidos');
    await expect(page.getByTestId('od-total')).toHaveText('1 comanda');
    // The board splits the command by state: one card per column that holds one of its dishes.
    await expect(page.getByTestId('ticket')).toHaveCount(2);
    await expect(page.getByTestId('ticket-item')).toHaveCount(2);
    await showStatus(page, 'READY');
    const ready = page.getByTestId('column-READY').getByTestId('ticket');
    await expect(ready).toHaveCount(1);
    await expect(ready).toBeVisible();
    await expect(ready).toContainText('Comanda 1');
    await expect(ready.getByLabel('Mesa 4')).toBeVisible();
    await expect(ready).toContainText('Mesero: Usuario de prueba');
    await expect(ready.getByTestId('ticket-note')).toHaveText('OBS: sin sal y con la salsa aparte, por favor');
    await expect(ready.getByTestId('order-total')).toContainText('36.500');
    await expect(ready.getByTestId('order-account')).toHaveAttribute('href', '/cuentas/5');
    await expectNoHorizontalOverflow(page, 'orders');
    await expectTouchTargets(page, 'orders');
    await snap(page, testInfo, 'admin-orders');

    await showStatus(page, 'IN_PREPARATION');
    await expect(page.getByTestId('column-IN_PREPARATION').getByTestId('ticket-item')).toContainText('Café de origen');
    await expectNoHorizontalOverflow(page, 'orders detail');
    await snap(page, testInfo, 'admin-orders-detail');

    await page.getByTestId('od-status').selectOption('DELIVERED');
    await page.getByTestId('od-apply').click();
    await expect(page.getByTestId('od-empty')).toBeVisible();
    await page.getByTestId('od-status').selectOption('READY');
    await page.getByTestId('od-apply').click();
    await expect(page.getByTestId('od-total')).toHaveText('1 comanda');
    await expect(ready).toHaveCount(1);
    await page.getByTestId('od-table').fill('9');
    await page.getByTestId('od-apply').click();
    await expect(page.getByTestId('od-empty')).toBeVisible();
  });

  test('a waiter cannot open /pedidos: the guard sends them home', async ({ page }) => {
    await mockApi(page, 'WAITER');
    await signInAs(page, 'WAITER');
    await page.goto('/pedidos');
    await expect(page).not.toHaveURL(/\/pedidos/);
  });
});

test.describe('admin: Dashboard accesses and menu', () => {
  test('the Dashboard shows the operational accesses, visible and working at every size', async ({ page }, testInfo) => {
    await openAsAdmin(page, '/dashboard');
    await expect(page.getByTestId('home-operations')).toBeVisible();
    await expect(page.getByTestId('home-op-mesas')).toBeVisible();
    await expect(page.getByTestId('home-op-cocina')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'dashboard');
    await expectTouchTargets(page, 'dashboard');
    await snap(page, testInfo, 'admin-dashboard');
    await page.getByTestId('home-op-mesas').click();
    await expect(page).toHaveURL(/\/mesas$/);
    await page.goto('/dashboard');
    await page.getByTestId('home-op-cocina').click();
    await expect(page).toHaveURL(/\/cocina$/);
  });

  test('the administrator reaches all eighteen modules, Dashboard first, Mesas and Cocina included', async ({ page }) => {
    await openAsAdmin(page, '/dashboard');
    const hrefs = await reachableDestinations(page);
    expect(hrefs).toHaveLength(18);
    expect([...hrefs].sort()).toEqual(
      ['/dashboard', '/pedidos', '/cocina', '/mesas', '/cuentas', '/caja', '/arqueo', '/arqueo/historial', '/menu', '/opciones', '/inventario', '/compras', '/proveedores', '/costos', '/informes', '/usuarios', '/configuracion', '/correcciones'].sort(),
    );
    expect(hrefs[0]).toBe('/dashboard');
  });


  for (const [role, path] of [
    ['WAITER', '/cocina'],
    ['CASHIER', '/cocina'],
    ['KITCHEN', '/mesas'],
    ['WAITER', '/pedidos'],
  ] as [Role, string][]) {
    test(`guard: ${role} cannot open ${path}`, async ({ page }) => {
      await mockApi(page, role);
      await signInAs(page, role);
      await page.goto(path);
      await expect(page).not.toHaveURL(new RegExp(path + '$'));
    });
  }
});
