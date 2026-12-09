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
    await expect(page.getByTestId('rp-method')).toHaveCount(2); // Tarjeta has no payments: listed apart, not as a zero bar
    await expect(page.getByTestId('rp-methods-unused')).toContainText('Tarjeta');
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
    await openAs(page, 'ADMIN', '/dashboard');
    await expect(page.getByRole('link', { name: 'Informes' }).first()).toBeVisible();
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    await openAs(page, 'CASHIER', '/informes');
    await expect(page).not.toHaveURL(/informes/);
    await expect(page.getByRole('link', { name: 'Informes' })).toHaveCount(0);
  });
});

test.describe('admin: real CSV downloads', () => {
  async function download(page: Page, testid: string): Promise<{ name: string; text: string; bytes: Buffer }> {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
    const path = await file.path();
    const bytes = (await import('node:fs')).readFileSync(path);
    return { name: file.suggestedFilename(), text: bytes.toString('utf-8'), bytes };
  }

  test('sales: follows the on-screen range, has BOM, headers and the totals of the report', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await page.getByTestId('rp-from').fill('2026-11-01');
    await page.getByTestId('rp-to').fill('2026-11-15');
    await page.getByTestId('rp-apply').click();
    await expect(page.getByTestId('rp-period')).toHaveText('Del 2026-11-01 al 2026-11-15');
    const { name, text, bytes } = await download(page, 'rp-dl-sales');
    expect(name).toBe('ventas_2026-11-01_a_2026-11-15.csv');
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM, so Excel reads the accents
    expect(text).toContain('01/11/2026');
    expect(text).toContain('15/11/2026');
    expect(text).toMatch(/Efectivo;2;60000|Efectivo;2;60\.000|Efectivo/);
    expect(text).toContain('Bandeja paisa');
    expect(text).toMatch(/100000|100\.000/);
    expect(text).toContain('\r\n');
  });

  test('inventory, inventory movements, cash history and cash movements download with a clear name and content', async ({ page }) => {
    await openAs(page, 'ADMIN');
    for (const [testid, prefix] of [
      ['rp-dl-inventory', 'inventario_'],
      ['rp-dl-inventory-movements', 'movimientos-inventario_'],
      ['rp-dl-cash-history', 'historial-caja_'],
      ['rp-dl-cash-movements', 'movimientos-caja_'],
    ] as const) {
      const { name, text } = await download(page, testid);
      expect(name.startsWith(prefix), `${testid}: ${name}`).toBe(true);
      expect(name.endsWith('.csv')).toBe(true);
      expect(text.split('\r\n').filter(Boolean).length, `${testid} has a header and data`).toBeGreaterThan(1);
      await expect(page.getByTestId('rp-dl-error')).toHaveCount(0);
    }
  });
});
