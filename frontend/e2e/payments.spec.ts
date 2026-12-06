import { Page } from '@playwright/test';
import { Role, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, signInAs, snap, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/cobros'): Promise<void> {
  await mockApi(page, role);
  await signInAs(page, role);
  await page.goto(path);
}

async function chooseAccount(page: Page, table: number): Promise<void> {
  await page.getByTestId('pending-row').filter({ hasText: `Mesa ${table}` }).click();
  await expect(page.getByTestId('pay-total')).toBeVisible();
}

test.describe('cashier: payments', () => {
  test('/cobros lists the accounts to collect and fits the viewport', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await expect(page.getByRole('heading', { name: 'Cobros' })).toBeVisible();
    await expect(page.getByTestId('pending-row')).toHaveCount(3);
    await expect(page.getByTestId('pending-row').first()).toContainText('Mesa 9');
    await expect(page.getByTestId('pending-row').first()).toContainText('María Fernanda');
    await expectNoHorizontalOverflow(page, 'payments list');
    await expectTouchTargets(page, 'payments list');
    await snap(page, testInfo, 'payments-list');
  });

  test('list -> detail -> pay with two methods -> "Cuenta cerrada" -> back to the refreshed list', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await expect(page.getByTestId('pay-item')).toHaveCount(3);
    await expect(page.getByTestId('pay-item').nth(2)).toContainText('Cancelado');
    await expect(page.getByTestId('pay-total')).toContainText('45.000');
    await expect(page.getByTestId('undelivered-warning')).toHaveCount(0);
    await expect(page.getByTestId('submit-payment')).toBeDisabled();

    await page.getByTestId('add-line').click();
    await page.getByTestId('line-amount').nth(0).fill('20000');
    await page.getByTestId('add-line').click();
    await expect(page.getByTestId('line-amount').nth(1)).toHaveValue('25000');
    await expect(page.getByTestId('pay-remaining')).toContainText('Cuadra');
    await expectNoHorizontalOverflow(page, 'payments form');
    await expectTouchTargets(page, 'payments form');
    await snap(page, testInfo, 'payments-form');

    await page.getByTestId('submit-payment').click();
    const result = page.getByTestId('payment-result');
    await expect(result).toContainText('Cuenta cerrada');
    await expect(result).toContainText('La mesa 9 quedó libre');
    await expect(page.getByTestId('result-total')).toContainText('45.000');
    await expect(page.getByTestId('result-line')).toHaveCount(2);
    await expect(page.getByTestId('result-line').nth(0)).toContainText('Efectivo');
    await expect(page.getByTestId('result-line').nth(1)).toContainText('Nequi');
    await expectNoHorizontalOverflow(page, 'payments result');
    await expectTouchTargets(page, 'payments result');
    await snap(page, testInfo, 'payments-result');

    await page.getByTestId('result-done').click();
    await expect(page.getByTestId('pending-row')).toHaveCount(2);
    await expect(page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' })).toHaveCount(0);
  });

  test('the submit stays disabled while the lines do not sum the total', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await page.getByTestId('add-line').click();
    await page.getByTestId('line-amount').fill('44000');
    await expect(page.getByTestId('pay-remaining')).toContainText('Faltan');
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
    await page.getByTestId('line-amount').fill('45000');
    await expect(page.getByTestId('submit-payment')).toBeEnabled();
  });

  test('STALE_ACCOUNT reloads the detail, keeps the cashier on it and then the new total can be paid', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 11);
    await expect(page.getByTestId('pay-total')).toContainText('40.000');
    await page.getByTestId('add-line').click();
    await page.getByTestId('submit-payment').click();
    await expect(page.getByTestId('pay-error')).toContainText('La cuenta cambió');
    await expect(page.getByTestId('pay-total')).toContainText('45.000');
    await expect(page.getByTestId('pay-line')).toHaveCount(0);
    await page.getByTestId('add-line').click();
    await expect(page.getByTestId('line-amount')).toHaveValue('45000');
    await page.getByTestId('submit-payment').click();
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');
  });

  test('UNDELIVERED_ITEMS: warning before, clear message after, and the account stays open', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 10);
    await expect(page.getByTestId('undelivered-warning')).toBeVisible();
    await page.getByTestId('add-line').click();
    await page.getByTestId('submit-payment').click();
    await expect(page.getByTestId('pay-error')).toContainText('aún no se han entregado');
    await expect(page.getByTestId('pay-error')).toContainText('La cuenta sigue abierta');
    await expect(page.getByTestId('payment-result')).toHaveCount(0);
    await expect(page.getByTestId('submit-payment')).toBeEnabled();
    await expectNoHorizontalOverflow(page, 'payments error');
    await expectTouchTargets(page, 'payments error');
    await snap(page, testInfo, 'payments-undelivered');
    await page.getByTestId('back-to-list').click();
    await expect(page.getByTestId('pending-row')).toHaveCount(3);
  });

  for (const role of ['ADMIN', 'WAITER', 'KITCHEN'] as const) {
    test(`${role} neither sees "Cobros" nor reaches /cobros`, async ({ page }) => {
      await openAs(page, role, '/inicio');
      await expect(page.getByRole('link', { name: 'Cobros' })).toHaveCount(0);
      await page.goto('/cobros');
      await expect(page).not.toHaveURL(/\/cobros$/);
      await expect(page.getByTestId('pending-row')).toHaveCount(0);
    });
  }

  test('CASHIER sees "Cobros" in the navigation', async ({ page }) => {
    await openAs(page, 'CASHIER', '/inicio');
    await expect(page.getByRole('link', { name: 'Cobros' }).first()).toBeVisible();
  });
});

test.describe('cashier: payments without an open register', () => {
  test('CASH_CLOSED asks the administrator to open the register, has no link to /caja and keeps the account untouched', async ({ page }) => {
    await mockApi(page, 'CASHIER', { cashOpen: false });
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    await chooseAccount(page, 9);
    await page.getByTestId('add-line').click();
    await page.getByTestId('submit-payment').click();
    await expect(page.getByTestId('pay-error')).toContainText('No hay caja abierta: pide al administrador que la abra para poder cobrar.');
    await expect(page.getByTestId('payment-result')).toHaveCount(0);
    await expect(page.getByTestId('pay-total')).toContainText('45.000');
    await expect(page.getByTestId('submit-payment')).toBeEnabled();
    await expectNoHorizontalOverflow(page, 'payments cash closed');
    await expectTouchTargets(page, 'payments cash closed');
    await expect(page.getByTestId('open-cash-link')).toHaveCount(0);
    await expect(page.locator('a[href="/caja"]')).toHaveCount(0);
  });
});
