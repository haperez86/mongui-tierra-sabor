import { Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, signInAs, snap, test } from './fixtures';

const TOTAL = 640_000;

/** The account of the first card, with partial payments kept in memory. */
async function mockPartials(page: Page): Promise<void> {
  const payments: { id: number; amount: number; method: string }[] = [];
  const paid = () => payments.reduce((sum, p) => sum + p.amount, 0);
  const view = (p: (typeof payments)[number]) => ({
    id: p.id, at: '2026-12-06T15:00:00Z', cashier: 'Caja', amount: p.amount, balanceAfter: TOTAL - p.amount, status: 'ACTIVE',
    lines: [{ method: p.method, methodName: 'Efectivo', amount: p.amount }],
  });
  await page.route(/\/api\/v1\/accounts\/\d+(\/payments)?$/, async (route) => {
    const request = route.request();
    const id = Number(/accounts\/(\d+)/.exec(request.url())![1]);
    if (request.url().endsWith('/payments')) {
      if (request.method() === 'POST') {
        const line = request.postDataJSON().lines[0];
        payments.push({ id: payments.length + 1, amount: line.amount, method: line.method });
        return route.fulfill({
          status: 201,
          json: {
            paymentId: payments.length, accountId: id, accountStatus: 'PAYMENT_REQUESTED', amount: line.amount, balance: TOTAL - paid(),
            version: 1 + payments.length, paidAt: '2026-12-06T15:00:00Z',
            lines: [{ ...line, cashReceivedAmount: line.cashReceivedAmount, cashChange: (line.cashReceivedAmount ?? line.amount) - line.amount }],
          },
        });
      }
      return route.fulfill({ json: { accountId: id, total: TOTAL, paid: paid(), balance: TOTAL - paid(), version: 1, partialEnabled: true, payments: payments.map(view) } });
    }
    return route.fulfill({
      json: {
        id, ticketNumber: 12, table: { id: 3, number: 9 }, status: 'PAYMENT_REQUESTED', waiterId: 1, waiterName: 'María Fernanda',
        openedAt: '2026-12-06T14:00:00Z', version: 1 + payments.length, total: TOTAL, paid: paid(), balance: TOTAL - paid(), partialPaymentsEnabled: true,
        commands: [{ id: 1, sequence: 1, sentAt: '2026-12-06T14:05:00Z', items: [{ id: 1, product: 'Trucha', quantity: 16, unitPrice: 40_000, note: null, status: 'DELIVERED' }] }],
      },
    });
  });
}

test.describe('cashier: partial payments', () => {
  test('on a short screen total, paid and balance share one row', async ({ page }) => {
    await page.setViewportSize({ width: 1272, height: 541 });
    await mockApi(page, 'CASHIER');
    await mockPartials(page);
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
    await page.getByTestId('charge').click();
    const tops = await Promise.all(['sheet-total', 'sheet-paid', 'sheet-balance'].map(async (id) => (await page.getByTestId(id).boundingBox())!.y));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
    await expect(page.getByTestId('sheet-balance')).toBeInViewport({ ratio: 0.99 });
    // Each amount stays on one line.
    for (const id of ['sheet-total', 'sheet-paid', 'sheet-balance']) expect((await page.getByTestId(id).boundingBox())!.height).toBeLessThan(40);
  });

  test('registers a partial payment, stays on the account and shows the balance and the change', async ({ page }, testInfo) => {
    await mockApi(page, 'CASHIER');
    await mockPartials(page);
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
    await page.getByTestId('charge').click();
    await expect(page.getByTestId('sheet-balance')).toContainText('640.000');
    await expect(page.getByTestId('submit-payment')).toContainText('Cobrar todo');

    await page.getByTestId('toggle-abono').click();
    await expect(page.getByTestId('abono-amount')).toHaveValue('');
    await page.getByTestId('abono-amount').fill('$ 80.500');
    await page.getByTestId('method-CASH').click();
    await page.getByTestId('cash-received').fill('100000');
    await expectNoHorizontalOverflow(page, 'partial payment form');
    await expectTouchTargets(page, 'partial payment form');
    await snap(page, testInfo, 'partial-form');

    await page.getByTestId('submit-payment').click();
    await page.getByTestId('confirm-payment').click();
    await expect(page.getByTestId('abono-balance')).toContainText('559.500');
    await expect(page.getByTestId('abono-change')).toContainText('19.500');
    await expect(page.getByTestId('sheet-paid')).toContainText('80.500');
    await expect(page.getByTestId('abono-row')).toHaveCount(1);
    // The amount stays on one line.
    expect((await page.getByTestId('sheet-balance').boundingBox())!.height).toBeLessThan(50);
    await expectNoHorizontalOverflow(page, 'partial payment done');
    await expectTouchTargets(page, 'partial payment done');
    await snap(page, testInfo, 'partial-done');

    // On paper only the receipt shows, never a blank page.
    await page.route(/\/payments\/\d+$/, (route) => route.fulfill({
      json: { paymentId: 1, ticketNumber: 12, tableNumber: 9, total: 80_500, balanceAfter: 559_500, accountTotal: 640_000, paidBefore: 0, paidAt: '2026-12-06T15:00:00Z', lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 80_500 }] },
    }));
    await page.evaluate(() => { window.print = () => undefined; });
    await page.getByTestId('abono-print').click();
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('receipt-balance')).toBeVisible();
    await expect(page.getByTestId('receipt-account-total')).toContainText('640.000');
    await snap(page, testInfo, 'partial-print');
    await page.emulateMedia({ media: 'screen' });

    // Back on the account: the balance leads in the list and in the ticket, and "Cobrar" takes the whole width.
    await page.getByTestId('pay-close').click();
    await expect(page.getByTestId('pay-balance')).toContainText('559.500');
    const foot = (await page.locator('app-pay-ticket .foot').boundingBox())!;
    const charge = (await page.getByTestId('charge').boundingBox())!;
    expect(charge.width).toBeGreaterThan(foot.width - 40);
    await snap(page, testInfo, 'partial-ticket');
  });
});
