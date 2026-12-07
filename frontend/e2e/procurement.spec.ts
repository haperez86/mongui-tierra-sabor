import { Page } from '@playwright/test';
import { MockProcurement, MockSupplier, Role, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, procurementSeed, signInAs, snap, test } from './fixtures';

async function openAs(page: Page, role: Role, path: string, procurement: MockProcurement = procurementSeed()): Promise<MockProcurement> {
  await mockApi(page, role, { procurement });
  await signInAs(page, role);
  await page.goto(path);
  return procurement;
}

function manySuppliers(procurement: MockProcurement, count: number): void {
  for (let i = 0; i < count; i++) {
    const at = '2026-12-01T14:00:00Z';
    const s: MockSupplier = { id: 100 + i, name: `Proveedor ${String(i + 1).padStart(2, '0')}`, active: true, createdAt: at, updatedAt: at };
    procurement.suppliers.push(s);
  }
}

test.describe('admin: suppliers', () => {
  test('lists suppliers with their data, fits the viewport and has the menu entry', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/proveedores');
    await expect(page.getByRole('heading', { name: 'Proveedores', level: 1 })).toBeVisible();
    await expect(page.getByTestId('supplier-row')).toHaveCount(2);
    await expect(page.getByTestId('supplier-row').first()).toContainText('Lácteos del Valle'); // sorted by name
    await expect(page.getByTestId('supplier-row').nth(1)).toContainText('900123456-1');
    await expect(page.getByTestId('supplier-status')).toHaveText(['Inactivo', 'Activo']);
    await expectNoHorizontalOverflow(page, 'suppliers');
    await expectTouchTargets(page, 'suppliers');
    await snap(page, testInfo, 'suppliers');
  });

  test('creates a supplier with only the name, then edits it; duplicates are refused under their field', async ({ page }, testInfo) => {
    const procurement = await openAs(page, 'ADMIN', '/proveedores');
    await page.getByTestId('new-supplier').click();
    await page.getByTestId('sf-save').click();
    await expect(page.getByTestId('sf-name-error')).toBeVisible();
    expect(procurement.writes).toEqual([]);
    await snap(page, testInfo, 'supplier-form-error');

    await page.getByTestId('sf-name').fill('Plaza Mayorista');
    await page.getByTestId('sf-save').click();
    await expect(page.getByTestId('sf-name-error')).toContainText('Ya existe un proveedor con ese nombre');
    await page.getByTestId('sf-name').fill('Verduras del Sol');
    await page.getByTestId('sf-tax').fill('900123456-1');
    await page.getByTestId('sf-save').click();
    await expect(page.getByTestId('sf-tax-error')).toContainText('identificación tributaria');
    await expect(page.getByTestId('sf-name')).toHaveValue('Verduras del Sol'); // nothing typed is lost

    await page.getByTestId('sf-tax').fill('');
    await page.getByTestId('sf-phone').fill('300 111 2222');
    await page.getByTestId('sf-save').click();
    await expect(page.getByTestId('sf-name')).toHaveCount(0);
    await expect(page.getByTestId('supplier-row').filter({ hasText: 'Verduras del Sol' })).toBeVisible();
    expect(procurement.writes).toEqual(['POST supplier 3']);

    await page.getByTestId('supplier-row').filter({ hasText: 'Verduras del Sol' }).getByTestId('edit-supplier').click();
    await page.getByTestId('sf-contact').fill('Luis Pardo');
    await page.getByTestId('sf-save').click();
    await expect(page.getByTestId('supplier-row').filter({ hasText: 'Luis Pardo' })).toBeVisible();
    expect(procurement.writes).toEqual(['POST supplier 3', 'PUT supplier 3']);
  });

  test('deactivating and reactivating keeps the supplier (there is no delete)', async ({ page }) => {
    const procurement = await openAs(page, 'ADMIN', '/proveedores');
    const row = page.getByTestId('supplier-row').filter({ hasText: 'Plaza Mayorista' });
    await row.getByTestId('toggle-supplier').click();
    await expect(row.getByTestId('supplier-status')).toHaveText('Inactivo');
    await row.getByTestId('toggle-supplier').click();
    await expect(row.getByTestId('supplier-status')).toHaveText('Activo');
    expect(procurement.suppliers.map((s) => s.id)).toEqual([1, 2]);
    expect(procurement.writes).toEqual(['PATCH supplier 1 active=false', 'PATCH supplier 1 active=true']);
  });

  test('searches, filters by status and pages on the server', async ({ page }) => {
    const procurement = procurementSeed();
    manySuppliers(procurement, 23); // 25 in total
    await openAs(page, 'ADMIN', '/proveedores', procurement);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–10 de 25');
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 11–20 de 25');
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–25 de 25');

    await page.getByTestId('sp-search').fill('plaza');
    await page.getByTestId('sp-apply').click();
    await expect(page.getByTestId('supplier-row')).toHaveCount(1);
    await page.getByTestId('sp-clear').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–10 de 25'); // back to the first page

    await page.getByTestId('sp-status').selectOption('INACTIVE');
    await expect(page.getByTestId('supplier-row')).toHaveCount(1);
    await expect(page.getByTestId('supplier-row')).toContainText('Lácteos del Valle');
    await page.getByTestId('sp-search').fill('no existe');
    await page.getByTestId('sp-apply').click();
    await expect(page.getByTestId('sp-empty')).toContainText('Ningún proveedor coincide');
  });
});

test.describe('admin: purchases', () => {
  test('lists purchases and filters them by status, supplier, dates and text', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/compras');
    await expect(page.getByRole('heading', { name: 'Compras', level: 1 })).toBeVisible();
    await expect(page.getByTestId('purchase-row')).toHaveCount(2);
    await expect(page.getByTestId('purchase-status')).toHaveText(['Borrador', 'Recibida']); // newest first
    await expectNoHorizontalOverflow(page, 'purchases');
    await expectTouchTargets(page, 'purchases');
    await snap(page, testInfo, 'purchases');

    await page.getByTestId('pc-status').selectOption('RECEIVED');
    await expect(page.getByTestId('purchase-row')).toHaveCount(1);
    await expect(page.getByTestId('purchase-row')).toContainText('FAC-001');
    await page.getByTestId('pc-clear').click();
    await expect(page.getByTestId('purchase-row')).toHaveCount(2);
    await page.getByTestId('pc-search').fill('fac-002');
    await page.getByTestId('pc-apply').click();
    await expect(page.getByTestId('purchase-row')).toHaveCount(1);
    await page.getByTestId('pc-clear').click();
    await page.getByTestId('pc-supplier').selectOption('1');
    await page.getByTestId('pc-from').fill('2026-12-04');
    await expect(page.getByTestId('purchase-row')).toHaveCount(1);
    await expect(page.getByTestId('purchase-row')).toContainText('FAC-002');
    await page.getByTestId('pc-to').fill('2026-12-03');
    await expect(page.getByTestId('pc-empty')).toBeVisible();
  });

  test('a received purchase opens read-only, with what entered the inventory', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/compras/1');
    await expect(page.getByTestId('pd-status')).toHaveText('Recibida');
    await expect(page.getByTestId('pd-read-line')).toContainText('Harina de trigo');
    await expect(page.getByTestId('pd-entered')).toHaveText('12 kg');
    await expect(page.getByTestId('pd-save')).toHaveCount(0);
    await expect(page.getByTestId('pd-receive')).toHaveCount(0);
    await expect(page.getByTestId('pd-add-line')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'received purchase');
    await snap(page, testInfo, 'purchase-received');
  });

  test('the whole cycle: new purchase with two lines -> draft -> confirm reception -> stock rises -> a second reception changes nothing', async ({ page }, testInfo) => {
    test.slow(); // long flow: create, save, receive, check the inventory
    const procurement = await openAs(page, 'ADMIN', '/compras/nueva');
    await page.getByTestId('pd-supplier').selectOption('1');
    await page.getByTestId('pd-document').fill('FAC-777');

    // Line 1: 3 sacks of flour (presentation of 50 kg) at $120.000 each.
    await page.getByTestId('pd-item').first().selectOption('2');
    await page.getByTestId('pd-unit').first().selectOption('P:20');
    await page.getByTestId('pd-quantity').first().fill('3');
    await page.getByTestId('pd-cost').first().fill('120000');
    await expect(page.getByTestId('pd-subtotal').first()).toContainText('360.000');
    // Line 2: 4,5 l of milk at $4.001 (rounds to the peso).
    await page.getByTestId('pd-add-line').click();
    await page.getByTestId('pd-item').nth(1).selectOption('5');
    await page.getByTestId('pd-quantity').nth(1).fill('4,5');
    await page.getByTestId('pd-cost').nth(1).fill('4001');
    await expect(page.getByTestId('pd-subtotal').nth(1)).toContainText('18.005'); // 18004,5
    await expect(page.getByTestId('pd-total')).toContainText('378.005');
    await snap(page, testInfo, 'purchase-new');
    await page.getByTestId('pd-save').click();
    await expect(page).toHaveURL(/\/compras\/3$/);
    await expect(page.getByTestId('pd-status')).toHaveText('Borrador');
    expect(procurement.writes).toEqual(['POST purchase 3']);
    expect(procurement.purchases.find((p) => p.id === 3)?.total).toBe(378005);

    // A draft does not move the inventory.

    await page.goto('/inventario');
    await expect(page.getByTestId('inventory-row').filter({ hasText: 'Harina de trigo' })).toContainText(/2,5 kg|2\.5 kg/);
    await page.goto('/compras/3');

    await page.getByTestId('pd-receive').click();
    await expect(page.getByTestId('pd-confirm-text')).toContainText('2 líneas entran');
    await expect(page.getByTestId('pd-confirm-text')).toContainText('378.005');
    await snap(page, testInfo, 'purchase-confirm-reception', false);
    expect(procurement.receptions).toEqual([]);
    await page.getByTestId('pd-confirm').click();
    await expect(page.getByTestId('pd-status')).toHaveText('Recibida');
    await expect(page.getByTestId('pd-entered')).toHaveText(['150 kg', '4,5 l']);
    expect(procurement.receptions).toEqual([3]);

    // The stock rose: 2,5 kg + 150 kg of flour, 8 l + 4,5 l of milk.
    await page.goto('/inventario');
    await expect(page.getByTestId('inventory-row').filter({ hasText: 'Harina de trigo' })).toContainText(/152,5 kg|152\.5 kg/);
    await expect(page.getByTestId('inventory-row').filter({ hasText: 'Leche entera' })).toContainText(/12,5 l|12\.5 l/);

    // The history of the article says where the stock came from: purchase, supplier and acquisition cost.
    await page.getByTestId('inventory-row').filter({ hasText: 'Harina de trigo' }).getByTestId('view-history').click();
    const history = page.getByRole('dialog', { name: /Historial · Harina/ });
    const trace = history.getByTestId('history-item').first();
    await expect(trace.getByTestId('move-type')).toHaveText('Entrada por compra');
    await expect(trace.getByTestId('move-purchase-link')).toHaveText('#3');
    await expect(trace.getByTestId('move-supplier')).toHaveText('Plaza Mayorista');
    await expect(trace.getByTestId('move-unit-cost')).toContainText('120.000');
    await expect(trace.getByTestId('move-line-cost')).toContainText('360.000');
    await expect(trace.getByTestId('move-change')).toContainText('150 kg');
    await expect(trace).toContainText('Administrador demo');
    await expectNoHorizontalOverflow(page, 'history with purchase trace');
    await expectTouchTargets(page, 'history with purchase trace');
    await snap(page, testInfo, 'inventory-history-purchase', false);
    // Manual movements of the same history carry no trace (nothing is invented for them).
    await expect(history.getByTestId('move-purchase')).toHaveCount(1);
    // Following the link opens the origin purchase.
    await trace.getByTestId('move-purchase-link').click();
    await expect(page).toHaveURL(/\/compras\/3$/);
    await expect(page.getByTestId('pd-status')).toHaveText('Recibida');
    // Acquisition cost is not a sale price: the menu is untouched.
    const prices = await page.evaluate(async () => ((await (await fetch('/api/v1/products')).json()) as { id: number; price: number }[]).map((p) => [p.id, p.price]));
    expect(prices).toEqual(expect.arrayContaining([[11, 6500], [13, 9000]]));

    // A retry (second tab, double click, flaky network) is refused and registers nothing.
    const status = await page.evaluate(async () => (await fetch('/api/v1/purchases/3/receive', { method: 'POST' })).status);
    expect(status).toBe(409);
    expect(procurement.receptions).toEqual([3]);
    const edit = await page.evaluate(async () => (await fetch('/api/v1/purchases/3', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' })).status);
    expect(edit).toBe(409); // a received purchase is not modified
  });

  test('the second reception from a stale screen shows the real state, with no second entry', async ({ page }) => {
    const procurement = await openAs(page, 'ADMIN', '/compras/2');
    await expect(page.getByTestId('pd-status')).toHaveText('Borrador');
    // Someone else receives it while this screen is still open.
    await page.evaluate(async () => (await fetch('/api/v1/purchases/2/receive', { method: 'POST' })).status);
    expect(procurement.receptions).toEqual([2]);
    await page.getByTestId('pd-receive').click();
    await page.getByTestId('pd-confirm').click();
    await expect(page.getByTestId('pd-status')).toHaveText('Recibida');
    await expect(page.getByTestId('pd-confirm')).toHaveCount(0);
    expect(procurement.receptions).toEqual([2]); // still one
  });

  test('invalid lines are blocked on the screen: nothing is sent', async ({ page }) => {
    const procurement = await openAs(page, 'ADMIN', '/compras/nueva');
    await page.getByTestId('pd-item').first().selectOption('2');
    await page.getByTestId('pd-quantity').first().fill('-3');
    await page.getByTestId('pd-cost').first().fill('0');
    await page.getByTestId('pd-save').click();
    await expect(page.getByTestId('pd-supplier-error')).toBeVisible();
    await expect(page.getByTestId('pd-quantity-error')).toBeVisible();
    await expect(page.getByTestId('pd-cost-error')).toBeVisible();
    expect(procurement.writes).toEqual([]);
  });

  test('editing a draft saves its new lines; cancelling asks first and leaves the inventory alone', async ({ page }) => {
    const procurement = await openAs(page, 'ADMIN', '/compras/2');
    await page.getByTestId('pd-quantity').first().fill('10');
    await expect(page.getByTestId('pd-total')).toContainText('40.000');
    await expect(page.getByTestId('pd-receive')).toBeDisabled();
    await page.getByTestId('pd-save').click();
    await expect(page.getByTestId('pd-receive')).toBeEnabled();
    expect(procurement.purchases.find((p) => p.id === 2)?.total).toBe(40000);

    await page.getByTestId('pd-cancel').click();
    await expect(page.getByTestId('pd-confirm-text')).toContainText('no mueve el inventario');
    await page.getByTestId('pd-confirm').click();
    await expect(page.getByTestId('pd-status')).toHaveText('Cancelada');
    expect(procurement.receptions).toEqual([]);
    expect(procurement.writes).toEqual(['PUT purchase 2', 'CANCEL purchase 2']);
  });

  test('works on the phone: no overflow and 44 px targets on the purchase form and the confirmation', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/compras/2');
    await expectNoHorizontalOverflow(page, 'purchase draft');
    await expectTouchTargets(page, 'purchase draft');
    await snap(page, testInfo, 'purchase-draft');
    await page.getByTestId('pd-receive').click();
    await expectNoHorizontalOverflow(page, 'reception dialog');
    await expectTouchTargets(page, 'reception dialog');
  });
});

test.describe('other roles cannot use suppliers or purchases', () => {
  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    test(`${role}: no menu entries, the routes redirect and the API answers 403`, async ({ page }) => {
      const procurement = await openAs(page, role, '/compras');
      await expect(page).not.toHaveURL(/compras/);
      await page.goto('/proveedores');
      await expect(page).not.toHaveURL(/proveedores/);
      await expect(page.getByRole('link', { name: 'Compras' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Proveedores' })).toHaveCount(0);
      const statuses = await page.evaluate(async () => {
        const send = async (method: string, url: string, body?: string) => (await fetch(url, { method, body, headers: body ? { 'content-type': 'application/json' } : {} })).status;
        return [
          await send('GET', '/api/v1/suppliers'),
          await send('POST', '/api/v1/suppliers', '{"name":"X"}'),
          await send('PATCH', '/api/v1/suppliers/1/active', '{"active":false}'),
          await send('GET', '/api/v1/purchases'),
          await send('POST', '/api/v1/purchases', '{}'),
          await send('POST', '/api/v1/purchases/2/receive'),
          await send('POST', '/api/v1/purchases/2/cancel'),
        ];
      });
      expect(statuses).toEqual([403, 403, 403, 403, 403, 403, 403]);
      expect(procurement.writes).toEqual([]);
      expect(procurement.receptions).toEqual([]);
    });
  }
});
