import { Page } from '@playwright/test';
import { Role, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, signInAs, snap, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/caja', cashOpen = false) {
  const cash = await mockApi(page, role, { cashOpen });
  await signInAs(page, role);
  await page.goto(path);
  return cash;
}

async function openRegister(page: Page, amount: string): Promise<void> {
  await page.getByTestId('opening-amount').fill(amount);
  await page.getByTestId('open-cash').click();
  await expect(page.getByTestId('sum-expected')).toBeVisible();
}

async function count(page: Page, quantities: Record<number, string>): Promise<void> {
  for (const [denomination, quantity] of Object.entries(quantities)) {
    await page.locator(`#qty-${denomination}`).fill(quantity);
  }
}

test.describe('cashier: cash register', () => {
  test('closed register: open form, 0 base warns, then open -> movement -> count -> close -> closed summary', async ({ page }, testInfo) => {
    const cash = await openAs(page, 'CASHIER');
    await expect(page.getByRole('heading', { name: 'Caja y arqueo' })).toBeVisible();
    await expect(page.getByTestId('closed-notice')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'cash closed');
    await expectTouchTargets(page, 'cash closed');
    await snap(page, testInfo, 'cash-closed');

    await page.getByTestId('opening-amount').fill('0');
    await expect(page.getByTestId('zero-warning')).toHaveText('La base inicial es 0');
    await openRegister(page, '100000');
    await expect(page.getByTestId('zero-warning')).toHaveCount(0);
    expect(cash.state.requests[0].body).toEqual({ openingAmount: 100000 });
    await expect(page.getByTestId('sum-opening')).toContainText('100.000');
    await expect(page.getByTestId('sum-expected')).toContainText('100.000');
    await expect(page.getByTestId('mv-empty')).toBeVisible();
    await expect(page.getByTestId('close-cash')).toBeDisabled();

    // Movements: an income and an expense, summary refreshed by the server's numbers.
    await page.getByTestId('mv-type').selectOption('IN');
    await page.getByTestId('mv-amount').fill('20000');
    await page.getByTestId('mv-reason').fill('Aporte del dueño');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(1);
    await page.getByTestId('mv-type').selectOption('OUT');
    await page.getByTestId('mv-amount').fill('5000');
    await page.getByTestId('mv-reason').fill('Hielo');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(2);
    await expect(page.getByTestId('sum-in')).toContainText('20.000');
    await expect(page.getByTestId('sum-out')).toContainText('5.000');
    await expect(page.getByTestId('sum-expected')).toContainText('115.000');
    await expectNoHorizontalOverflow(page, 'cash open');
    await expectTouchTargets(page, 'cash open');
    await snap(page, testInfo, 'cash-open');

    // Count: 115.000 expected; count 110.000 first (shortage), then fix to exact.
    await count(page, { 100000: '1', 5000: '2' });
    await expect(page.getByTestId('count-counted')).toContainText('110.000');
    await expect(page.getByTestId('count-result')).toHaveText('Faltante');
    await count(page, { 5000: '3' });
    await expect(page.getByTestId('count-result')).toHaveText('Exacto');
    await count(page, { 5000: '4' });
    await expect(page.getByTestId('count-result')).toHaveText('Sobrante');
    await count(page, { 5000: '3' });
    await page.getByTestId('count-observations').fill('Todo cuadra');
    await expectNoHorizontalOverflow(page, 'cash count');
    await expectTouchTargets(page, 'cash count');
    await snap(page, testInfo, 'cash-count');
    await page.getByTestId('save-count').click();
    await expect(page.getByTestId('close-cash')).toBeEnabled();
    expect(cash.state.requests.at(-1)?.body).toEqual({
      counts: [{ denomination: 100000, quantity: 1 }, { denomination: 5000, quantity: 3 }],
      observations: 'Todo cuadra',
    });

    // Close: confirmation shows expected, counted and difference.
    await page.getByTestId('close-cash').click();
    await expect(page.getByTestId('close-expected')).toContainText('115.000');
    await expect(page.getByTestId('close-counted')).toContainText('115.000');
    await expect(page.getByTestId('close-difference')).toContainText('Exacto');
    await expectNoHorizontalOverflow(page, 'cash close dialog');
    await expectTouchTargets(page, 'cash close dialog');
    await snap(page, testInfo, 'cash-close-dialog');
    await page.getByTestId('close-confirm').click();
    await expect(page.getByTestId('closed-summary')).toBeVisible();
    await expect(page.getByTestId('closed-expected')).toContainText('115.000');
    await expect(page.getByTestId('closed-counted')).toContainText('115.000');
    await expect(page.getByTestId('closed-result')).toHaveText('Exacto');
    await expect(page.getByTestId('open-cash')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'cash closed summary');
    await expectTouchTargets(page, 'cash closed summary');
    await snap(page, testInfo, 'cash-closed-summary');
  });

  test('movement validation and OUT_ABOVE_EXPECTED', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await openRegister(page, '10000');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('error-mv-amount')).toBeVisible();
    await expect(page.getByTestId('error-mv-reason')).toBeVisible();
    await page.getByTestId('mv-type').selectOption('OUT');
    await page.getByTestId('mv-amount').fill('999999');
    await page.getByTestId('mv-reason').fill('Pago grande');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-error')).toHaveText('La salida supera el efectivo esperado en caja.');
    await expect(page.getByTestId('mv-row')).toHaveCount(0);
  });

  test('closing without a count is disabled; a movement after the count makes it stale until re-saved', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await openRegister(page, '10000');
    await expect(page.getByTestId('close-cash')).toBeDisabled();
    await expect(page.getByTestId('close-hint')).toContainText('Guarda el conteo');
    await count(page, { 10000: '1' });
    await page.getByTestId('save-count').click();
    await expect(page.getByTestId('close-cash')).toBeEnabled();

    await page.getByTestId('mv-amount').fill('1000');
    await page.getByTestId('mv-reason').fill('Cambio');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('count-stale')).toHaveText('Hubo movimientos después del conteo: vuelve a guardarlo.');
    await expect(page.getByTestId('close-cash')).toBeDisabled();
    await count(page, { 1000: '1' });
    await page.getByTestId('save-count').click();
    await expect(page.getByTestId('count-stale')).toHaveCount(0);
    await expect(page.getByTestId('close-cash')).toBeEnabled();
  });

  test('a cash payment enters the open register and Cobros then works', async ({ page }) => {
    await openAs(page, 'CASHIER', '/caja');
    await openRegister(page, '10000');
    await page.goto('/cobros');
    await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
    await page.getByTestId('add-line').click();
    await page.getByTestId('submit-payment').click();
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');
    await page.goto('/caja');
    // Navigating reloads the page and the mock keeps its state: sales are 45.000.
    await expect(page.getByTestId('sum-sales')).toContainText('45.000');
    await expect(page.getByTestId('sum-expected')).toContainText('55.000');
  });

  for (const role of ['ADMIN', 'WAITER', 'KITCHEN'] as const) {
    test(`${role} neither sees "Caja" nor reaches /caja`, async ({ page }) => {
      await openAs(page, role, '/inicio');
      await expect(page.getByRole('link', { name: 'Caja', exact: true })).toHaveCount(0);
      await page.goto('/caja');
      await expect(page).not.toHaveURL(/\/caja$/);
      await expect(page.getByTestId('open-cash')).toHaveCount(0);
    });
  }

  test('CASHIER sees "Caja" in the navigation', async ({ page }) => {
    await openAs(page, 'CASHIER', '/inicio');
    await expect(page.getByRole('link', { name: 'Caja', exact: true }).first()).toBeVisible();
  });
});
