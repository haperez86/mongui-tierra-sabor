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

async function openMenu(page: Page, role: Role): Promise<void> {
  await mockApi(page, role);
  await signInAs(page, role);
  await page.goto('/menu');
  await expect(page.getByTestId('product-row').first()).toBeVisible();
}

async function openCategories(page: Page): Promise<void> {
  await page.getByTestId('tab-categories').click();
  await expect(page.getByTestId('category-row').first()).toBeVisible();
}

test.describe('/menu products (ADMIN)', () => {
  test('no horizontal overflow, touch targets >= 44px, table on desktop and cards below', async ({ page }, testInfo) => {
    await openMenu(page, 'ADMIN');
    await expect(page.getByTestId('product-row')).toHaveCount(4);
    await expectNoHorizontalOverflow(page, 'menu products');
    await expectTouchTargets(page, 'menu products');

    const display = await page.getByTestId('product-row').first().evaluate((el) => getComputedStyle(el).display);
    if (isDesktop(page)) {
      expect(display).toBe('table-row');
    } else {
      expect(display, 'below 1024 px rows are cards, not table rows').not.toBe('table-row');
    }
    await snap(page, testInfo, 'menu-products');
  });

  test('long names wrap instead of overflowing and the status says why a product is hidden', async ({ page }) => {
    await openMenu(page, 'ADMIN');
    await expect(page.getByTestId('product-name').first()).toContainText('Sandwichdepollo');
    await expectNoHorizontalOverflow(page, 'long product text');
    await expect(page.getByTestId('product-status')).toHaveText(['En la carta', 'En la carta', 'Retirado', 'Categoría inactiva']);
  });

  test('filters work with touch-sized controls and show an empty state', async ({ page }) => {
    await openMenu(page, 'ADMIN');
    await page.getByTestId('product-search').fill('cafe');
    await expect(page.getByTestId('product-row')).toHaveCount(1);
    await page.getByTestId('product-search').fill('zzz');
    await expect(page.getByTestId('products-empty')).toHaveText('Ningún producto coincide con los filtros.');
    await page.getByTestId('product-search').fill('');
    await page.getByTestId('product-status-filter').selectOption('retired');
    await expect(page.getByTestId('product-row')).toHaveCount(1);
    await expectNoHorizontalOverflow(page, 'menu filters');
    await expectTouchTargets(page, 'menu filters');
  });

  test('the new-product dialog fits, validates and saves', async ({ page }, testInfo) => {
    await openMenu(page, 'ADMIN');
    await page.getByTestId('new-product').click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo producto' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'product dialog');
    await expectTouchTargets(page, 'product dialog');
    await snap(page, testInfo, 'menu-product-dialog', false);

    await dialog.getByTestId('save-product').click();
    await expect(dialog.getByTestId('error-name')).toBeVisible();
    await expect(dialog.getByTestId('error-category')).toBeVisible();
    await expect(dialog.getByTestId('error-price')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'product dialog with errors');
    await snap(page, testInfo, 'menu-product-dialog-errors', false);

    await dialog.getByLabel('Nombre *').fill('Ajiaco santafereño');
    await dialog.getByLabel('Categoría *').selectOption({ label: 'Bebidas' });
    await dialog.getByLabel('Tipo *').selectOption({ index: 1 });
    await dialog.getByLabel('Precio (COP) *').fill('28000');
    await dialog.getByTestId('save-product').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('product-row')).toHaveCount(5);
    await expect(page.getByTestId('product-name').last()).toHaveText('Ajiaco santafereño');
  });

  test('retiring a product updates its status', async ({ page }) => {
    await openMenu(page, 'ADMIN');
    await page.getByTestId('toggle-product').first().click();
    await expect(page.getByTestId('product-status').first()).toHaveText('Retirado');
  });

  test('every product says whether the inventory controls it, without breaking the layout', async ({ page }, testInfo) => {
    await openMenu(page, 'ADMIN');
    await expect(page.getByTestId('product-link')).toHaveText([
      'No controlado',
      'Controlado: Café de origen (×1)',
      'No controlado',
      'No controlado',
    ]);
    await expectNoHorizontalOverflow(page, 'menu control pills');
    await expectTouchTargets(page, 'menu control pills');
    await snap(page, testInfo, 'menu-products-linked');
  });

  test('the product dialog links an article with units per sale, and unlinking leaves it "No controlado"', async ({ page }, testInfo) => {
    await openMenu(page, 'ADMIN');
    await page.getByTestId('new-product').click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo producto' });
    const article = dialog.getByTestId('link-article');
    // Only active articles are offered, plus "Sin vincular".
    await expect(article.locator('option')).toHaveText([
      'Sin vincular',
      'Café de origen',
      'Harina de trigo para panadería',
      'Agua con gas',
      'Leche entera',
    ]);
    await expect(dialog.getByTestId('link-units')).toHaveCount(0);

    await article.selectOption({ label: 'Harina de trigo para panadería' });
    await expect(dialog.getByLabel('Unidades por venta (g) *')).toHaveValue('1');
    await expectNoHorizontalOverflow(page, 'product dialog with link');
    await expectTouchTargets(page, 'product dialog with link');
    await snap(page, testInfo, 'menu-product-dialog-link', false);

    await dialog.getByLabel('Nombre *').fill('Pan de la casa');
    await dialog.getByLabel('Categoría *').selectOption({ label: 'Bebidas' });
    await dialog.getByLabel('Precio (COP) *').fill('3500');
    await dialog.getByTestId('link-units').fill('0');
    await dialog.getByTestId('save-product').click();
    await expect(dialog.getByTestId('error-units')).toBeVisible();
    await dialog.getByTestId('link-units').fill('250');
    await dialog.getByTestId('save-product').click();
    await expect(dialog).toBeHidden();
    const created = page.getByTestId('product-row').filter({ hasText: 'Pan de la casa' });
    await expect(created.getByTestId('product-link')).toHaveText('Controlado: Harina de trigo para panadería (×250)');

    // Unlink the pre-linked product: it becomes "No controlado".
    const cafe = page.getByTestId('product-row').filter({ hasText: 'Café de origen' });
    await cafe.getByTestId('edit-product').click();
    const edit = page.getByRole('dialog', { name: 'Editar producto' });
    await expect(edit.getByTestId('link-article').locator('option:checked')).toHaveText('Café de origen');
    await expect(edit.getByTestId('link-units')).toHaveValue('1');
    await edit.getByTestId('link-article').selectOption({ label: 'Sin vincular' });
    await edit.getByTestId('save-product').click();
    await expect(edit).toBeHidden();
    await expect(cafe.getByTestId('product-link')).toHaveText('No controlado');
  });
});

test.describe('/menu categories (ADMIN)', () => {
  test('no horizontal overflow and touch targets in the categories tab', async ({ page }, testInfo) => {
    await openMenu(page, 'ADMIN');
    await openCategories(page);
    await expect(page.getByTestId('category-row')).toHaveCount(3);
    await expectNoHorizontalOverflow(page, 'menu categories');
    await expectTouchTargets(page, 'menu categories');
    await snap(page, testInfo, 'menu-categories');
  });

  test('creates a category and deletes it through the confirmation dialog', async ({ page }, testInfo) => {
    await openMenu(page, 'ADMIN');
    await openCategories(page);

    await page.getByTestId('new-category').click();
    const dialog = page.getByRole('dialog', { name: 'Nueva categoría' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'category dialog');
    await expectTouchTargets(page, 'category dialog');
    await dialog.getByLabel('Nombre *').fill('Postres');
    await dialog.getByTestId('save-category').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('category-row')).toHaveCount(4);

    // A category with products cannot be deleted; only the empty one can.
    const deletes = page.getByTestId('delete-category');
    await expect(deletes.nth(0)).toBeDisabled();
    await deletes.last().click();
    const confirm = page.getByRole('dialog', { name: 'Eliminar categoría' });
    await expect(confirm).toBeVisible();
    await expectNoHorizontalOverflow(page, 'delete dialog');
    await expectTouchTargets(page, 'delete dialog');
    await snap(page, testInfo, 'menu-delete-dialog', false);
    await confirm.getByTestId('confirm-delete').click();
    await expect(confirm).toBeHidden();
    await expect(page.getByTestId('category-row')).toHaveCount(3);
  });
});

test.describe('/menu by profile', () => {
  test('WAITER reads the active menu with prices and no management controls', async ({ page }, testInfo) => {
    await openMenu(page, 'WAITER');
    await expect(page.getByTestId('product-row')).toHaveCount(2);
    await expect(page.getByTestId('product-price').first()).toContainText('38.500');
    await expect(page.getByTestId('new-product')).toHaveCount(0);
    await expect(page.getByTestId('edit-product')).toHaveCount(0);
    await expect(page.getByTestId('tab-categories')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'menu waiter');
    await expectTouchTargets(page, 'menu waiter');
    await snap(page, testInfo, 'menu-waiter');
  });

  test('non-administrators never request inventory data nor see the control pills', async ({ page }) => {
    const inventoryCalls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/inventory')) inventoryCalls.push(request.url());
    });
    await openMenu(page, 'WAITER');
    await expect(page.getByTestId('product-link')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('product-row').first()).toBeVisible();
    expect(inventoryCalls).toEqual([]);
  });

  test('KITCHEN gets no prices: no amount and no price column on screen', async ({ page }, testInfo) => {
    await openMenu(page, 'KITCHEN');
    await expect(page.getByTestId('product-link')).toHaveCount(0);
    await expect(page.getByTestId('product-row')).toHaveCount(2);
    await expect(page.getByTestId('product-price')).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Precio' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('$');
    await expect(page.getByTestId('new-product')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'menu kitchen');
    await snap(page, testInfo, 'menu-kitchen');
  });
});
