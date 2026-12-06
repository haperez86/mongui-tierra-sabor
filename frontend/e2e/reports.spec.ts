import { Page } from '@playwright/test';
import { Role, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, signInAs, snap, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/informes') {
  await mockApi(page, role);
  await signInAs(page, role);
  await page.goto(path);
}

test.describe('admin: reports', () => {
  test('shows sales, payment methods, top products and kitchen times without overflow', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN');
    await expect(page.getByRole('heading', { name: 'Informes' })).toBeVisible();
    await expect(page.getByTestId('rp-collected')).toContainText('100.000');
    await expect(page.getByTestId('rp-accounts')).toHaveText('3');
    await expect(page.getByTestId('rp-method')).toHaveCount(3);
    await expect(page.getByTestId('rp-product')).toContainText('Bandeja paisa');
    await expect(page.getByTestId('rp-kitchen-avg')).toHaveText('12.3 min');
    await expectNoHorizontalOverflow(page, 'reports');
    await expectTouchTargets(page, 'reports');
    await snap(page, testInfo, 'reports');
  });

  test('a free range is sent as from/to and replaces the month', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await page.getByTestId('rp-from').fill('2026-11-01');
    await page.getByTestId('rp-to').fill('2026-11-15');
    const request = page.waitForRequest((r) => r.url().includes('/reports/sales') && r.url().includes('from='));
    await page.getByTestId('rp-apply').click();
    const url = new URL((await request).url());
    expect(url.searchParams.get('from')).toBe('2026-11-01');
    expect(url.searchParams.get('to')).toBe('2026-11-15');
    expect(url.searchParams.has('month')).toBe(false);
    await expect(page.getByTestId('rp-period')).toHaveText('Del 2026-11-01 al 2026-11-15');
  });

  test('an incomplete range is rejected on the screen', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await page.getByTestId('rp-from').fill('2026-11-01');
    await page.getByTestId('rp-apply').click();
    await expect(page.getByTestId('rp-form-error')).toBeVisible();
  });

  test('the nav shows Informes only to the admin, and other roles cannot open the route', async ({ page }) => {
    await openAs(page, 'ADMIN', '/inicio');
    await expect(page.getByRole('link', { name: 'Informes' }).first()).toBeVisible();
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    await openAs(page, 'CASHIER', '/informes');
    await expect(page).not.toHaveURL(/informes/);
    await expect(page.getByRole('link', { name: 'Informes' })).toHaveCount(0);
  });
});
