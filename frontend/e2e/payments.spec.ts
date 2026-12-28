import { Page } from '@playwright/test';
import { Role, confirmPayment, expect, expectNoHorizontalOverflow, expectTouchTargets, isDesktop, mockApi, signInAs, snap, startPayment, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/cobros'): Promise<void> {
  await mockApi(page, role);
  await signInAs(page, role);
  await page.goto(path);
}

async function chooseAccount(page: Page, table: number): Promise<void> {
  await page.getByTestId('pending-row').filter({ hasText: `Mesa ${table}` }).click();
  await expect(page.getByTestId('pay-total')).toBeVisible();
}

/** Another line of the split, choosing its method. */
async function addLine(page: Page, method: string): Promise<void> {
  await page.getByTestId('add-line').click();
  await page.getByTestId(`add-method-${method}`).click();
}

test.describe('cashier: payments', () => {
  test('/cobros lists the accounts to collect and fits the viewport', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await expect(page.getByTestId('page-title')).toHaveText('Cobros');
    await expect(page.getByTestId('page-title')).toBeVisible();
    await expect(page.getByTestId('tab-pending')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('open-count')).toHaveText('3');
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
    // The cancelled dish is not a line of the ticket any more: it is only mentioned.
    await expect(page.getByTestId('pay-item')).toHaveCount(2);
    await expect(page.getByTestId('cancelled-note')).toContainText('1 producto cancelado, no se cobra');
    await expect(page.getByTestId('pay-total')).toContainText('45.000');
    await expect(page.getByTestId('undelivered-warning')).toHaveCount(0);
    await page.getByTestId('charge').click();
    await expect(page.getByTestId('sheet-total')).toContainText('45.000');
    await expect(page.getByTestId('submit-payment')).toBeDisabled();

    await page.getByTestId('method-CASH').click();
    await addLine(page, 'NEQUI');
    await page.getByTestId('line-amount').nth(0).fill('20000');
    // Back to one method it takes the whole total again; splitting makes the first line automatic.
    await page.getByTestId('remove-line').nth(1).click();
    await addLine(page, 'NEQUI');
    await page.getByTestId('line-amount').nth(1).fill('25000');
    await expect(page.getByTestId('line-amount').nth(0)).toHaveValue('20000');
    await expect(page.getByTestId('submit-payment')).toBeDisabled(); // Nequi asks for its reference
    await page.getByTestId('line-reference').fill('NQ123456');
    await expect(page.getByTestId('pay-remaining')).toContainText('Cuadra');
    await expectNoHorizontalOverflow(page, 'payments form');
    await expectTouchTargets(page, 'payments form');
    await snap(page, testInfo, 'payments-form');

    await page.getByTestId('submit-payment').click();
    await expect(page.getByTestId('confirm-panel')).toContainText('45.000');
    await expect(page.getByTestId('payment-result')).toHaveCount(0); // nothing is registered before confirming
    await page.getByTestId('confirm-payment').click();
    const result = page.getByTestId('payment-result');
    await expect(result).toContainText('Cuenta cerrada');
    await expect(result).toContainText('La mesa 9 quedó libre');
    await expect(page.getByTestId('result-total')).toContainText('45.000');
    await expect(page.getByTestId('result-line')).toHaveCount(2);
    await expect(page.getByTestId('result-line').nth(0)).toContainText('Efectivo');
    await expect(page.getByTestId('result-line').nth(1)).toContainText('Nequi');
    await expect(page.getByTestId('result-line').nth(1)).toContainText('Referencia: NQ123456');
    await expectNoHorizontalOverflow(page, 'payments result');
    await expectTouchTargets(page, 'payments result');
    await snap(page, testInfo, 'payments-result');

    await page.getByTestId('result-done').click();
    await expect(page.getByTestId('pending-row')).toHaveCount(2);
    await expect(page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' })).toHaveCount(0);
  });

  test('NEQUI full charge: the reference is required, then it shows on the result and on the saved receipt', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page, 'NEQUI');
    await expect(page.getByTestId('line-reference')).toBeVisible();
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
    await expectNoHorizontalOverflow(page, 'payments reference field');
    await expectTouchTargets(page, 'payments reference field');
    await snap(page, testInfo, 'payments-reference');
    await page.getByTestId('line-reference').fill('NQ123456');
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');
    await expect(page.getByTestId('result-reference')).toHaveText('Referencia: NQ123456');
    await expect(page.getByTestId('receipt-reference')).toHaveCount(1);
  });

  test('combined NEQUI + DAVIPLATA + CASH: each line keeps its own reference and cash has none', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page, 'NEQUI');
    await addLine(page, 'DAVIPLATA');
    await page.getByTestId('line-amount').nth(0).fill('20000');
    await page.getByTestId('line-method').nth(1).selectOption('DAVIPLATA');
    await page.getByTestId('line-amount').nth(1).fill('15000');
    await addLine(page, 'CASH');
    await expect(page.getByTestId('line-method').nth(2)).toHaveValue('CASH');
    await expect(page.getByTestId('line-amount').nth(2)).toHaveValue('10000');
    await expect(page.getByTestId('line-reference')).toHaveCount(2);
    await page.getByTestId('line-reference').nth(0).fill('NQ123456');
    await page.getByTestId('line-reference').nth(1).fill('DV987654');
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');
    await expect(page.getByTestId('result-reference')).toHaveText(['Referencia: NQ123456', 'Referencia: DV987654']);
    const lines = page.getByTestId('receipt-line');
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toContainText('NQ123456');
    await expect(lines.nth(1)).toContainText('DV987654');
    await expect(lines.nth(2)).not.toContainText('Referencia');
  });

  test('four payers, three by Nequi: every line has its method picker in view and keeps its own reference', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page, 'NEQUI');
    for (const method of ['NEQUI', 'NEQUI', 'CASH']) {
      await page.getByTestId('add-line').click();
      await expect(page.getByTestId('add-methods')).toBeInViewport({ ratio: 0.99 });
      await page.getByTestId(`add-method-${method}`).click();
    }
    for (const [index, amount] of ['10000', '10000', '10000'].entries()) await page.getByTestId('line-amount').nth(index + 1).fill(amount);
    await expect(page.getByTestId('line-amount').nth(0)).toHaveValue('15000');
    for (const [index, reference] of ['A1', 'B2', 'C3'].entries()) await page.getByTestId('line-reference').nth(index).fill(reference);
    await expect(page.getByTestId('pay-remaining')).toContainText('Cuadra');
    await expectNoHorizontalOverflow(page, 'repeated methods');
    await expectTouchTargets(page, 'repeated methods');
    await snap(page, testInfo, 'payments-repeated-methods');
  });

  test('switching a line to another method does not carry its reference over', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page, 'NEQUI');
    await page.getByTestId('line-reference').fill('NQ123456');
    await page.getByTestId('method-DAVIPLATA').click();
    await expect(page.getByTestId('line-reference')).toHaveValue('');
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
    // The same rule for a line of a split payment, where the method is a list.
    await page.getByTestId('line-reference').fill('DV987654');
    await addLine(page, 'CASH');
    await page.getByTestId('line-method').nth(0).selectOption('NEQUI');
    await expect(page.getByTestId('line-reference').nth(0)).toHaveValue('');
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
  });

  test('the receipt is printable: 80 mm ticket with brand, account, table, each line and total; no fiscal data', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page, 'NEQUI');
    await page.getByTestId('line-reference').fill('NQ123456');
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');
    await expect(page.getByTestId('print-receipt')).toBeVisible();
    await expectTouchTargets(page, 'payments print button');
    await expectNoHorizontalOverflow(page, 'payments result with receipt');
    // On screen the ticket is hidden; in print it is the only thing shown.
    await expect(page.getByTestId('payment-receipt')).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    const receipt = page.getByTestId('payment-receipt');
    await expect(receipt).toBeVisible();
    await expect(page.getByTestId('payment-result')).toBeHidden();
    await expect(receipt).toContainText('COMPROBANTE DE PAGO');
    await expect(page.getByTestId('receipt-account')).toHaveText('Cuenta 51');
    await expect(page.getByTestId('receipt-table')).toHaveText('Mesa 9');
    await expect(page.getByTestId('receipt-line')).toContainText(['NEQUI']);
    await expect(page.getByTestId('receipt-reference')).toHaveText('Referencia: NQ123456');
    await expect(page.getByTestId('receipt-total')).toContainText('45.000');
    expect((await receipt.boundingBox())?.width ?? 0).toBeLessThanOrEqual(72 / 25.4 * 96 + 1); // 72 mm at 96 dpi
    await expect(receipt).not.toContainText(/\b(NIT|IVA|RUT|Resoluci[oó]n)\b/);
    await snap(page, testInfo, 'payments-receipt-print');
    await page.emulateMedia({ media: 'screen' });
  });

  test('cash received above the account: applied stays the total, change is shown on the result and saved in the receipt', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page);
    await expect(page.getByTestId('quick-cash').first()).toHaveText(/Exacto \$\s?45\.000/);
    await page.getByTestId('cash-received').fill('100000');
    await expect(page.getByTestId('pay-change')).toContainText('55.000');
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toBeVisible();
    await expect(page.getByTestId('result-total')).toContainText('45.000'); // the sale is the applied value, not 100.000
    await expect(page.getByTestId('result-applied')).toContainText('45.000');
    await expect(page.getByTestId('result-received')).toContainText('100.000');
    await expect(page.getByTestId('result-change')).toContainText('55.000');
    // The printable receipt (re-read from what was saved) itemises applied, received and change.
    await expect(page.getByTestId('receipt-line')).toContainText('Valor: $ 45.000');
    await expect(page.getByTestId('receipt-received')).toHaveText(/Efectivo recibido: \$\s?100\.000/);
    await expect(page.getByTestId('receipt-change')).toHaveText(/Cambio: \$\s?55\.000/);
    await expect(page.getByTestId('receipt-total')).toContainText('45.000');
  });

  test('cash received below the applied value blocks the payment and says how much is missing', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page);
    await page.getByTestId('cash-received').fill('40000');
    await expect(page.getByTestId('pay-change-short')).toContainText('5.000');
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
  });

  test('the submit stays disabled while the lines do not sum the total', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 9);
    await startPayment(page);
    await addLine(page, 'NEQUI');
    await page.getByTestId('line-reference').fill('NQ123456');
    await page.getByTestId('line-amount').nth(0).fill('20000');
    await page.getByTestId('line-amount').nth(1).fill('24000');
    await expect(page.getByTestId('pay-remaining')).toContainText('Faltan');
    await expect(page.getByTestId('pay-remaining')).toContainText('1.000');
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
    await page.getByTestId('line-amount').nth(1).fill('25000');
    await expect(page.getByTestId('submit-payment')).toBeEnabled();
  });

  test('STALE_ACCOUNT reloads the detail, keeps the cashier on it and then the new total can be paid', async ({ page }) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 11);
    await expect(page.getByTestId('pay-total')).toContainText('40.000');
    await startPayment(page);
    await confirmPayment(page);
    await expect(page.getByTestId('pay-error')).toContainText('La cuenta cambió');
    await expect(page.getByTestId('sheet-total')).toContainText('45.000');
    await expect(page.getByTestId('pay-total')).toContainText('45.000');
    await expect(page.getByTestId('pay-line')).toHaveCount(0);
    await expect(page.getByTestId('method-CASH')).toHaveAttribute('aria-pressed', 'false'); // the payment starts over
    await expect(page.getByTestId('submit-payment')).toBeDisabled();
    await page.getByTestId('method-CASH').click();
    await expect(page.getByTestId('quick-cash').first()).toHaveText(/Exacto \$\s?45\.000/);
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');
  });

  test('UNDELIVERED_ITEMS: warning before, clear message after, and the account stays open', async ({ page }, testInfo) => {
    await openAs(page, 'CASHIER');
    await chooseAccount(page, 10);
    await expect(page.getByTestId('undelivered-warning')).toBeVisible();
    await startPayment(page);
    await confirmPayment(page);
    await expect(page.getByTestId('pay-error')).toContainText('aún no se han entregado');
    await expect(page.getByTestId('pay-error')).toContainText('La cuenta sigue abierta');
    await expect(page.getByTestId('payment-result')).toHaveCount(0);
    await expect(page.getByTestId('submit-payment')).toBeEnabled();
    await expectNoHorizontalOverflow(page, 'payments error');
    await expectTouchTargets(page, 'payments error');
    await snap(page, testInfo, 'payments-undelivered');
    await page.getByTestId('pay-close').click();
    // On desktop the list stays beside the ticket, so there is nothing to go back from.
    if (!isDesktop(page)) await page.getByTestId('back-to-list').click();
    await expect(page.getByTestId('pending-row').first()).toBeVisible();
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
    await startPayment(page);
    await confirmPayment(page);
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

test.describe('cashier: the shift of a previous business day was not closed', () => {
  test('CASH_CLOSE_REQUIRED keeps the account and what was typed; after a new shift the same payment goes through', async ({ page }, testInfo) => {
    const cash = await mockApi(page, 'CASHIER');
    cash.state.closeRequired = true;
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    await chooseAccount(page, 9);
    await page.getByTestId('charge').click();
    await page.getByTestId('method-CASH').click();
    await addLine(page, 'NEQUI');
    await page.getByTestId('line-amount').nth(0).fill('20000');
    await page.getByTestId('line-amount').nth(1).fill('25000');
    await page.getByTestId('line-reference').fill('NQ123456');
    await page.getByTestId('cash-received').fill('50000');
    const keys: (string | undefined)[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/payment')) keys.push(r.headers()['idempotency-key']);
    });
    await page.getByTestId('submit-payment').click();
    await page.getByTestId('confirm-payment').click();
    await expect(page.getByTestId('pay-error')).toContainText('La caja anterior no se ha cerrado: pide al administrador que la cierre y abra un nuevo turno.');
    await expect(page.getByTestId('pay-error')).toBeInViewport({ ratio: 0.99 }); // also with a long, scrolled split payment
    await expect(page.getByTestId('payment-result')).toHaveCount(0);
    await expect(page.getByTestId('sheet-total')).toContainText('45.000');
    await expect(page.getByTestId('line-amount').nth(0)).toHaveValue('20000');
    await expect(page.getByTestId('line-amount').nth(1)).toHaveValue('25000');
    await expect(page.getByTestId('line-reference')).toHaveValue('NQ123456');
    await expect(page.getByTestId('cash-received')).toHaveValue('50000');
    await expect(page.locator('a[href="/caja"], a[href="/arqueo"]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'payments close required');
    await expectTouchTargets(page, 'payments close required');
    await snap(page, testInfo, 'payments-close-required');

    cash.state.closeRequired = false; // the administrator closed it and opened a new one
    await page.getByTestId('submit-payment').click();
    await page.getByTestId('confirm-payment').click();
    await expect(page.getByTestId('payment-result')).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });
});
