import { Page } from '@playwright/test';
import { confirmPayment, expect, expectNoHorizontalOverflow, expectTouchTargets, ledgerSeed, mockApi, signInAs, snap, startPayment, test } from './fixtures';

/** A cashier session: the mock answers "Mi actividad" for `cashierId` (what the server reads from the token) over a shared ledger. */
async function openAs(page: Page, cashierId: number, ledger = ledgerSeed()): Promise<ReturnType<typeof ledgerSeed>> {
  await mockApi(page, 'CASHIER', { ledger, cashierId });
  await signInAs(page, 'CASHIER');
  await page.goto('/cobros?tab=historial');
  await expect(page.getByTestId('my-activity')).toBeVisible();
  return ledger;
}

const dayAgo = (n: number): string => {
  const d = new Date(Date.now() - n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test.describe('cashier: Mi actividad', () => {
  test('shows only my payments: applied total, count, average and the method breakdown', async ({ page }, testInfo) => {
    await openAs(page, 1);
    await expect(page.getByTestId('ma-count')).toHaveText('3');
    await expect(page.getByTestId('ma-total')).toContainText('100.000'); // 39.500 + 50.000 + 10.500, never the 100.000 handed over
    await expect(page.getByTestId('ma-average')).toContainText('33.333');
    await expect(page.getByTestId('ma-method')).toHaveCount(2);
    await expect(page.getByTestId('ma-method').filter({ hasText: 'Efectivo' })).toContainText('70.000');
    await expect(page.getByTestId('ma-method').filter({ hasText: 'Nequi' })).toContainText('30.000');
    await expect(page.getByTestId('ma-row')).toHaveCount(3);
    const text = await page.getByTestId('my-activity').innerText();
    expect(text).not.toContain('DV-OTRO-1'); // the other cashier's reference
    expect(text).not.toContain('88.000');
    await expectNoHorizontalOverflow(page, 'my activity');
    await expectTouchTargets(page, 'my activity');
    await snap(page, testInfo, 'my-activity');
  });

  test('the other cashier sees only their own payments', async ({ page }) => {
    await openAs(page, 2);
    await expect(page.getByTestId('ma-count')).toHaveText('2');
    await expect(page.getByTestId('ma-total')).toContainText('103.000');
    const text = await page.getByTestId('my-activity').innerText();
    expect(text).toContain('DV-OTRO-1');
    expect(text).not.toContain('NQ-4471');
  });

  test('a combined payment is one row with its references; received cash and change appear only when stored', async ({ page }) => {
    await openAs(page, 1);
    const rows = page.getByTestId('ma-row');
    const combined = rows.filter({ hasText: 'Ticket 302' });
    await expect(combined).toHaveCount(1);
    await expect(combined.getByTestId('ma-line')).toHaveCount(2);
    await expect(combined).toContainText('Ref. NQ-4471');
    await expect(combined.getByTestId('ma-row-total')).toContainText('50.000');
    const cash = rows.filter({ hasText: 'Ticket 301' });
    await expect(cash.getByTestId('ma-cash')).toContainText('Recibido');
    await expect(cash.getByTestId('ma-cash')).toContainText('100.000');
    await expect(cash.getByTestId('ma-cash')).toContainText('60.500');
    await expect(cash.getByTestId('ma-row-total')).toContainText('39.500');
    await expect(rows.filter({ hasText: 'Ticket 303' }).getByTestId('ma-cash')).toHaveCount(0); // historical: no invented data
  });

  test('a manipulated URL cannot reach another cashier: the identity comes from the session', async ({ page }) => {
    await openAs(page, 1);
    const body = await page.evaluate(async () => {
      const r = await fetch('/api/v1/cashier/me/payments?cashierId=2&size=50');
      return (await r.json()) as { totalElements: number; content: { ticketNumber: number }[] };
    });
    expect(body.totalElements).toBe(3);
    expect(body.content.map((p) => p.ticketNumber).sort()).toEqual([301, 302, 303]);
  });

  test('date filters: today by default, and an older range shows the older payment', async ({ page }) => {
    await openAs(page, 1);
    await expect(page.getByTestId('ma-row')).toHaveCount(3);
    await page.getByTestId('ma-from').fill(dayAgo(6));
    await page.getByTestId('ma-to').fill(dayAgo(4));
    await page.getByTestId('ma-apply').click();
    await expect(page.getByTestId('ma-row')).toHaveCount(1);
    await expect(page.getByTestId('ma-row')).toContainText('Ticket 290');
    await expect(page.getByTestId('ma-count')).toHaveText('1');
    await expect(page.getByTestId('ma-total')).toContainText('22.000');
    await page.getByTestId('ma-from').fill(dayAgo(1));
    await page.getByTestId('ma-to').fill(dayAgo(1));
    await page.getByTestId('ma-apply').click();
    await expect(page.getByTestId('ma-empty')).toContainText('No registraste cobros en este rango');
    await expect(page.getByTestId('ma-total')).toContainText('0');
  });

  test('an inverted range is rejected on the screen', async ({ page }) => {
    await openAs(page, 1);
    await page.getByTestId('ma-from').fill(dayAgo(0));
    await page.getByTestId('ma-to').fill(dayAgo(3));
    await page.getByTestId('ma-apply').click();
    await expect(page.getByTestId('ma-form-error')).toBeVisible();
  });

  test('paginates on the server: 25 payments, 10 per page', async ({ page }) => {
    const ledger = ledgerSeed();
    for (let i = 0; i < 22; i++) {
      ledger.entries.push({ cashierId: 1, paymentId: 1000 + i, accountId: 500 + i, ticketNumber: 400 + i, tableNumber: 1, total: 1000, paidAt: new Date(Date.now() - (60 + i) * 60_000).toISOString(), lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 1000 }] });
    }
    await openAs(page, 1, ledger);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–20 de 25');
    await page.getByTestId('pager-size').selectOption('10');
    await expect(page.getByTestId('ma-row')).toHaveCount(10);
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 11–20 de 25');
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('ma-row')).toHaveCount(5);
    await expect(page.getByTestId('pager-next')).toBeDisabled();
    await expect(page.getByTestId('ma-count')).toHaveText('25'); // the indicators cover the whole range, not the page
  });

  test('Comprobante opens the receipt of that payment with its references', async ({ page }) => {
    await openAs(page, 1);
    await page.getByTestId('ma-row').filter({ hasText: 'Ticket 302' }).getByTestId('ma-receipt').click();
    const view = page.getByTestId('ma-receipt-view');
    await expect(view).toContainText('Ticket 302');
    await expect(view).toContainText('NQ-4471');
    await expect(page.getByTestId('ma-receipt-total')).toContainText('50.000');
    await page.getByTestId('ma-receipt-close').click();
    await expect(view).toHaveCount(0);
  });

  test('a receipt of another cashier is a 404, and my own is readable (ownership is decided by the server)', async ({ page }) => {
    await openAs(page, 1);
    const status = await page.evaluate(async () => {
      const get = async (id: number) => (await fetch(`/api/v1/accounts/${id}/payment`)).status;
      return { mine: await get(401), other: await get(404), unpaid: await get(999) };
    });
    expect(status).toEqual({ mine: 200, other: 404, unpaid: 404 });
  });

  test('the pending queue stays the main function and is separate from my activity', async ({ page }) => {
    await mockApi(page, 'CASHIER');
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    // The queue is the first tab and the one that opens by default; the activity is not mixed with it.
    await expect(page.getByRole('tab').first()).toHaveAttribute('data-testid', 'tab-pending');
    await expect(page.getByTestId('tab-pending')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('pending-row')).toHaveCount(3);
    await expect(page.getByTestId('pending-row').first()).toContainText('Mesa 9');
    await expect(page.getByTestId('my-activity')).toHaveCount(0);
    await page.getByTestId('tab-history').click();
    await expect(page.getByTestId('my-activity')).toBeVisible();
    await expect(page.getByTestId('pending-row')).toHaveCount(0);
  });

  test('a payment made now shows up in my activity when I come back to the list', async ({ page }) => {
    await openAs(page, 1);
    await expect(page.getByTestId('ma-count')).toHaveText('3');
    await page.getByTestId('tab-pending').click();
    await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
    await startPayment(page);
    await page.getByTestId('cash-received').fill('50000');
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toBeVisible();
    await page.getByTestId('result-done').click();
    await page.getByTestId('tab-history').click();
    await expect(page.getByTestId('ma-count')).toHaveText('4');
    await expect(page.getByTestId('ma-total')).toContainText('145.000');
    await expect(page.getByTestId('ma-row').first()).toContainText('Mesa 9');
    await expect(page.getByTestId('ma-row').first().getByTestId('ma-cash')).toContainText('Cambio');
  });

  test('a load error offers Reintentar', async ({ page }) => {
    await mockApi(page, 'CASHIER');
    await signInAs(page, 'CASHIER');
    await page.route('**/api/v1/cashier/me/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":500,"detail":"x"}' }));
    await page.goto('/cobros?tab=historial');
    await expect(page.getByTestId('ma-error')).toBeVisible();
    await page.unroute('**/api/v1/cashier/me/**');
    await page.getByTestId('ma-retry').click();
    await expect(page.getByTestId('ma-count')).toHaveText('3');
  });

  test('other roles do not see it and the endpoint answers 403', async ({ page }) => {
    await mockApi(page, 'WAITER');
    await signInAs(page, 'WAITER');
    await page.goto('/mesas');
    const status = await page.evaluate(async () => (await fetch('/api/v1/cashier/me/summary')).status);
    expect(status).toBe(403);
  });
});
