import { Page } from '@playwright/test';
import {
  INVENTORY,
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

interface Availability {
  productId: number;
  productName: string;
  stockMode: 'NONE' | 'ITEM' | 'RECIPE';
  portions: number | null;
  available: boolean;
  reason: 'ITEM_INACTIVE' | 'OUT_OF_STOCK' | null;
  limitingItem: { itemId: number; name: string } | null;
}
interface RecipeLine {
  inventoryItemId: number;
  itemName: string;
  unitType: string;
  unit: string;
  quantity: number;
  itemActive: boolean;
}

const FACTORS: Record<string, number> = { G: 1, KG: 1000, LB: 500, ML: 1, L: 1000, UNIT: 1 };

/**
 * Phase 4A endpoints for the menu: availability (admin with portions, staff without quantities) and recipes.
 * Registered after `mockApi`, so it wins for these routes and falls back to it for everything else.
 * Product 10 starts with a recipe and no stock, 11 is linked to an article, 12 depends on an inactive article.
 */
async function mockMenu4A(page: Page, role: Role): Promise<{ requests: { method: string; path: string; body: unknown }[] }> {
  const log: { method: string; path: string; body: unknown }[] = [];
  const availability: Availability[] = [
    { productId: 10, productName: 'Sandwich', stockMode: 'RECIPE', portions: 0, available: false, reason: 'OUT_OF_STOCK', limitingItem: { itemId: 2, name: 'Harina de trigo para panadería' } },
    { productId: 11, productName: 'Café de origen', stockMode: 'ITEM', portions: 14, available: true, reason: null, limitingItem: { itemId: 1, name: 'Café de origen' } },
    { productId: 12, productName: 'Otro', stockMode: 'RECIPE', portions: 0, available: false, reason: 'ITEM_INACTIVE', limitingItem: { itemId: 4, name: 'Vasos desechables' } },
    { productId: 13, productName: 'Libre', stockMode: 'NONE', portions: null, available: true, reason: null, limitingItem: null },
  ];
  const recipes = new Map<number, RecipeLine[]>([
    [10, [{ inventoryItemId: 2, itemName: 'Harina de trigo para panadería', unitType: 'GRAM', unit: 'g', quantity: 250, itemActive: true }]],
  ]);
  const view = (id: number) => ({ productId: id, productName: availability.find((a) => a.productId === id)?.productName ?? '', lines: recipes.get(id) });
  await page.route('**/api/v1/**/availability', (route) => {
    if (route.request().url().includes('/menu/availability')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(availability.map((a) => ({ productId: a.productId, available: a.available, reason: a.reason }))) });
    }
    if (route.request().url().includes('/inventory/availability') && role === 'ADMIN') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(availability) });
    }
    return route.fallback();
  });
  // Real mode of every product (the administrator's form reads it, retired products included).
  await page.route('**/api/v1/inventory/product-modes', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(availability.map((a) => ({ productId: a.productId, stockMode: a.stockMode }))) }),
  );
  await page.route('**/api/v1/inventory/recipes**', (route) => {
    const request = route.request();
    const method = request.method();
    const id = Number(new URL(request.url()).pathname.split('/').pop());
    const body = method === 'PUT' ? request.postDataJSON() : null;
    log.push({ method, path: new URL(request.url()).pathname, body });
    const json = (status: number, payload: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
    if (method === 'GET') {
      return recipes.has(id) ? json(200, view(id)) : json(404, { status: 404, code: 'NOT_FOUND', detail: 'El producto no tiene receta.' });
    }
    if (method === 'PUT') {
      const entry = availability.find((a) => a.productId === id);
      if (entry?.stockMode === 'ITEM') {
        return json(409, { status: 409, code: 'MODE_CONFLICT', detail: 'El producto está vinculado a un artículo: quita primero el vínculo.' });
      }
      const lines = (body.lines as { inventoryItemId: number; quantity: number; unit?: string }[]).map((l) => {
        const item = INVENTORY.find((a) => a.id === l.inventoryItemId)!;
        return { inventoryItemId: item.id, itemName: item.name, unitType: item.unitType, unit: item.unit, quantity: Math.round(l.quantity * FACTORS[l.unit ?? 'UNIT']), itemActive: item.active };
      });
      recipes.set(id, lines);
      if (entry) Object.assign(entry, { stockMode: 'RECIPE', portions: 4, available: true, reason: null, limitingItem: { itemId: lines[0].inventoryItemId, name: lines[0].itemName } });
      return json(200, view(id));
    }
    if (method === 'DELETE') {
      recipes.delete(id);
      const entry = availability.find((a) => a.productId === id);
      if (entry) Object.assign(entry, { stockMode: 'NONE', portions: null, available: true, reason: null, limitingItem: null });
      return route.fulfill({ status: 204 });
    }
    return route.fallback();
  });
  return { requests: log };
}

async function openMenu4A(page: Page, role: Role) {
  await mockApi(page, role);
  const control = await mockMenu4A(page, role);
  await signInAs(page, role);
  await page.goto('/menu');
  await expect(page.getByTestId('product-row').first()).toBeVisible();
  return control;
}

const productRow = (page: Page, name: string) => page.getByTestId('product-row').filter({ hasText: name });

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
    await expect(dialog.getByTestId('stock-mode').locator('option')).toHaveText(['Sin control', 'Un artículo', 'Receta']);
    await expect(article).toHaveCount(0);
    await dialog.getByTestId('stock-mode').selectOption('ITEM');
    await expect(dialog.getByTestId('link-units')).toHaveCount(0);
    // Only active articles are offered, plus the placeholder.
    await expect(article.locator('option')).toHaveText([
      'Selecciona…',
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
    await edit.getByTestId('stock-mode').selectOption('NONE');
    await edit.getByTestId('save-product').click();
    await expect(edit).toBeHidden();
    await expect(cafe.getByTestId('product-link')).toHaveText('No controlado');
  });
});

test.describe('/menu stock modes, recipes and availability', () => {
  test('ADMIN sees badges, portions and the limiting article; the layout holds', async ({ page }, testInfo) => {
    await openMenu4A(page, 'ADMIN');
    await expect(page.getByTestId('product-unavailable')).toHaveText(['Agotado', 'Artículo inactivo']);
    await expect(productRow(page, 'Sandwich').getByTestId('product-portions')).toHaveText('0 porciones · limita: Harina de trigo para panadería');
    await expect(productRow(page, 'Café de origen').getByTestId('product-portions')).toHaveText('14 porciones · limita: Café de origen');
    await expect(productRow(page, 'Sandwich').getByTestId('product-link')).toHaveText('Receta');
    await expectNoHorizontalOverflow(page, 'menu availability admin');
    await expectTouchTargets(page, 'menu availability admin');
    await snap(page, testInfo, 'menu-availability-admin');
  });

  for (const role of ['WAITER', 'CASHIER', 'KITCHEN'] as const) {
    test(`${role} sees only the "Agotado" badge, no portions, no recipes`, async ({ page }) => {
      await openMenu4A(page, role);
      // Product 12 is retired, so the staff does not even list it.
      await expect(page.getByTestId('product-unavailable')).toHaveText(['Agotado']);
      await expect(page.getByTestId('product-portions')).toHaveCount(0);
      await expect(page.getByTestId('edit-recipe')).toHaveCount(0);
      await expect(page.getByTestId('product-link')).toHaveCount(0);
      await expectNoHorizontalOverflow(page, `menu availability ${role}`);
    });
  }

  test('the recipe editor creates a recipe (unit kg), the product becomes "Receta" and removing it goes back to "No controlado"', async ({ page }, testInfo) => {
    const control = await openMenu4A(page, 'ADMIN');
    // Product 13 is the fourth row of the mock list.
    const row = page.getByTestId('product-row').nth(3);
    await expect(row.getByTestId('product-link')).toHaveText('No controlado');
    await row.getByTestId('edit-recipe').click();
    const dialog = page.getByRole('dialog', { name: /Receta · / });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'recipe dialog');
    await expectTouchTargets(page, 'recipe dialog');

    await dialog.getByTestId('save-recipe').click();
    await expect(dialog.getByTestId('recipe-error')).toHaveText('Elige el artículo de cada ingrediente.');
    await dialog.getByTestId('recipe-item').selectOption({ label: 'Harina de trigo para panadería' });
    await expect(dialog.getByTestId('recipe-unit').locator('option')).toHaveText(['g', 'kg', 'lb']);
    await dialog.getByTestId('recipe-quantity').fill('0,25');
    await dialog.getByTestId('recipe-unit').selectOption('KG');
    await dialog.getByTestId('add-recipe-line').click();
    await dialog.getByTestId('recipe-item').nth(1).selectOption({ label: 'Harina de trigo para panadería' });
    await dialog.getByTestId('recipe-quantity').nth(1).fill('10');
    await dialog.getByTestId('save-recipe').click();
    await expect(dialog.getByTestId('recipe-error')).toHaveText('Un artículo solo puede aparecer una vez en la receta.');
    await expectNoHorizontalOverflow(page, 'recipe dialog with errors');
    await snap(page, testInfo, 'menu-recipe-dialog', false);
    await dialog.getByTestId('remove-recipe-line').nth(1).click();
    await dialog.getByTestId('save-recipe').click();
    await expect(dialog).toBeHidden();
    const put = control.requests.find((r) => r.method === 'PUT');
    expect(put?.body).toEqual({ lines: [{ inventoryItemId: 2, quantity: 0.25, unit: 'KG' }] });
    await expect(row.getByTestId('product-link')).toHaveText('Receta');
    await expect(row.getByTestId('product-portions')).toHaveText('4 porciones · limita: Harina de trigo para panadería');

    await row.getByTestId('edit-recipe').click();
    await expect(dialog.getByTestId('recipe-quantity')).toHaveValue('250');
    await dialog.getByTestId('delete-recipe').click();
    await expect(dialog).toBeHidden();
    await expect(row.getByTestId('product-link')).toHaveText('No controlado');
    expect(control.requests.some((r) => r.method === 'DELETE')).toBe(true);
  });

  test('MODE_CONFLICT: a linked product cannot take a recipe (server) and the form explains each switch', async ({ page }, testInfo) => {
    await openMenu4A(page, 'ADMIN');
    const cafe = productRow(page, 'Café de origen');
    await cafe.getByTestId('edit-recipe').click();
    const recipe = page.getByRole('dialog', { name: /Receta · / });
    await recipe.getByTestId('recipe-item').selectOption({ label: 'Harina de trigo para panadería' });
    await recipe.getByTestId('recipe-quantity').fill('100');
    await recipe.getByTestId('save-recipe').click();
    await expect(recipe.getByTestId('recipe-error')).toContainText('vinculado a un artículo');
    await expect(recipe).toBeVisible();
    await recipe.getByRole('button', { name: 'Cancelar' }).click();

    await cafe.getByTestId('edit-product').click();
    const form = page.getByRole('dialog', { name: 'Editar producto' });
    await expect(form.getByTestId('stock-mode')).toHaveValue('ITEM');
    await form.getByTestId('stock-mode').selectOption('RECIPE');
    await form.getByTestId('save-product').click();
    await expect(form.getByTestId('error-mode')).toContainText('quita primero el vínculo');
    await expectNoHorizontalOverflow(page, 'product form mode conflict');
    await expectTouchTargets(page, 'product form mode conflict');
    await snap(page, testInfo, 'menu-product-mode-conflict', false);
    await form.getByRole('button', { name: 'Cancelar' }).click();

    await page.getByTestId('product-row').first().getByTestId('edit-product').click();
    await expect(form.getByTestId('stock-mode')).toHaveValue('RECIPE');
    await form.getByTestId('stock-mode').selectOption('ITEM');
    await form.getByTestId('link-article').selectOption({ label: 'Leche entera' });
    await form.getByTestId('save-product').click();
    await expect(form.getByTestId('error-mode')).toContainText('quítala primero');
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
