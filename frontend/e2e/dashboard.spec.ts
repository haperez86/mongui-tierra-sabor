import {
  Role,
  expect,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  mockApi,
  signInAs,
  snap,
  test,
} from './fixtures';

const DASHBOARD_PATHS = ['/reports/sales', '/cash-sessions/current', '/kitchen/board', '/inventory/alerts'];

async function openDashboard(page: import('@playwright/test').Page, options: { cashOpen?: boolean } = {}): Promise<void> {
  await mockApi(page, 'ADMIN', options);
  await signInAs(page, 'ADMIN');
  await page.goto('/dashboard');
  await expect(page.getByTestId('admin-dashboard')).toBeVisible();
  await expect(page.getByTestId('kpi-collected').getByTestId('tile-value')).toBeVisible();
  await expect(page.getByTestId('dash-kitchen').getByTestId('kitchen-pending')).toBeVisible();
  await expect(page.getByTestId('dash-stock').getByTestId('stock-out')).toBeVisible();
}

test.describe('dashboard (ADMIN)', () => {
  test('shows the real indicators, fits the viewport and has comfortable targets', async ({ page }, testInfo) => {
    await openDashboard(page);
    await expect(page.getByTestId('home-title')).toHaveText('Dashboard');
    await expect(page.getByTestId('cash-status')).toHaveText('Abierta');
    await expect(page.getByTestId('kpi-collected').getByTestId('tile-value')).toContainText('100.000');
    await expect(page.getByTestId('kitchen-oldest')).toContainText('12 min');
    await expect(page.getByTestId('stock-low')).toHaveText('1');
    await expect(page.getByText('Próximamente')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'dashboard');
    await expectTouchTargets(page, 'dashboard');
    await snap(page, testInfo, 'dashboard-admin');
  });

  test('the cash card comes first: it is inside the first screen with its main action', async ({ page }) => {
    await openDashboard(page);
    await expect(page.getByTestId('dash-cash')).toBeInViewport({ ratio: 0.9 });
    await expect(page.getByTestId('cash-go')).toBeInViewport({ ratio: 1 });
  });

  test('closed register is a state with a way to open it, not an error', async ({ page }, testInfo) => {
    await openDashboard(page, { cashOpen: false });
    await expect(page.getByTestId('cash-status')).toHaveText('Caja cerrada');
    await expect(page.getByTestId('cash-open')).toBeVisible();
    await expect(page.getByTestId('card-error')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'dashboard closed cash');
    await snap(page, testInfo, 'dashboard-admin-cash-closed');
  });

  test('a shift of a previous business day warns in the cash card and Arqueo is one tap away', async ({ page }, testInfo) => {
    const cash = await mockApi(page, 'ADMIN');
    cash.state.closeRequired = true;
    await signInAs(page, 'ADMIN');
    await page.goto('/dashboard');
    await expect(page.getByTestId('dash-cash').getByTestId('close-pending')).toContainText('La caja del 06/12/2026 no se ha cerrado.');
    await expectNoHorizontalOverflow(page, 'dashboard close required');
    await expectTouchTargets(page, 'dashboard close required');
    await snap(page, testInfo, 'dashboard-admin-close-required');
    await page.getByTestId('cash-arqueo').click();
    await expect(page).toHaveURL(/\/arqueo$/);
  });

  test('a failing endpoint only fails its own card, and Retry recovers it', async ({ page }, testInfo) => {
    await mockApi(page, 'ADMIN');
    let fail = true;
    await page.route('**/api/v1/kitchen/board', (route) =>
      fail ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' }) : route.fallback(),
    );
    await signInAs(page, 'ADMIN');
    await page.goto('/dashboard');
    await expect(page.getByTestId('dash-kitchen').getByTestId('card-error')).toBeVisible();
    await expect(page.getByTestId('kpi-collected').getByTestId('tile-value')).toBeVisible();
    await expect(page.getByTestId('dash-stock').getByTestId('stock-out')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'dashboard with an error');
    await expectTouchTargets(page, 'dashboard with an error');
    await snap(page, testInfo, 'dashboard-admin-error');
    fail = false;
    await page.getByTestId('dash-kitchen').getByTestId('card-retry').click();
    await expect(page.getByTestId('dash-kitchen').getByTestId('kitchen-pending')).toHaveText('1');
  });

  test('the shortcuts reach each module', async ({ page }) => {
    await openDashboard(page);
    for (const [id, path] of [['pedidos', /\/pedidos$/], ['inventario', /\/inventario$/], ['informes', /\/informes$/], ['usuarios', /\/usuarios$/]] as const) {
      await page.getByTestId(`home-op-${id}`).click();
      await expect(page).toHaveURL(path);
      await page.goBack();
      await expect(page.getByTestId('admin-dashboard')).toBeVisible();
    }
  });
});

test.describe('landing of the other roles (only the administrator has a dashboard)', () => {
  const LANDING = { CASHIER: '/cobros', WAITER: '/mesas', KITCHEN: '/cocina' } as const;
  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    test(`${role} lands on ${LANDING[role]}, /dashboard bounces back there and the dashboard data is never requested`, async ({ page }) => {
      const asked: string[] = [];
      page.on('request', (r) => {
        const url = r.url();
        if (DASHBOARD_PATHS.some((p) => url.includes(p))) asked.push(url);
      });
      await mockApi(page, role);
      await signInAs(page, role);
      await page.goto('/dashboard');
      await expect(page).toHaveURL(new RegExp(`${LANDING[role]}$`));
      await expect(page.getByTestId('admin-dashboard')).toHaveCount(0);
      await expect(page.getByTestId('home-soon')).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(asked.filter((u) => !(role === 'KITCHEN' && u.includes('/kitchen/board')))).toEqual([]);
    });
  }
});
