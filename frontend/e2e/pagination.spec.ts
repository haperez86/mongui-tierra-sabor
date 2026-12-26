import { Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, ordersPage, signInAs, snap, test } from './fixtures';

/** 45 open accounts: enough for three pages of 20 and five of 10. */
async function openLongAccounts(page: Page): Promise<void> {
  await mockApi(page, 'ADMIN');
  const accounts = Array.from({ length: 45 }, (_, i) => ({
    id: 100 + i, ticketNumber: i + 1, tableId: i + 1, tableNumber: i + 1, status: 'OPEN', waiterId: 2, waiterName: 'Laura Gómez',
    openedAt: '2026-12-06T14:00:00Z', version: 1, total: 10000 + i * 500,
  }));
  await page.route('**/api/v1/accounts', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(accounts) }) : route.fallback()));
  await signInAs(page, 'ADMIN');
  await page.goto('/cuentas');
  await expect(page.getByTestId('account-row').first()).toBeVisible();
}

test.describe('pagination (Cuentas, 45 rows)', () => {
  test('20 per page by default, Anterior/Siguiente with edges disabled, and the range indicator', async ({ page }, testInfo) => {
    await openLongAccounts(page);
    await expect(page.getByTestId('account-row')).toHaveCount(20);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–20 de 45');
    await expect(page.getByTestId('pager-prev')).toBeDisabled();
    await snap(page, testInfo, 'pagination-accounts');
    await expectNoHorizontalOverflow(page, 'pager');
    await expectTouchTargets(page, 'pager');
    await page.getByTestId('pager-next').click();
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('account-row')).toHaveCount(5);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 41–45 de 45');
    await expect(page.getByTestId('pager-next')).toBeDisabled();
    await page.getByTestId('pager-prev').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–40 de 45');
  });

  test('sizes 10, 20 and 50 return to a valid first page', async ({ page }) => {
    await openLongAccounts(page);
    await page.getByTestId('pager-next').click();
    await page.getByTestId('pager-size').selectOption('10');
    await expect(page.getByTestId('account-row')).toHaveCount(10);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–10 de 45');
    await page.getByTestId('pager-size').selectOption('50');
    await expect(page.getByTestId('account-row')).toHaveCount(45);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–45 de 45');
    await expect(page.getByTestId('pager-next')).toBeDisabled();
  });
});


const ok = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

test.describe('pagination resets to page 1 when the filters change', () => {
  test('Productos: page 2 of 45, then a search goes back to page 1 of the matches', async ({ page }) => {
    await mockApi(page, 'ADMIN');
    const products = Array.from({ length: 45 }, (_, i) => ({
      id: 200 + i, name: `${i < 30 ? 'Plato' : 'Jugo'} ${i + 1}`, description: null, categoryId: 2, categoryName: 'Bebidas',
      price: 5000 + i * 100, kind: 'DIRECT', active: true,
    }));
    await page.route('**/api/v1/products', (r) => (r.request().method() === 'GET' ? r.fulfill(ok(products)) : r.fallback()));
    await signInAs(page, 'ADMIN');
    await page.goto('/menu');
    await expect(page.getByTestId('product-row')).toHaveCount(20);
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–40 de 45');
    await page.getByTestId('product-search').fill('Jugo');
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–15 de 15');
    await expect(page.getByTestId('product-row')).toHaveCount(15);
    await expect(page.getByTestId('pager-prev')).toBeDisabled();
  });

  test('Inventario: page 2 of 45, then a search goes back to page 1 of the matches', async ({ page }) => {
    await mockApi(page, 'ADMIN');
    const items = Array.from({ length: 45 }, (_, i) => ({
      id: 300 + i, name: `${i < 30 ? 'Harina' : 'Azúcar'} ${i + 1}`, itemType: 'INGREDIENT', unitType: 'UNIT', unit: 'kg', active: true,
      quantityOnHand: 20, linkedProductCount: 0,
    }));
    await page.route('**/api/v1/inventory/items', (r) => (r.request().method() === 'GET' ? r.fulfill(ok(items)) : r.fallback()));
    await signInAs(page, 'ADMIN');
    await page.goto('/inventario');
    await expect(page.getByTestId('inventory-row')).toHaveCount(20);
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–40 de 45');
    await page.getByTestId('inventory-search').fill('Azúcar');
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–15 de 15');
    await expect(page.getByTestId('inventory-row')).toHaveCount(15);
  });

  test('Pedidos: page 2 of 45, then a new query goes back to page 1', async ({ page }) => {
    await mockApi(page, 'ADMIN');
    const orders = (n: number, status: string) =>
      Array.from({ length: n }, (_, i) => ({
        commandId: 500 + i, sequence: 1, sentAt: '2026-12-06T15:00:00Z', accountId: 5, ticketNumber: i + 1, accountStatus: 'OPEN',
        tableNumber: 4, waiterName: 'Laura Gómez',
        items: [{ id: 900 + i, product: 'Bandeja', quantity: 1, unitPrice: 10000, note: null, status }],
      }));
    await page.route('**/api/v1/orders*', (r) => {
      const url = new URL(r.request().url());
      const status = url.searchParams.get('status');
      return r.fulfill(ok(ordersPage(status ? orders(12, status) : orders(45, 'PENDING'), url)));
    });
    await signInAs(page, 'ADMIN');
    await page.goto('/pedidos');
    await expect(page.getByTestId('ticket')).toHaveCount(20);
    await expect(page.getByTestId('od-total')).toHaveText('45 comandas');
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–40 de 45');
    await page.getByTestId('od-status').selectOption('DELIVERED');
    await page.getByTestId('od-apply').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–12 de 12');
  });

  test('Usuarios: 45 users page through with the same pager', async ({ page }) => {
    await mockApi(page, 'ADMIN');
    const users = Array.from({ length: 45 }, (_, i) => ({ id: 400 + i, username: `user${i + 1}`, fullName: `Usuario ${i + 1}`, role: 'WAITER', active: true }));
    await page.route('**/api/v1/users', (r) => (r.request().method() === 'GET' ? r.fulfill(ok(users)) : r.fallback()));
    await signInAs(page, 'ADMIN');
    await page.goto('/usuarios');
    await expect(page.getByTestId('user-row')).toHaveCount(20);
    await page.getByTestId('pager-size').selectOption('50');
    await expect(page.getByTestId('user-row')).toHaveCount(45);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–45 de 45');
    await expectNoHorizontalOverflow(page, 'usuarios paged');
  });
});
