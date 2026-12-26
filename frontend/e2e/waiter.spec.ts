import { Page } from '@playwright/test';
import {
  expect,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  isDesktop,
  mockApi,
  signInAs,
  snap,
  test,
} from './fixtures';

async function openAs(page: Page, path: string): Promise<void> {
  await mockApi(page, 'WAITER');
  await signInAs(page, 'WAITER');
  await page.goto(path);
}

test.describe('waiter: accounts, order and ready alerts', () => {
  test('/cuentas lists the account and fits the viewport', async ({ page }, testInfo) => {
    await openAs(page, '/cuentas');
    await expect(page.getByTestId('account-row')).toHaveCount(1);
    await expect(page.getByTestId('account-row')).toContainText('Mesa 4');
    await expectNoHorizontalOverflow(page, 'accounts list');
    await expectTouchTargets(page, 'accounts list');
    await snap(page, testInfo, 'waiter-accounts');
  });

  test('"¡Pedido listo!" banner stays until "Entendido", on any screen', async ({ page }, testInfo) => {
    await openAs(page, '/cuentas');
    const banner = page.getByTestId('ready-alert');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('¡Pedido listo!');
    await expect(banner).toContainText('Mesa 4');
    await expect(banner).toContainText('Observación: sin sal y con la salsa aparte, por favor');
    await expectNoHorizontalOverflow(page, 'banner');
    await expectTouchTargets(page, 'banner');
    await snap(page, testInfo, 'waiter-banner');
    await page.goto('/mesas');
    await expect(page.getByTestId('ready-alert')).toBeVisible();
    await page.getByTestId('alert-dismiss').click();
    await expect(page.getByTestId('ready-alert')).toHaveCount(0);
  });

  test('"Listos" shows the dish and "Entregado" removes it', async ({ page }, testInfo) => {
    await openAs(page, '/listos');
    await expect(page.getByTestId('ready-item')).toHaveCount(1);
    await expectNoHorizontalOverflow(page, 'ready');
    await expectTouchTargets(page, 'ready');
    await snap(page, testInfo, 'waiter-ready');
    if (isDesktop(page)) {
      await expect(page.getByTestId('ready-badge')).toHaveText('1');
    }
    await page.getByTestId('deliver').click();
    await expect(page.getByTestId('ready-empty')).toBeVisible();
  });

  test('account detail: states, deliver, request close with confirmation and reopen', async ({ page }, testInfo) => {
    await openAs(page, '/cuentas/5');
    await expect(page.getByTestId('account-item')).toHaveCount(2);
    await expect(page.getByTestId('item-status').first()).toHaveText('Listo');
    await expectNoHorizontalOverflow(page, 'account detail');
    await expectTouchTargets(page, 'account detail');
    await snap(page, testInfo, 'waiter-account');
    await page.getByTestId('request-close').click();
    await page.getByTestId('confirm-close').click();
    await expect(page.getByTestId('account-status')).toHaveText('Cierre solicitado');
    await expect(page.getByTestId('add-items')).toHaveCount(0);
    await page.getByTestId('reopen').click();
    await expect(page.getByTestId('account-status')).toHaveText('Abierta');
  });

  test('add dishes: menu, cart with note, send, and the command appears on the account', async ({ page }, testInfo) => {
    await openAs(page, '/cuentas/5');
    await page.getByTestId('add-items').click();
    await expect(page.getByTestId('add-product').first()).toBeVisible();
    await page.getByTestId('add-product').first().click();
    await page.getByTestId('add-product').first().click();
    await expect(page.getByTestId('line-quantity')).toHaveText('2');
    // Below desktop the order is a collapsed summary with the portions; its lines open on tap.
    if (!isDesktop(page)) {
      await expect(page.getByTestId('cart-summary')).toContainText('2 porciones');
      await page.getByTestId('cart-toggle').click();
    }
    await page.getByTestId('line-note').fill('sin cebolla');
    await expectNoHorizontalOverflow(page, 'order dialog');
    await expectTouchTargets(page, 'order dialog');
    await snap(page, testInfo, 'waiter-order', false);
    await page.getByTestId('send-command').click();
    await expect(page.getByTestId('command')).toHaveCount(2);
    await expect(page.getByTestId('command').nth(1)).toContainText('sin cebolla');
  });

  test('without connection the command is not sent and the cart is kept (FA-04)', async ({ page, context }) => {
    await openAs(page, '/cuentas/5');
    await page.getByTestId('add-items').click();
    await page.getByTestId('add-product').first().click();
    await context.setOffline(true);
    await expect(page.getByTestId('offline-notice')).toBeVisible();
    await expect(page.getByTestId('send-command')).toBeDisabled();
    await context.setOffline(false);
    await expect(page.getByTestId('send-command')).toBeEnabled();
    await expect(page.getByTestId('cart-line')).toHaveCount(1);
  });

  test('a waiter identifies a table and opens its account', async ({ page }) => {
    await openAs(page, '/mesas');
    await page.getByTestId('table-tile').nth(1).click();
    await page.getByTestId('identify-number').fill('2');
    await page.getByTestId('identify-pin').fill('1274');
    await page.getByTestId('identify-submit').click();
    await page.getByTestId('open-account').click();
    await expect(page).toHaveURL(/\/cuentas\/\d+$/);
    await expect(page.getByTestId('no-commands')).toBeVisible();
  });
});

test.describe('waiter: kitchen ticket (E9-2)', () => {
  test('print view: only the 80 mm ticket, no navigation or app elements', async ({ page, browserName }, testInfo) => {
    await openAs(page, '/cuentas/5');
    await page.evaluate(() => {
      (window as unknown as { print: () => void }).print = () => undefined;
    });
    await page.getByTestId('print-command').first().click();
    await page.emulateMedia({ media: 'print' });

    for (const hidden of ['.topbar', '.sidebar', '[data-testid="bottom-nav"]', '.back', '[data-testid="account-item"]']) {
      await expect(page.locator(hidden).first(), `${hidden} is not printed`).toBeHidden();
    }
    const ticket = page.getByTestId('command-ticket').first();
    await expect(ticket).toBeVisible();
    await expect(page.getByTestId('ticket-title').first()).toHaveText('COMANDA 1');
    await expect(page.getByTestId('ticket-table').first()).toContainText('MESA');
    await expect(page.getByTestId('ticket-item').first()).toContainText('x');
    const widthMm = ((await ticket.boundingBox())!.width / 96) * 25.4;
    expect(widthMm, 'ticket is at most 80 mm wide').toBeLessThanOrEqual(80);
    expect(widthMm).toBeGreaterThan(60);

    if (browserName === 'chromium') {
      const pdf = await page.pdf({ preferCSSPageSize: true });
      const text = pdf.toString('latin1');
      expect(text, '80 mm wide page (about 227 pt)').toContain('MediaBox [0 0 227.');
      await testInfo.attach('comanda-80mm.pdf', { body: pdf, contentType: 'application/pdf' });
    }
    await snap(page, testInfo, 'command-ticket-print');
  });
});
