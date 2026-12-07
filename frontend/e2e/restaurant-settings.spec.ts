import { Browser, Page } from '@playwright/test';
import { MockRestaurant, Role, TINY_PNG, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, restaurantSeed, signInAs, snap, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/configuracion', restaurant: MockRestaurant = restaurantSeed()): Promise<MockRestaurant> {
  await mockApi(page, role, { restaurant });
  await signInAs(page, role);
  await page.goto(path);
  return restaurant;
}

/** A second, independent session (own storage), e.g. the cashier while the admin has the settings open. */
async function otherSession(browser: Browser, page: Page, role: Role, restaurant: MockRestaurant, path: string): Promise<Page> {
  const context = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const other = await context.newPage();
  await openAs(other, role, path, restaurant);
  return other;
}

const png = { name: 'logo.png', mimeType: 'image/png', buffer: TINY_PNG };

test.describe('admin: restaurant settings', () => {
  test('shows the three groups with the current Monguí values, fits the viewport and has the nav entry', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN');
    await expect(page.getByRole('heading', { name: 'Configuración del restaurante' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Identidad del negocio' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Contacto' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Comprobantes' })).toBeVisible();
    await expect(page.getByTestId('rs-name')).toHaveValue('Monguí Tierra y Sabor');
    await expect(page.getByTestId('rs-receipt-preview')).toContainText('MONGUÍ TIERRA Y SABOR');
    await expect(page.getByTestId('rs-save')).toBeDisabled();
    await expectNoHorizontalOverflow(page, 'restaurant settings');
    await expectTouchTargets(page, 'restaurant settings');
    await snap(page, testInfo, 'restaurant-settings');
  });

  test('the admin edits the data, sees the receipt preview change, saves it and it persists after reloading', async ({ page }) => {
    const restaurant = await openAs(page, 'ADMIN');
    await page.getByTestId('rs-name').fill('La Cava del Sol');
    await page.getByTestId('rs-address').fill('Calle 1 # 2-3');
    await page.getByTestId('rs-phone').fill('3001234567');
    await page.getByTestId('rs-footer').fill('Gracias por su visita');
    const preview = page.getByTestId('rs-receipt-preview');
    await expect(preview).toContainText('LA CAVA DEL SOL');
    await expect(preview).toContainText('Calle 1 # 2-3');
    await expect(preview).toContainText('Tel. 3001234567');
    await expect(preview).toContainText('Gracias por su visita');
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-saved')).toContainText('Cambios guardados');
    expect(restaurant.writes).toEqual(['PUT profile']);
    await page.reload();
    await expect(page.getByTestId('rs-name')).toHaveValue('La Cava del Sol');
    await expect(page.getByTestId('rs-address')).toHaveValue('Calle 1 # 2-3');
    await expect(page.getByTestId('rs-footer')).toHaveValue('Gracias por su visita');
  });

  test('a blank name is rejected on the screen and nothing is sent', async ({ page }) => {
    const restaurant = await openAs(page, 'ADMIN');
    await page.getByTestId('rs-name').fill('  ');
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-name-error')).toBeVisible();
    expect(restaurant.writes).toEqual([]);
  });

  test('a failed save keeps what was typed and says why; the retry saves', async ({ page }) => {
    await openAs(page, 'ADMIN');
    let fail = true;
    await page.route('**/api/v1/restaurant-profile', async (route) => {
      if (route.request().method() === 'PUT' && fail) {
        fail = false;
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":500,"detail":"No se pudo guardar. Intenta de nuevo."}' });
      }
      return route.fallback();
    });
    await page.getByTestId('rs-name').fill('Otro Restaurante');
    await page.getByTestId('rs-address').fill('Carrera 7');
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-save-error')).toBeVisible();
    await expect(page.getByTestId('rs-name')).toHaveValue('Otro Restaurante');
    await expect(page.getByTestId('rs-address')).toHaveValue('Carrera 7');
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-saved')).toBeVisible();
    await expect(page.getByTestId('rs-save-error')).toHaveCount(0);
  });

  test('logo: preview before uploading, upload, replace and delete with confirmation', async ({ page }, testInfo) => {
    const restaurant = await openAs(page, 'ADMIN');
    await expect(page.getByTestId('rs-logo-empty')).toBeVisible();
    await page.getByTestId('rs-logo-input').setInputFiles(png);
    await expect(page.getByTestId('rs-logo-pending')).toContainText('logo.png');
    await expect(page.getByTestId('rs-logo-preview')).toBeVisible();
    await expect(page.getByTestId('rs-receipt-preview').getByTestId('receipt-logo')).toBeVisible(); // preview of the receipt carries it
    await page.getByTestId('rs-logo-apply').click();
    await expect(page.getByTestId('rs-saved')).toContainText('Logo actualizado');
    await expect(page.getByTestId('rs-logo-choose')).toHaveText('Reemplazar logo');
    expect(restaurant.writes).toEqual(['PUT logo']);
    await expect(page.getByTestId('rs-logo-preview')).toBeVisible();
    await snap(page, testInfo, 'restaurant-logo');

    await page.getByTestId('rs-logo-delete').click();
    await expect(page.getByTestId('rs-logo-confirm')).toContainText('¿Quitar el logo?');
    await page.getByTestId('rs-logo-delete-cancel').click();
    await expect(page.getByTestId('rs-logo-confirm')).toHaveCount(0);
    expect(restaurant.writes).toEqual(['PUT logo']);
    await page.getByTestId('rs-logo-delete').click();
    await page.getByTestId('rs-logo-delete-confirm').click();
    await expect(page.getByTestId('rs-saved')).toContainText('Logo eliminado');
    await expect(page.getByTestId('rs-logo-empty')).toBeVisible();
    expect(restaurant.writes).toEqual(['PUT logo', 'DELETE logo']);
  });

  test('a file that is not an image is refused: the type before uploading, a fake PNG by the server content check', async ({ page }) => {
    const restaurant = await openAs(page, 'ADMIN');
    await page.getByTestId('rs-logo-input').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
    await expect(page.getByTestId('rs-logo-error')).toContainText('PNG o JPEG');
    await page.getByTestId('rs-logo-input').setInputFiles({ name: 'virus.png', mimeType: 'image/png', buffer: Buffer.from('MZ not an image at all') });
    await page.getByTestId('rs-logo-apply').click();
    await expect(page.getByTestId('rs-logo-error')).toContainText('PNG o JPEG válida');
    await expect(page.getByTestId('rs-logo-pending')).toBeVisible(); // kept so it can be replaced or cancelled
    expect(restaurant.writes).toEqual([]);
    await page.getByTestId('rs-logo-cancel').click();
    await expect(page.getByTestId('rs-logo-pending')).toHaveCount(0);
  });

  test('a file over 1 MB is refused before it is sent', async ({ page }) => {
    const restaurant = await openAs(page, 'ADMIN');
    await page.getByTestId('rs-logo-input').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(1024 * 1024 + 1) });
    await expect(page.getByTestId('rs-logo-error')).toContainText('1 MB');
    expect(restaurant.writes).toEqual([]);
  });
});

test.describe('the configuration reaches receipts and tickets', () => {
  test('the cashier prints a receipt with the name, address, phone, logo and message the admin configured', async ({ page, browser }) => {
    const restaurant = await openAs(page, 'ADMIN');
    await page.getByTestId('rs-name').fill('La Cava del Sol');
    await page.getByTestId('rs-address').fill('Calle 1 # 2-3');
    await page.getByTestId('rs-phone').fill('3001234567');
    await page.getByTestId('rs-footer').fill('Gracias por su visita');
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-saved')).toBeVisible();
    await page.getByTestId('rs-logo-input').setInputFiles(png);
    await page.getByTestId('rs-logo-apply').click();
    await expect(page.getByTestId('rs-logo-choose')).toHaveText('Reemplazar logo');

    const cashier = await otherSession(browser, page, 'CASHIER', restaurant, '/cobros');
    await cashier.getByTestId('pending-row').first().click();
    await cashier.getByTestId('add-line').click();
    await cashier.getByTestId('cash-received').fill('50000');
    await cashier.getByTestId('submit-payment').click();
    await expect(cashier.getByTestId('payment-result')).toBeVisible();
    const receipt = cashier.getByTestId('payment-receipt');
    await expect(receipt.getByTestId('receipt-brand')).toHaveText('LA CAVA DEL SOL');
    await expect(receipt.getByTestId('receipt-address')).toHaveText('Calle 1 # 2-3');
    await expect(receipt.getByTestId('receipt-phone')).toHaveText('Tel. 3001234567');
    await expect(receipt.getByTestId('receipt-footer')).toHaveText('Gracias por su visita');
    await expect(receipt.getByTestId('receipt-logo')).toBeAttached();
    await expect(receipt.getByTestId('receipt-change')).toContainText('Cambio'); // payment data untouched
    await expect(receipt.getByTestId('receipt-total')).toContainText('45.000');
    await cashier.context().close();
  });

  test('without configuration the receipt keeps the current Monguí name, with no extra lines', async ({ page }) => {
    await openAs(page, 'CASHIER', '/cobros');
    await page.getByTestId('pending-row').first().click();
    await page.getByTestId('add-line').click();
    await page.getByTestId('submit-payment').click();
    const receipt = page.getByTestId('payment-receipt');
    await expect(receipt.getByTestId('receipt-brand')).toHaveText('MONGUÍ TIERRA Y SABOR');
    for (const id of ['receipt-address', 'receipt-phone', 'receipt-footer', 'receipt-logo']) await expect(receipt.getByTestId(id)).toHaveCount(0);
  });

  test('the kitchen ticket shows the business name and no money', async ({ page }) => {
    const restaurant = restaurantSeed();
    restaurant.name = 'La Cava del Sol';
    await openAs(page, 'WAITER', '/cuentas/5', restaurant);
    const ticket = page.getByTestId('command-ticket').first();
    await expect(ticket.getByTestId('ticket-brand')).toHaveText('LA CAVA DEL SOL');
    const content = (await ticket.textContent()) ?? '';
    expect(content).not.toMatch(/\$|TOTAL|Valor|Cambio|Referencia/i);
  });
});

test.describe('other roles cannot configure the restaurant', () => {
  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    test(`${role}: no nav entry, the route redirects and the API answers 403 to every write`, async ({ page }) => {
      const restaurant = await openAs(page, role, '/configuracion');
      await expect(page).not.toHaveURL(/configuracion/);
      await expect(page.getByRole('link', { name: 'Configuración' })).toHaveCount(0);
      const statuses = await page.evaluate(async () => {
        const send = async (method: string, url: string, body?: BodyInit) => (await fetch(url, { method, body, headers: body ? { 'content-type': 'application/json' } : {} })).status;
        return {
          get: await send('GET', '/api/v1/restaurant-profile'),
          put: await send('PUT', '/api/v1/restaurant-profile', JSON.stringify({ name: 'Hackeado' })),
          del: await send('DELETE', '/api/v1/restaurant-profile/logo'),
          logoPut: await send('PUT', '/api/v1/restaurant-profile/logo', new FormData()),
        };
      });
      expect(statuses).toEqual({ get: 403, put: 403, del: 403, logoPut: 403 });
      expect(restaurant.name).toBe('Monguí Tierra y Sabor');
      expect(restaurant.writes).toEqual([]);
    });
  }

  test('staff only read their identity: the cashier gets the receipt data, waiter and kitchen only the name', async ({ page }) => {
    const restaurant = restaurantSeed();
    restaurant.name = 'La Cava';
    restaurant.address = 'Calle 1';
    restaurant.email = 'privado@lacava.co';
    restaurant.receiptFooter = 'Gracias';
    await openAs(page, 'KITCHEN', '/cocina', restaurant);
    const kitchen = await page.evaluate(async () => (await fetch('/api/v1/restaurant-profile/identity')).json());
    expect(kitchen).toEqual({ name: 'La Cava', hasLogo: false });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await openAs(page, 'CASHIER', '/cobros', restaurant);
    const cashier = await page.evaluate(async () => (await fetch('/api/v1/restaurant-profile/identity')).json());
    expect(cashier).toEqual({ name: 'La Cava', address: 'Calle 1', receiptFooter: 'Gracias', hasLogo: false });
    expect(JSON.stringify(cashier)).not.toContain('privado@lacava.co');
  });
});
