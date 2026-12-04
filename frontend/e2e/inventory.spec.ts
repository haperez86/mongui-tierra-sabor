import { Page } from '@playwright/test';
import {
  Role,
  expect,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  isDesktop,
  mockApi,
  signInAs,
  snap,
  test,
} from './fixtures';

async function open(page: Page, role: Role, path: string, ready: string): Promise<void> {
  await mockApi(page, role);
  await signInAs(page, role);
  await page.goto(path);
  await expect(page.getByTestId(ready).first()).toBeVisible();
}

const rowOf = (page: Page, name: string) => page.getByTestId('inventory-row').filter({ hasText: name });

test.describe('/inventario (ADMIN)', () => {
  test('no horizontal overflow, targets >= 44px, table on desktop and cards below, every status and unit visible', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await expect(page.getByTestId('inventory-row')).toHaveCount(5);
    await expectNoHorizontalOverflow(page, 'inventory list');
    await expectTouchTargets(page, 'inventory list');

    const display = await page.getByTestId('inventory-row').first().evaluate((el) => getComputedStyle(el).display);
    if (isDesktop(page)) {
      expect(display).toBe('table-row');
    } else {
      expect(display).not.toBe('table-row');
    }
    await expect(page.getByTestId('inventory-status')).toHaveText(['Disponible', 'Disponible', 'Agotado', 'Inactivo', 'Disponible']);
    await expect(page.getByTestId('inventory-quantity')).toHaveText(['14 bolsa de 500 g', '2500 g', '0 botella', '3 paquete', '8000 ml']);
    await expect(page.getByTestId('inventory-links').first()).toHaveText('Usado en 1 producto del menú');
    await expect(page.getByTestId('inventory-links').nth(1)).toHaveText('Usado en 0 productos del menú');
    await expect(page.getByTestId('stat-active')).toHaveText('4');
    await expect(page.getByTestId('stat-inactive')).toHaveText('1');
    await expect(page.getByTestId('stat-out')).toHaveText('1');
    await snap(page, testInfo, 'inventory-list');
  });

  test('search, type and state filters keep the layout intact and show an empty state', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await page.getByTestId('inventory-type-filter').selectOption('INGREDIENT');
    await expect(page.getByTestId('inventory-row')).toHaveCount(3);
    await page.getByTestId('inventory-type-filter').selectOption('');
    await page.getByTestId('inventory-filter').selectOption('inactive');
    await expect(page.getByTestId('inventory-row')).toHaveCount(1);
    await page.getByTestId('inventory-filter').selectOption('out');
    await expect(page.getByTestId('inventory-name')).toHaveText(['Agua con gas']);
    await page.getByTestId('inventory-search').fill('zzz');
    await expect(page.getByTestId('inventory-empty')).toHaveText('Ningún artículo coincide con los filtros.');
    await expectNoHorizontalOverflow(page, 'inventory empty');
    await expectTouchTargets(page, 'inventory filters');
  });

  test('the article dialog fits, validates and creates a GRAM ingredient with its fixed unit', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await page.getByTestId('new-article').click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo artículo' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'article dialog');
    await expectTouchTargets(page, 'article dialog');

    await dialog.getByTestId('article-unit').fill('');
    await dialog.getByTestId('save-article').click();
    await expect(dialog.getByTestId('error-name')).toBeVisible();
    await expect(dialog.getByTestId('error-unit')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'article dialog with errors');
    await snap(page, testInfo, 'inventory-article-errors', false);

    await dialog.getByTestId('article-name').fill('Azúcar refinada');
    await dialog.getByTestId('article-type').selectOption('INGREDIENT');
    await dialog.getByTestId('article-unit-type').selectOption('GRAM');
    await expect(dialog.getByTestId('article-unit')).toHaveCount(0);
    await expect(dialog.getByTestId('article-unit-fixed')).toContainText('de g');
    await dialog.getByTestId('save-article').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('inventory-row')).toHaveCount(6);
    await expect(rowOf(page, 'Azúcar refinada').getByTestId('inventory-quantity')).toHaveText('0 g');
    await expect(rowOf(page, 'Azúcar refinada').getByTestId('inventory-type')).toHaveText('Ingrediente');
    await expect(page.getByTestId('stat-active')).toHaveText('5');
    await expect(page.getByTestId('stat-out')).toHaveText('2');
  });

  test('a duplicated name is rejected on the name field', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await page.getByTestId('new-article').click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo artículo' });
    await dialog.getByTestId('article-name').fill('agua con GAS');
    await dialog.getByTestId('save-article').click();
    await expect(dialog.getByTestId('error-name')).toHaveText('Ya existe un artículo con ese nombre.');
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'article dialog duplicate');
  });

  test('editing renames an article; changing the unit type of one with movements is refused on that field', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('edit-article').click();
    const dialog = page.getByRole('dialog', { name: 'Editar artículo' });
    await expect(dialog.getByTestId('article-name')).toHaveValue('Café de origen');
    await dialog.getByTestId('article-unit-type').selectOption('GRAM');
    await dialog.getByTestId('save-article').click();
    await expect(dialog.getByTestId('error-unit-type')).toContainText('no se puede cambiar su unidad base');
    await expect(dialog).toBeVisible();

    await dialog.getByTestId('article-unit-type').selectOption('UNIT');
    await dialog.getByTestId('article-name').fill('Café de origen especial');
    await dialog.getByTestId('save-article').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Café de origen especial')).toHaveCount(1);

    // An article without movements can change its unit type freely.
    await rowOf(page, 'Leche entera').getByTestId('edit-article').click();
    await dialog.getByTestId('article-unit-type').selectOption('GRAM');
    await dialog.getByTestId('save-article').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Leche entera').getByTestId('inventory-quantity')).toHaveText('8000 g');
  });

  test('deactivating and activating an article updates its status and the counters', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Agua con gas').getByTestId('toggle-article').click();
    await expect(rowOf(page, 'Agua con gas').getByTestId('inventory-status')).toHaveText('Inactivo');
    await expect(page.getByTestId('stat-inactive')).toHaveText('2');
    await expect(page.getByTestId('stat-out')).toHaveText('0');
    await rowOf(page, 'Vasos desechables').getByTestId('toggle-article').click();
    await expect(rowOf(page, 'Vasos desechables').getByTestId('inventory-status')).toHaveText('Disponible');
    await expect(page.getByTestId('stat-inactive')).toHaveText('1');
  });

  test('the movement dialog fits, validates, previews, rejects an exit above the stock and saves', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento · Café de origen/ });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('movement-stock')).toHaveText('Existencia actual: 14 bolsa de 500 g');
    await expectNoHorizontalOverflow(page, 'movement dialog');
    await expectTouchTargets(page, 'movement dialog');

    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('error-quantity')).toBeVisible();
    await snap(page, testInfo, 'inventory-movement-errors', false);

    await dialog.getByTestId('movement-type').selectOption('EXIT');
    await dialog.getByTestId('movement-quantity').fill('50');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('error-quantity')).toHaveText('Existencia insuficiente. Hay 14 y se piden 50.');
    await expect(dialog).toBeVisible();

    await dialog.getByTestId('movement-quantity').fill('4');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('-4 · quedará en 10');
    await dialog.getByTestId('movement-reason').fill('Consumo del día');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Café de origen').getByTestId('inventory-quantity')).toHaveText('10 bolsa de 500 g');
  });

  test('a movement on a GRAM ingredient shows and uses grams', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Harina').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento · Harina/ });
    await expect(dialog.getByTestId('movement-stock')).toHaveText('Existencia actual: 2500 g');
    await dialog.getByTestId('movement-quantity').fill('500');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('+500 · quedará en 3000');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Harina').getByTestId('inventory-quantity')).toHaveText('3000 g');
  });

  test('an adjustment needs a reason and takes the physical count', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento/ });
    await dialog.getByTestId('movement-type').selectOption('ADJUSTMENT');
    await dialog.getByTestId('movement-quantity').fill('9');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('-5 · quedará en 9');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('error-reason')).toBeVisible();
    await dialog.getByTestId('movement-reason').fill('Conteo físico semanal');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Café de origen').getByTestId('inventory-quantity')).toHaveText('9 bolsa de 500 g');
  });

  test('an inactive article only admits an adjustment, and it is saved', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Vasos desechables').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento · Vasos desechables/ });
    await expect(dialog.getByTestId('inactive-note')).toBeVisible();
    await expect(dialog.getByTestId('movement-type').locator('option')).toHaveText(['Ajuste (conteo físico)']);
    await expectNoHorizontalOverflow(page, 'inactive movement dialog');

    await dialog.getByTestId('movement-quantity').fill('7');
    await dialog.getByTestId('movement-reason').fill('Conteo físico');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Vasos desechables').getByTestId('inventory-quantity')).toHaveText('7 paquete');
    await expect(rowOf(page, 'Vasos desechables').getByTestId('inventory-status')).toHaveText('Inactivo');
  });

  test('the history dialog lists who, when, how much and why, newest first, and fits the screen', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('view-history').click();
    const dialog = page.getByRole('dialog', { name: /Historial · Café de origen/ });
    await expect(dialog.getByTestId('history-item')).toHaveCount(3);
    await expect(dialog.getByTestId('move-type')).toHaveText(['Ajuste', 'Salida', 'Entrada']);
    await expect(dialog.getByTestId('move-change')).toHaveText(['-2 bolsa de 500 g', '-4 bolsa de 500 g', '+20 bolsa de 500 g']);
    await expect(dialog.getByTestId('history-item').first()).toContainText('Administrador demo');
    await expect(dialog.getByTestId('move-reason')).toHaveCount(2);
    await expectNoHorizontalOverflow(page, 'history dialog');
    await expectTouchTargets(page, 'history dialog');
    await snap(page, testInfo, 'inventory-history', false);
  });

  test('the history of an article without movements says so', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Leche entera').getByTestId('view-history').click();
    const dialog = page.getByRole('dialog', { name: /Historial · Leche entera/ });
    await expect(dialog.getByTestId('history-empty')).toBeVisible();
  });
});

test.describe('/inventario by profile', () => {
  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    test(`${role} cannot reach the page`, async ({ page }) => {
      await open(page, role, role === 'KITCHEN' ? '/menu' : '/mesas', role === 'KITCHEN' ? 'product-row' : 'table-row');
      await expect(page.getByRole('link', { name: 'Inventario' })).toHaveCount(0);
      await page.goto('/inventario');
      await expect(page).not.toHaveURL(/\/inventario/);
    });
  }
});
