import { Page } from '@playwright/test';
import { MockProductCost, Role, costingSeed, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, signInAs, snap, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/costos', costing: MockProductCost[] = costingSeed()): Promise<void> {
  await mockApi(page, role, { costing });
  await signInAs(page, role);
  await page.goto(path);
}

const rowOf = (page: Page, name: string) => page.getByTestId('cost-row').filter({ has: page.getByTestId('cost-name').filter({ hasText: new RegExp(`^${name}$`) }) });

test.describe('admin: costs', () => {
  test('lists every product with price, estimated cost, margin and state; nothing is flagged by margin', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN');
    await expect(page.getByRole('heading', { name: 'Costos', level: 1 })).toBeVisible();
    await expect(page.getByTestId('cost-row')).toHaveCount(5);
    await expect(page.getByTestId('cost-name')).toHaveText(['Arepa rellena', 'Buñuelo', 'Empanada', 'Sopa del día', 'Tinto']);

    const arepa = rowOf(page, 'Arepa rellena');
    await expect(arepa.getByTestId('cost-price')).toContainText('8.000,00');
    await expect(arepa.getByTestId('cost-cost')).toContainText('950,00');
    await expect(arepa.getByTestId('cost-margin')).toContainText('7.050,00');
    await expect(arepa.getByTestId('cost-margin-percent')).toContainText('88,13 %');
    await expect(arepa.getByTestId('cost-status')).toHaveText('Completo');

    const empanada = rowOf(page, 'Empanada');
    await expect(empanada.getByTestId('cost-cost')).toContainText('Mínimo');
    await expect(empanada.getByTestId('cost-cost')).toContainText('680,00');
    await expect(empanada.getByTestId('cost-margin')).toHaveText('No disponible');
    await expect(empanada.getByTestId('cost-margin-percent')).toHaveText('No disponible');
    await expect(empanada.getByTestId('cost-missing')).toHaveText('1 insumo sin costo');

    await expect(rowOf(page, 'Tinto').getByTestId('cost-status')).toHaveText('Sin control de inventario');
    await expect(rowOf(page, 'Tinto').getByTestId('cost-cost')).toHaveText('No disponible');
    await expect(rowOf(page, 'Sopa del día').getByTestId('cost-status')).toHaveText('Sin receta');
    await expect(page.locator('.pill.danger')).toHaveCount(0);

    await expectNoHorizontalOverflow(page, 'costs');
    await expectTouchTargets(page, 'costs');
    await snap(page, testInfo, 'costs');
  });

  test('sorts by margin from the server, with the products that have no margin always last', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await page.getByTestId('cs-sort').selectOption('margin');
    await page.getByTestId('cs-direction').selectOption('desc');
    await expect(page.getByTestId('cost-name')).toHaveText(['Arepa rellena', 'Buñuelo', 'Empanada', 'Sopa del día', 'Tinto']);
    await page.getByTestId('cs-direction').selectOption('asc');
    await expect(page.getByTestId('cost-name')).toHaveText(['Buñuelo', 'Arepa rellena', 'Empanada', 'Sopa del día', 'Tinto']);
    await page.getByTestId('cs-sort').selectOption('marginPercent');
    await page.getByTestId('cs-direction').selectOption('desc');
    await expect(page.getByTestId('cost-name').first()).toHaveText('Arepa rellena');
  });

  test('filters by calculation state and searches by name', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await page.getByTestId('cs-status').selectOption('INCOMPLETE');
    await expect(page.getByTestId('cost-row')).toHaveCount(1);
    await expect(page.getByTestId('cost-name')).toHaveText('Empanada');
    await page.getByTestId('cs-status').selectOption('ALL');
    await page.getByTestId('cs-search').fill('bu');
    await page.getByTestId('cs-apply').click();
    await expect(page.getByTestId('cost-name')).toHaveText('Buñuelo');
    await page.getByTestId('cs-search').fill('zzz');
    await page.getByTestId('cs-apply').click();
    await expect(page.getByTestId('cs-empty')).toContainText('Ningún producto coincide');
    await page.getByTestId('cs-clear').click();
    await expect(page.getByTestId('cost-row')).toHaveCount(5);
  });

  test('pages on the server', async ({ page }) => {
    await openAs(page, 'ADMIN', '/costos', costingSeed(20)); // 25 products
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–10 de 25');
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 11–20 de 25');
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–25 de 25');
  });

  test('the detail shows the ingredient breakdown and, when incomplete, which ingredient has no cost', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN');
    await rowOf(page, 'Arepa rellena').getByTestId('cost-detail').click();
    const dialog = page.getByRole('dialog', { name: /Costo · Arepa rellena/ });
    await expect(dialog.getByTestId('cd-estimated')).toContainText('estimados');
    await expect(dialog.getByTestId('cd-price')).toContainText('8.000,00');
    await expect(dialog.getByTestId('cd-cost')).toContainText('950,00');
    await expect(dialog.getByTestId('cd-margin')).toContainText('7.050,00');
    await expect(dialog.getByTestId('cd-margin-percent')).toContainText('88,13 %');
    await expect(dialog.getByTestId('cd-item')).toHaveText(['Harina de trigo para panadería', 'Leche entera']);
    await expect(dialog.getByTestId('cd-quantity')).toHaveText(['200 g', '30 ml']);
    await expect(dialog.getByTestId('cd-unit-cost').first()).toContainText('3,40 / g');
    await expect(dialog.getByTestId('cd-line-cost')).toContainText(['680,00', '270,00']);
    await expect(dialog.getByTestId('cd-source').first()).toContainText('Compra #1');
    await expectNoHorizontalOverflow(page, 'cost detail');
    await expectTouchTargets(page, 'cost detail');
    await snap(page, testInfo, 'costs-detail', false);
    await dialog.getByRole('button', { name: 'Cerrar' }).first().click();

    await rowOf(page, 'Empanada').getByTestId('cost-detail').click();
    const incomplete = page.getByRole('dialog', { name: /Costo · Empanada/ });
    await expect(incomplete.getByTestId('cd-margin')).toHaveText('No disponible');
    await expect(incomplete.getByTestId('cd-status')).toHaveText('Incompleto');
    await expect(incomplete.getByTestId('cd-ingredient').nth(1)).toContainText('Sin costo');
    await expect(incomplete.getByTestId('cd-ingredient-status').nth(1)).toHaveText('Sin compras recibidas');
    await snap(page, testInfo, 'costs-detail-incomplete', false);
  });

  test('is read-only: the API refuses any write', async ({ page }) => {
    await openAs(page, 'ADMIN');
    const statuses = await page.evaluate(async () => {
      const send = async (method: string, url: string) => (await fetch(url, { method })).status;
      return [await send('POST', '/api/v1/costing/products'), await send('PUT', '/api/v1/costing/products/1'), await send('DELETE', '/api/v1/costing/products/1')];
    });
    expect(statuses).toEqual([405, 405, 405]);
  });
});

test.describe('other roles cannot use costs', () => {
  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    test(`${role}: no menu entry, the route redirects and the API answers 403`, async ({ page }) => {
      await openAs(page, role);
      await expect(page).not.toHaveURL(/costos/);
      await expect(page.getByRole('link', { name: 'Costos' })).toHaveCount(0);
      const statuses = await page.evaluate(async () => [(await fetch('/api/v1/costing/products')).status, (await fetch('/api/v1/costing/products/1')).status]);
      expect(statuses).toEqual([403, 403]);
    });
  }
});
