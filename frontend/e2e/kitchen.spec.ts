import { Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, showStatus, signInAs, snap, test } from './fixtures';

const NOW = Date.now();
const iso = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

/** Kitchen board of the fake backend: one fresh ticket with a note, one 16 minutes old with a READY dish already alerted. */
async function openBoard(page: Page): Promise<{ patches: unknown[] }> {
  await mockApi(page, 'KITCHEN');
  const patches: unknown[] = [];
  const statuses = new Map<number, string>([[21, 'PENDING']]);
  await page.route('**/api/v1/kitchen/board', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        serverTime: new Date().toISOString(),
        tickets: [
          { commandId: 7, sequence: 1, table: 4, sentAt: iso(2), items: [{ id: 21, product: 'Hamburguesa especial', quantity: 1, note: 'SIN CEBOLLA', status: statuses.get(21), readyAt: null }] },
          { commandId: 6, sequence: 2, table: 2, sentAt: iso(16), items: [{ id: 30, product: 'Trucha', quantity: 2, note: null, status: 'READY', readyAt: iso(1), alert: { status: 'RECEIVED', recipient: 'Laura Gómez' } }] },
        ],
      }),
    }),
  );
  await page.route('**/api/v1/items/21/status', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const body = route.request().postDataJSON();
    patches.push(body);
    statuses.set(21, body.to);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 21, status: body.to }) });
  });
  await signInAs(page, 'KITCHEN');
  await page.goto('/cocina');
  return { patches };
}

test.describe('kitchen board', () => {
  test('shows tickets colored by age, the highlighted note and the alert state, without prices', async ({ page }, testInfo) => {
    await openBoard(page);
    await expect(page.getByTestId('ticket')).toHaveCount(2);
    await expect(page.getByTestId('ticket').first()).toHaveAttribute('data-age', 'normal');
    await expect(page.getByTestId('ticket').nth(1)).toHaveAttribute('data-age', 'done');
    await expect(page.getByTestId('ticket-note')).toContainText('SIN CEBOLLA');
    await expect(page.getByTestId('item-alert')).toContainText('Laura Gómez');
    await expect(page.locator('main')).not.toContainText('$');
    await expectNoHorizontalOverflow(page, 'kitchen board');
    await snap(page, testInfo, 'kitchen-board');
  });

  test('Iniciar sends the transition and the dish moves to "En preparación"', async ({ page }) => {
    const { patches } = await openBoard(page);
    await page.getByTestId('advance').click();
    await expect(page.getByTestId('ticket-item').first()).toHaveAttribute('data-status', 'IN_PREPARATION');
    expect(patches).toEqual([{ from: 'PENDING', to: 'IN_PREPARATION' }]);
    await expect(page.getByTestId('advance')).toContainText('Marcar listo');
    await showStatus(page, 'IN_PREPARATION');
    await expect(page.getByTestId('column-IN_PREPARATION').getByTestId('ticket-item')).toBeVisible();
  });

  test('the "Listo" column shows only the ready dishes', async ({ page }) => {
    await openBoard(page);
    await showStatus(page, 'READY');
    const ready = page.getByTestId('column-READY');
    await expect(ready.getByTestId('ticket')).toHaveCount(1);
    await expect(ready.getByTestId('ticket-item')).toHaveAttribute('data-status', 'READY');
    await expect(ready.getByTestId('ticket-item')).toBeVisible();
    // With tabs, choosing one hides the others.
    if (await page.getByTestId('tab-READY').isVisible()) await expect(page.getByTestId('column-PENDING')).toBeHidden();
  });

  test('touch targets are large enough', async ({ page }) => {
    await openBoard(page);
    await expectTouchTargets(page, 'kitchen board');
  });

  test('a dish moves between columns after the server confirms, and the counters follow without changing tab', async ({ page }) => {
    await openBoard(page);
    const items = (status: string) => page.getByTestId(`column-${status}`).getByTestId('ticket-item');
    const expectCount = async (status: string, n: number) => {
      await expect(page.getByTestId(`count-${status}`)).toHaveText(String(n));
      await expect(page.getByTestId(`column-count-${status}`)).toHaveText(String(n));
      await expect(items(status)).toHaveCount(n);
    };
    await expectCount('PENDING', 1);
    await showStatus(page, 'PENDING');
    await page.getByTestId('advance').click();
    // It leaves "Pendiente" by itself and the counters move: no manual tab change needed.
    await expectCount('PENDING', 0);
    await expectCount('IN_PREPARATION', 1);
    await showStatus(page, 'IN_PREPARATION');
    await page.getByTestId('advance').click();
    await expectCount('IN_PREPARATION', 0);
    await expectCount('READY', 2);
    await showStatus(page, 'READY');
    await expect(items('READY').first()).toBeVisible();
    await expect(page.getByTestId('advance')).toHaveCount(0); // READY is a final state
  });

  test('a double click sends a single request', async ({ page }) => {
    const { patches } = await openBoard(page);
    await page.getByTestId('advance').dblclick();
    await expect(page.getByTestId('ticket-item').first()).toHaveAttribute('data-status', 'IN_PREPARATION');
    expect(patches).toHaveLength(1);
  });

  test('a failed request leaves the visual state untouched and shows the error', async ({ page }) => {
    await openBoard(page);
    await page.route('**/api/v1/items/21/status', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: 500, detail: 'Error del servidor' }) }),
    );
    await page.getByTestId('advance').click();
    await expect(page.getByTestId('kitchen-error')).toBeVisible();
    await expect(page.getByTestId('ticket-item').first()).toHaveAttribute('data-status', 'PENDING');
    await expect(page.getByTestId('count-PENDING')).toHaveText('1');
    await expect(page.getByTestId('advance')).toBeEnabled(); // can be retried
  });

  test('the timer of a READY dish is frozen while the pending one keeps counting', async ({ page }) => {
    await openBoard(page);
    const timers = page.getByTestId('item-timer');
    const ready = page.getByTestId('ticket-item').filter({ hasText: 'listo' }).getByTestId('item-timer');
    const pending = page.getByTestId('ticket-item').first().getByTestId('item-timer');
    const readyBefore = await ready.textContent();
    const pendingBefore = await pending.textContent();
    await page.waitForTimeout(2500);
    expect(await ready.textContent()).toBe(readyBefore);
    expect(await pending.textContent()).not.toBe(pendingBefore);
    await expect(timers).toHaveCount(2);
  });
});
