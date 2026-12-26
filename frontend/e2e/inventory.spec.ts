import { Page } from '@playwright/test';
import {
  ApiArticle,
  ApiMovement,
  INVENTORY,
  INVENTORY_MOVES,
  PRODUCT_LINKS,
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


const FACTORS: Record<string, number> = { G: 1, KG: 1000, LB: 500, ML: 1, L: 1000, UNIT: 1 };
const UNIT_TYPE_OF: Record<string, string> = { G: 'GRAM', KG: 'GRAM', LB: 'GRAM', ML: 'MILLILITER', L: 'MILLILITER', UNIT: 'UNIT' };

type Item = ApiArticle & { minStock: number | null };
interface Presentation {
  id: number;
  itemId: number;
  name: string;
  baseQuantity: number;
  baseLabel: string;
  active: boolean;
}
interface Recorded {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  key: string | null;
}

/** What a test can do to the fake server: read what it received and simulate a movement made by someone else. */
interface InventoryControl {
  requests: Recorded[];
  /** Applied to the stock right before the next count is compared (a concurrent movement by another user). */
  concurrentDelta: number;
}

/**
 * Self-contained mock of `/api/v1/inventory/**` with the Phase 4A contract (units, presentations, reason codes,
 * counts with `expectedBefore`, `COUNT_STALE`, minimum stock and alerts). Registered after `mockApi`, so it wins.
 */
async function mockInventory(page: Page): Promise<InventoryControl> {
  const items: Item[] = structuredClone(INVENTORY).map((a) => ({ ...a, minStock: a.id === 2 ? 3000 : null }));
  const moves: ApiMovement[] & Record<string, unknown>[] = structuredClone(INVENTORY_MOVES) as never;
  let links = structuredClone(PRODUCT_LINKS);
  const presentations: Presentation[] = [{ id: 1, itemId: 2, name: 'bulto', baseQuantity: 50000, baseLabel: '50 kg', active: true }];
  const ctl: InventoryControl = { requests: [], concurrentDelta: 0 };
  let nextId = 100;
  const itemOf = (id: number) => items.find((a) => a.id === id);
  const levelOf = (a: Item) => (a.minStock === null || !a.active ? null : a.quantityOnHand === 0 ? 'OUT' : a.quantityOnHand < a.minStock ? 'LOW' : null);
  const view = (a: Item) => ({ ...a, linkedProductCount: links.filter((l) => l.inventoryItemId === a.id).length, lowLevel: levelOf(a) });
  const baseLabel = (a: { unitType: string; unit: string }, base: number) =>
    a.unitType === 'UNIT' ? `${base} ${a.unit}` : base >= 1000 ? `${base / 1000} ${a.unitType === 'GRAM' ? 'kg' : 'l'}` : `${base} ${a.unitType === 'GRAM' ? 'g' : 'ml'}`;
  const toBase = (quantity: number, unit: string) => {
    const value = quantity * (FACTORS[unit] ?? 1);
    return Math.abs(value - Math.round(value)) < 1e-9 ? Math.round(value) : null;
  };

  await page.route('**/api/v1/inventory/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const body = method === 'GET' || method === 'DELETE' ? null : (request.postDataJSON() as Record<string, unknown>);
    ctl.requests.push({ method, path, body, key: request.headers()['idempotency-key'] ?? null });
    const json = (status: number, payload: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
    const problem = (status: number, code: string, detail: string, extra: object = {}) => json(status, { status, code, detail, ...extra });

    if (path.endsWith('/inventory/units') && method === 'GET') {
      return json(200, Object.entries(FACTORS).map(([unit, factor]) => ({ unit, unitType: UNIT_TYPE_OF[unit], factor })));
    }
    if (path.endsWith('/inventory/alerts') && method === 'GET') {
      return json(
        200,
        items
          .filter((a) => levelOf(a))
          .map((a) => ({ itemId: a.id, name: a.name, unitType: a.unitType, unit: a.unit, quantityOnHand: a.quantityOnHand, minStock: a.minStock, level: levelOf(a) })),
      );
    }
    if (path.endsWith('/inventory/items') && method === 'GET') {
      return json(200, items.map(view));
    }
    if (path.endsWith('/inventory/items') && method === 'POST') {
      if (items.some((a) => a.name.toLowerCase() === String(body?.name).trim().toLowerCase())) {
        return problem(409, 'DUPLICATE', 'Ya existe un artículo con ese nombre.');
      }
      const created: Item = { id: nextId++, name: String(body?.name), itemType: body?.itemType as never, unitType: body?.unitType as never, unit: String(body?.unit), active: true, quantityOnHand: 0, linkedProductCount: 0, minStock: null };
      items.push(created);
      return json(201, view(created));
    }
    if (path.endsWith('/inventory/movements') && method === 'GET') {
      const itemId = Number(url.searchParams.get('itemId'));
      const all = moves.filter((m) => !itemId || m.itemId === itemId).sort((a, b) => b.id - a.id);
      return json(200, { content: all, page: 0, size: 10, totalElements: all.length, totalPages: 1 });
    }
    const active = path.match(/\/inventory\/items\/(\d+)\/active$/);
    if (active && method === 'PATCH') {
      const item = itemOf(Number(active[1]));
      if (!item) return problem(404, 'NOT_FOUND', 'No existe el artículo.');
      item.active = Boolean(body?.active);
      return json(200, view(item));
    }
    const presList = path.match(/\/inventory\/items\/(\d+)\/presentations$/);
    if (presList && method === 'GET') {
      return json(200, presentations.filter((p) => p.itemId === Number(presList[1])));
    }
    const presWrite = path.match(/\/inventory\/items\/(\d+)\/presentations(?:\/(\d+)(\/active)?)?$/);
    if (presWrite && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      const item = itemOf(Number(presWrite[1]));
      if (!item) return problem(404, 'NOT_FOUND', 'No existe el artículo.');
      if (presWrite[3]) {
        const found = presentations.find((p) => p.id === Number(presWrite[2]));
        if (found) found.active = Boolean(body?.active);
        return json(200, found);
      }
      const base = toBase(Number(body?.quantity), String(body?.unit ?? 'UNIT'));
      if (base === null || base < 1) return problem(422, 'QUANTITY_NOT_EXACT', 'La cantidad no es exacta.');
      const id = Number(presWrite[2] ?? 0);
      if (presentations.some((p) => p.itemId === item.id && p.id !== id && p.name.toLowerCase() === String(body?.name).toLowerCase())) {
        return problem(409, 'DUPLICATE_PRESENTATION', 'Duplicada.');
      }
      const existing = presentations.find((p) => p.id === id);
      if (existing) {
        Object.assign(existing, { name: String(body?.name), baseQuantity: base, baseLabel: baseLabel(item, base) });
        return json(200, existing);
      }
      const created: Presentation = { id: nextId++, itemId: item.id, name: String(body?.name), baseQuantity: base, baseLabel: baseLabel(item, base), active: true };
      presentations.push(created);
      return json(201, created);
    }
    const movement = path.match(/\/inventory\/items\/(\d+)\/movements$/);
    if (movement && method === 'POST') {
      const item = itemOf(Number(movement[1]));
      if (!item || !body) return problem(404, 'NOT_FOUND', 'No existe el artículo.');
      const type = body.type as ApiMovement['type'];
      if (!item.active && type !== 'ADJUSTMENT') {
        return problem(409, 'ITEM_INACTIVE', 'El artículo está inactivo: solo admite ajustes.');
      }
      const unit = String(body.unit ?? 'UNIT');
      const common = { id: nextId++, itemId: item.id, itemName: item.name, type, reason: (body.reason as string) || null, reasonCode: body.reasonCode, userId: 1, userName: 'Administrador demo', createdAt: new Date().toISOString() };
      if (type === 'ADJUSTMENT') {
        item.quantityOnHand += ctl.concurrentDelta;
        ctl.concurrentDelta = 0;
        const expected = toBase(Number(body.expectedBefore), unit);
        const counted = toBase(Number(body.counted), unit);
        if (expected === null || counted === null) return problem(422, 'QUANTITY_NOT_EXACT', 'La cantidad no es exacta.');
        if (expected !== item.quantityOnHand) {
          return problem(409, 'COUNT_STALE', 'El inventario cambió mientras contabas.', { currentQuantity: item.quantityOnHand, expectedBefore: expected });
        }
        if (counted === expected) return problem(422, 'FIELD_NOT_ALLOWED', 'El conteo no cambia la existencia.');
        item.quantityOnHand = counted;
        const created = { ...common, quantityChange: counted - expected, quantityAfter: counted, expectedBefore: expected, counted, difference: counted - expected, inputLabel: baseLabel(item, counted) };
        moves.push(created as never);
        return json(201, created);
      }
      const presentation = presentations.find((p) => p.id === body.presentationId);
      const base = presentation ? Number(body.quantity) * presentation.baseQuantity : toBase(Number(body.quantity), unit);
      if (base === null || base < 1) return problem(422, 'QUANTITY_NOT_EXACT', 'La cantidad no equivale a un entero de unidades base.');
      const after = type === 'ENTRY' ? item.quantityOnHand + base : item.quantityOnHand - base;
      if (after < 0) {
        return problem(409, 'INSUFFICIENT_STOCK', `Existencia insuficiente. Hay ${item.quantityOnHand} y se piden ${base}.`);
      }
      const change = after - item.quantityOnHand;
      item.quantityOnHand = after;
      const inputLabel = presentation ? `${body.quantity} ${presentation.name}` : `${body.quantity} ${unit.toLowerCase()}`;
      const created = { ...common, quantityChange: change, quantityAfter: after, inputLabel };
      moves.push(created as never);
      return json(201, created);
    }
    const edit = path.match(/\/inventory\/items\/(\d+)$/);
    if (edit && method === 'PATCH') {
      const item = itemOf(Number(edit[1]));
      if (!item || !body) return problem(404, 'NOT_FOUND', 'No existe el artículo.');
      if (items.some((a) => a.id !== item.id && a.name.toLowerCase() === String(body.name).trim().toLowerCase())) {
        return problem(409, 'DUPLICATE', 'Ya existe un artículo con ese nombre.');
      }
      if (body.unitType !== item.unitType && moves.some((m) => m.itemId === item.id)) {
        return problem(409, 'UNIT_TYPE_LOCKED', 'El artículo ya tiene movimientos: no se puede cambiar su unidad base.');
      }
      // PATCH replaces the whole body: no minStock clears it.
      const min = body.minStock == null ? null : toBase(Number(body.minStock), String(body.minStockUnit ?? 'UNIT'));
      Object.assign(item, { name: String(body.name), itemType: body.itemType, unitType: body.unitType, unit: String(body.unit), minStock: min });
      return json(200, view(item));
    }
    if (path.endsWith('/inventory/product-links') && method === 'GET') {
      return json(200, links);
    }
    const linkRoute = path.match(/\/inventory\/product-links\/(\d+)$/);
    if (linkRoute && method === 'PUT') {
      links = links.filter((l) => l.productId !== Number(linkRoute[1]));
      links.push({ productId: Number(linkRoute[1]), productName: 'Producto', inventoryItemId: Number(body?.inventoryItemId), inventoryItemName: itemOf(Number(body?.inventoryItemId))?.name ?? '', unitsPerSale: Number(body?.unitsPerSale) });
      return json(200, links[links.length - 1]);
    }
    if (linkRoute && method === 'DELETE') {
      links = links.filter((l) => l.productId !== Number(linkRoute[1]));
      return route.fulfill({ status: 204 });
    }
    return route.fallback();
  });
  return ctl;
}

async function open(page: Page, role: Role, path: string, ready: string): Promise<InventoryControl> {
  await mockApi(page, role);
  const control = await mockInventory(page);
  await signInAs(page, role);
  await page.goto(path);
  await expect(page.getByTestId(ready).first()).toBeVisible();
  return control;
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
    await expect(page.getByTestId('inventory-quantity')).toHaveText(['14 bolsa de 500 g', /2,5 kg/, '0 botella', '3 paquete', '8 l']);
    await expect(page.getByTestId('inventory-min')).toHaveText(['Mínimo: 3 kg']);
    await expect(page.getByTestId('inventory-low')).toHaveText(['Stock bajo']);
    await expect(page.getByTestId('stat-alerts')).toHaveText('1');
    await expect(page.getByTestId('alert-row')).toHaveCount(1);
    await expect(page.getByTestId('alert-detail')).toHaveText('2,5 kg de mínimo 3 kg');
    await expectNoHorizontalOverflow(page, 'inventory alerts');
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
    await expect(rowOf(page, 'Leche entera').getByTestId('inventory-quantity')).toHaveText('8 kg');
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
    await expect(dialog.getByTestId('movement-preview')).toHaveText('-4 bolsa de 500 g · quedará en 10 bolsa de 500 g');
    await dialog.getByTestId('movement-reason').fill('Consumo del día');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Café de origen').getByTestId('inventory-quantity')).toHaveText('10 bolsa de 500 g');
  });

  test('a movement on a GRAM ingredient shows and uses grams', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Harina').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento · Harina/ });
    await expect(dialog.getByTestId('movement-stock')).toHaveText('Existencia actual: 2,5 kg');
    await dialog.getByTestId('movement-quantity').fill('500');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('+500 g · quedará en 3 kg');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Harina').getByTestId('inventory-quantity')).toContainText('3 kg');
  });

  test('an adjustment is a physical count: theoretical stock, counted amount, difference preview and the server result', async ({ page }, testInfo) => {
    const control = await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento/ });
    await dialog.getByTestId('movement-type').selectOption('ADJUSTMENT');
    await expect(dialog.getByTestId('movement-stock')).toHaveText('Existencia teórica: 14 bolsa de 500 g');
    await expect(dialog.getByTestId('movement-reason-code').locator('option')).toHaveText(['Otro']);
    await dialog.getByTestId('movement-quantity').fill('9');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('Diferencia: -5 bolsa de 500 g · quedará en 9 bolsa de 500 g');
    await expect(dialog.getByTestId('save-movement')).toHaveText('Confirmar conteo');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('error-reason')).toBeVisible();
    await dialog.getByTestId('movement-reason').fill('Conteo físico semanal');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('count-result')).toBeVisible();
    await expect(dialog.getByTestId('result-expected')).toHaveText('14 bolsa de 500 g');
    await expect(dialog.getByTestId('result-counted')).toHaveText('9 bolsa de 500 g');
    await expect(dialog.getByTestId('result-difference')).toHaveText('-5 bolsa de 500 g');
    await expect(dialog.getByTestId('result-after')).toHaveText('9 bolsa de 500 g');
    await expectNoHorizontalOverflow(page, 'count result');
    await snap(page, testInfo, 'inventory-count-result', false);

    const sent = control.requests.find((r) => r.method === 'POST' && r.path.endsWith('/items/1/movements'));
    expect(sent?.body).toEqual({ type: 'ADJUSTMENT', reasonCode: 'OTHER', reason: 'Conteo físico semanal', expectedBefore: 14, counted: 9, unit: 'UNIT' });
    expect(sent?.body).not.toHaveProperty('quantity');

    await dialog.getByTestId('close-count').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Café de origen').getByTestId('inventory-quantity')).toHaveText('9 bolsa de 500 g');
  });

  test('COUNT_STALE: the dialog stays open, shows the new theoretical stock and the second confirmation uses a new key and expectedBefore', async ({ page }, testInfo) => {
    const control = await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento/ });
    await dialog.getByTestId('movement-type').selectOption('ADJUSTMENT');
    await dialog.getByTestId('movement-quantity').fill('10');
    await dialog.getByTestId('movement-reason').fill('Conteo semanal');

    control.concurrentDelta = 3; // someone registers an entry of 3 while the administrator counts
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('count-stale')).toContainText('El inventario cambió mientras contabas');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('movement-stock')).toHaveText('Existencia teórica: 17 bolsa de 500 g');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('Diferencia: -7 bolsa de 500 g · quedará en 10 bolsa de 500 g');
    await expect(dialog.getByTestId('movement-quantity')).toHaveValue('10');
    await expect(dialog.getByTestId('save-movement')).toHaveText('Confirmar conteo');
    await expectNoHorizontalOverflow(page, 'count stale');
    await expectTouchTargets(page, 'count stale');
    await snap(page, testInfo, 'inventory-count-stale', false);
    // Nothing was retried by itself: one attempt so far, and the stock on the list is untouched by the dialog.
    const attempts = () => control.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/items/1/movements'));
    expect(attempts()).toHaveLength(1);

    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('count-result')).toBeVisible();
    await expect(dialog.getByTestId('result-expected')).toHaveText('17 bolsa de 500 g');
    await expect(dialog.getByTestId('result-difference')).toHaveText('-7 bolsa de 500 g');
    expect(attempts()).toHaveLength(2);
    const [first, second] = attempts();
    expect(first.key).toBeTruthy();
    expect(second.key).toBeTruthy();
    expect(second.key).not.toBe(first.key);
    expect(first.body).toMatchObject({ expectedBefore: 14, counted: 10 });
    expect(second.body).toMatchObject({ expectedBefore: 17, counted: 10 });
  });

  test('the reason catalog changes with the type and a count equal to the theoretical stock is refused', async ({ page }) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Café de origen').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento/ });
    const reasons = dialog.getByTestId('movement-reason-code').locator('option');
    await expect(reasons).toHaveText(['Compra', 'Otro']);
    await dialog.getByTestId('movement-type').selectOption('EXIT');
    await expect(reasons).toHaveText(['Desperdicio', 'Otro']);
    await dialog.getByTestId('movement-type').selectOption('ADJUSTMENT');
    await expect(reasons).toHaveText(['Otro']);
    await dialog.getByTestId('movement-quantity').fill('14');
    await dialog.getByTestId('movement-reason').fill('Conteo');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('error-quantity')).toContainText('no hay nada que ajustar');
    await expect(dialog).toBeVisible();
  });

  test('units: pounds show their equivalence, are converted exactly and more than 3 decimals are refused', async ({ page }, testInfo) => {
    const control = await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Harina').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento · Harina/ });
    await expect(dialog.getByTestId('movement-unit').locator('option')).toHaveText(['g', 'kg', 'lb']);
    await expect(dialog.getByTestId('pound-note')).toHaveText('1 lb = 500 g');
    await expectNoHorizontalOverflow(page, 'movement dialog units');
    await expectTouchTargets(page, 'movement dialog units');
    await snap(page, testInfo, 'inventory-movement-units', false);

    await dialog.getByTestId('movement-unit').selectOption('LB');
    await dialog.getByTestId('movement-quantity').fill('0,0001');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('error-quantity')).toContainText('hasta 3 decimales');
    await dialog.getByTestId('movement-quantity').fill('0,25');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('+125 g · quedará en 2,625 kg');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    const sent = control.requests.find((r) => r.method === 'POST' && r.path.endsWith('/items/2/movements'));
    expect(sent?.body).toEqual({ type: 'ENTRY', reasonCode: 'PURCHASE', quantity: 0.25, unit: 'LB' });
  });

  test('a purchase presentation registers N packages and the history shows reason, typed amount and counts', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Harina').getByTestId('register-movement').click();
    const dialog = page.getByRole('dialog', { name: /Movimiento · Harina/ });
    await expect(dialog.getByTestId('movement-presentation').locator('option')).toHaveText(['Sin presentación (por unidad)', 'bulto (50 kg)']);
    await dialog.getByTestId('movement-presentation').selectOption({ label: 'bulto (50 kg)' });
    await expect(dialog.getByTestId('movement-unit')).toHaveCount(0);
    await dialog.getByTestId('movement-quantity').fill('2');
    await expect(dialog.getByTestId('movement-preview')).toHaveText('+100 kg · quedará en 102,5 kg');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Harina').getByTestId('inventory-quantity')).toContainText('102,5 kg');

    await rowOf(page, 'Harina').getByTestId('register-movement').click();
    await dialog.getByTestId('movement-type').selectOption('ADJUSTMENT');
    await dialog.getByTestId('movement-quantity').fill('100');
    await dialog.getByTestId('movement-unit').selectOption('KG');
    await dialog.getByTestId('movement-reason').fill('Conteo de bodega');
    await dialog.getByTestId('save-movement').click();
    await expect(dialog.getByTestId('result-difference')).toHaveText('-2,5 kg');
    await dialog.getByTestId('close-count').click();

    await rowOf(page, 'Harina').getByTestId('view-history').click();
    const history = page.getByRole('dialog', { name: /Historial · Harina/ });
    await expect(history.getByTestId('move-reason-code')).toHaveText(['Motivo: Otro', 'Motivo: Compra']);
    await expect(history.getByTestId('move-input')).toHaveText(['Registrado como: 100 kg', 'Registrado como: 2 bulto']);
    await expect(history.getByTestId('move-count')).toHaveText('Teórica 102,5 kg · contada 100 kg · diferencia -2,5 kg');
    await expectNoHorizontalOverflow(page, 'history with counts');
    await snap(page, testInfo, 'inventory-history-counts', false);
  });

  test('the presentations manager lists, creates and deactivates presentations without overflow', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await rowOf(page, 'Harina').getByTestId('manage-presentations').click();
    const dialog = page.getByRole('dialog', { name: /Presentaciones · Harina/ });
    await expect(dialog.getByTestId('presentation-name')).toHaveText(['bulto']);
    await expect(dialog.getByTestId('presentation-base')).toHaveText(['50 kg']);
    await dialog.getByTestId('new-presentation').click();
    await expectNoHorizontalOverflow(page, 'presentations form');
    await expectTouchTargets(page, 'presentations form');
    await snap(page, testInfo, 'inventory-presentations', false);
    await dialog.getByTestId('presentation-name-input').fill('costal');
    await dialog.getByTestId('presentation-quantity').fill('25');
    await dialog.getByTestId('presentation-unit').selectOption('KG');
    await dialog.getByTestId('save-presentation').click();
    await expect(dialog.getByTestId('presentation-name')).toHaveText(['bulto', 'costal']);
    await expect(dialog.getByTestId('presentation-base')).toHaveText(['50 kg', '25 kg']);
    await dialog.getByTestId('new-presentation').click();
    await dialog.getByTestId('presentation-name-input').fill('Bulto');
    await dialog.getByTestId('presentation-quantity').fill('5');
    await dialog.getByTestId('save-presentation').click();
    await expect(dialog.getByTestId('presentation-error')).toContainText('Ya existe una presentación');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await dialog.getByTestId('toggle-presentation').first().click();
    await expect(dialog.getByTestId('presentation-status')).toHaveText(['Inactiva', 'Activa']);
  });

  test('the article form sets the minimum with a unit (kg) and the alert counter follows it', async ({ page }) => {
    const control = await open(page, 'ADMIN', '/inventario', 'inventory-row');
    await expect(page.getByTestId('stat-alerts')).toHaveText('1');
    await rowOf(page, 'Harina').getByTestId('edit-article').click();
    const dialog = page.getByRole('dialog', { name: 'Editar artículo' });
    await expect(dialog.getByTestId('article-min-stock')).toHaveValue('3000');
    await expect(dialog.getByTestId('article-min-unit').locator('option')).toHaveText(['g', 'kg', 'lb']);
    await dialog.getByTestId('article-min-stock').fill('2');
    await dialog.getByTestId('article-min-unit').selectOption('KG');
    await dialog.getByTestId('save-article').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('stat-alerts')).toHaveText('0');
    await expect(rowOf(page, 'Harina').getByTestId('inventory-min')).toHaveText('Mínimo: 2 kg');
    const patch = control.requests.find((r) => r.method === 'PATCH' && r.path.endsWith('/items/2'));
    expect(patch?.body).toMatchObject({ minStock: 2, minStockUnit: 'KG' });

    // Clearing the field sends no minimum at all (PATCH replaces the body), so the alert and the line go away.
    await rowOf(page, 'Harina').getByTestId('edit-article').click();
    await dialog.getByTestId('article-min-stock').fill('');
    await dialog.getByTestId('save-article').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Harina').getByTestId('inventory-min')).toHaveCount(0);
    const cleared = control.requests.filter((r) => r.method === 'PATCH' && r.path.endsWith('/items/2')).at(-1);
    expect(cleared?.body).not.toHaveProperty('minStock');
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
    await dialog.getByTestId('close-count').click();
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
      await open(page, role, role === 'KITCHEN' ? '/cocina' : '/mesas', role === 'KITCHEN' ? 'ticket' : role === 'WAITER' ? 'table-tile' : 'table-row');
      await expect(page.getByRole('link', { name: 'Inventario' })).toHaveCount(0);
      await page.goto('/inventario');
      await expect(page).not.toHaveURL(/\/inventario/);
    });
  }
});
