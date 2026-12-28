import { Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, mockApi, signInAs, snap, startPayment, test } from './fixtures';

/** The payment sheet on short and regular screens: what stays in view while a payment is split in many lines. */
const SIZES = [
  { width: 1366, height: 768 },
  { width: 1272, height: 541 },
  { width: 390, height: 844 },
];

async function openSheet(page: Page): Promise<void> {
  await mockApi(page, 'CASHIER');
  await signInAs(page, 'CASHIER');
  await page.goto('/cobros');
  await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
  await startPayment(page, 'NEQUI');
}

test.describe('cashier: payment sheet fits the screen', () => {
  for (const size of SIZES) {
    for (const count of [1, 4, 10]) {
      test(`${size.width}x${size.height} with ${count} line(s)`, async ({ page }, testInfo) => {
        await page.setViewportSize(size);
        await openSheet(page);
        for (let i = 1; i < count; i++) {
          await page.getByTestId('add-line').click();
          await page.getByTestId('add-method-NEQUI').click();
          // The new line takes the focus and is scrolled into view.
          await expect(page.getByTestId('line-amount').nth(i)).toBeFocused();
          await expect(page.getByTestId('line-amount').nth(i)).toBeInViewport({ ratio: 0.99 });
          await page.getByTestId('line-amount').nth(i).fill('1000');
        }
        await expect(page.getByTestId('submit-payment')).toBeInViewport({ ratio: 0.99 });
        await expect(page.getByTestId('sheet-total')).toBeInViewport({ ratio: 0.99 });
        await expectNoHorizontalOverflow(page, 'payment sheet');
        if (count > 1) {
          await expect(page.getByTestId('pay-sum')).toBeInViewport({ ratio: 0.99 });
          await expect(page.getByTestId('pay-remaining')).toBeInViewport({ ratio: 0.99 });
          // One whole line and part of the next one fit in the scrolling area.
          const body = (await page.locator('app-pay-sheet .body').boundingBox())!.height;
          const line = (await page.getByTestId('pay-line').nth(1).boundingBox())!.height;
          expect(body).toBeGreaterThanOrEqual(line + 40);
          // "Quitar" sits beside the fields, not in a row of its own.
          const amount = (await page.getByTestId('line-amount').nth(1).boundingBox())!;
          const remove = (await page.getByTestId('remove-line').nth(1).boundingBox())!;
          expect(Math.abs(remove.y + remove.height / 2 - (amount.y + amount.height / 2))).toBeLessThan(12);
        }
        await snap(page, testInfo, `sheet-${size.width}x${size.height}-${count}`);
      });
    }
  }
});
