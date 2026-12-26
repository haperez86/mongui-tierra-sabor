import { Page } from '@playwright/test';
import { Role, confirmPayment, expect, expectNoHorizontalOverflow, expectTouchTargets, mockApi, reachableDestinations, signInAs, snap, startPayment, test } from './fixtures';

async function openAs(page: Page, role: Role, path = '/caja', cashOpen = false) {
  const cash = await mockApi(page, role, { cashOpen });
  await signInAs(page, role);
  await page.goto(path);
  return cash;
}

async function openRegister(page: Page, amount: string): Promise<void> {
  await page.getByTestId('opening-amount').fill(amount);
  await page.getByTestId('open-cash').click();
  await expect(page.getByTestId('sum-expected')).toBeVisible();
}

async function count(page: Page, quantities: Record<number, string>): Promise<void> {
  for (const [denomination, quantity] of Object.entries(quantities)) {
    await page.locator(`#qty-${denomination}`).fill(quantity);
  }
}

test.describe('admin: Caja (open and movements)', () => {
  test('closed register: open form (0 base warns), open, record an income and an expense', async ({ page }, testInfo) => {
    const cash = await openAs(page, 'ADMIN');
    await expect(page.getByRole('heading', { name: 'Caja', exact: true })).toBeVisible();
    await expect(page.getByTestId('closed-notice')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'cash closed');
    await expectTouchTargets(page, 'cash closed');
    await snap(page, testInfo, 'cash-closed');

    await page.getByTestId('opening-amount').fill('0');
    await expect(page.getByTestId('zero-warning')).toHaveText('La base inicial es 0');
    await openRegister(page, '100000');
    await expect(page.getByTestId('zero-warning')).toHaveCount(0);
    expect(cash.state.requests[0].body).toEqual({ openingAmount: 100000 });
    await expect(page.getByTestId('sum-opening')).toContainText('100.000');
    await expect(page.getByTestId('sum-expected')).toContainText('100.000');
    await expect(page.getByTestId('mv-empty')).toBeVisible();
    // The count and the close are not in Caja: they live in Arqueo.
    await expect(page.getByTestId('count-row')).toHaveCount(0);
    await expect(page.getByTestId('close-cash')).toHaveCount(0);
    await expect(page.getByTestId('go-count')).toBeVisible();

    await page.getByTestId('mv-type').selectOption('IN');
    await page.getByTestId('mv-amount').fill('20000');
    await page.getByTestId('mv-reason').fill('Aporte del dueño');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(1);
    await page.getByTestId('mv-type').selectOption('OUT');
    await page.getByTestId('mv-amount').fill('5000');
    await page.getByTestId('mv-reason').fill('Hielo');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(2);
    await expect(page.getByTestId('sum-in')).toContainText('20.000');
    await expect(page.getByTestId('sum-out')).toContainText('5.000');
    await expect(page.getByTestId('sum-expected')).toContainText('115.000');
    await expectNoHorizontalOverflow(page, 'cash open');
    await expectTouchTargets(page, 'cash open');
    await snap(page, testInfo, 'cash-open');
  });

  test('movement validation and OUT_ABOVE_EXPECTED', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await openRegister(page, '10000');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('error-mv-amount')).toBeVisible();
    await expect(page.getByTestId('error-mv-reason')).toBeVisible();
    await page.getByTestId('mv-type').selectOption('OUT');
    await page.getByTestId('mv-amount').fill('999999');
    await page.getByTestId('mv-reason').fill('Pago grande');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-error')).toHaveText('La salida supera el efectivo esperado en caja.');
    await expect(page.getByTestId('mv-row')).toHaveCount(0);
  });

  test('"Ir al arqueo" leads to /arqueo', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await openRegister(page, '10000');
    await page.getByTestId('go-count').click();
    await expect(page).toHaveURL(/\/arqueo$/);
    await expect(page.getByTestId('count-row')).toHaveCount(11);
  });
});

test.describe('admin: Arqueo (count and close)', () => {
  test('without an open register it points to Caja', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/arqueo');
    await expect(page.getByRole('heading', { name: 'Arqueo de caja' })).toBeVisible();
    await expect(page.getByTestId('closed-notice')).toBeVisible();
    await expect(page.getByTestId('close-cash')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'arqueo closed');
    await expectTouchTargets(page, 'arqueo closed');
    await page.getByTestId('go-cash').click();
    await expect(page).toHaveURL(/\/caja$/);
    await snap(page, testInfo, 'arqueo-closed');
  });

  test('count: shortage, exact, surplus; save; confirm and close; closed summary', async ({ page }, testInfo) => {
    const cash = await openAs(page, 'ADMIN');
    await openRegister(page, '100000');
    await page.getByTestId('mv-amount').fill('20000');
    await page.getByTestId('mv-reason').fill('Aporte del dueño');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(1);
    await page.getByTestId('mv-type').selectOption('OUT');
    await page.getByTestId('mv-amount').fill('5000');
    await page.getByTestId('mv-reason').fill('Hielo');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('sum-expected')).toContainText('115.000');

    await page.goto('/arqueo');
    await expect(page.getByTestId('sum-expected')).toContainText('115.000');
    await expect(page.getByTestId('close-cash')).toBeDisabled();
    await expect(page.getByTestId('close-hint')).toContainText('Guarda el conteo');

    // 115.000 expected: 110.000 counted first (shortage), then exact, then surplus, then back to exact.
    await count(page, { 100000: '1', 5000: '2' });
    await expect(page.getByTestId('count-counted')).toContainText('110.000');
    await expect(page.getByTestId('count-result')).toHaveText('Faltante');
    await count(page, { 5000: '3' });
    await expect(page.getByTestId('count-result')).toHaveText('Exacto');
    await count(page, { 5000: '4' });
    await expect(page.getByTestId('count-result')).toHaveText('Sobrante');
    await count(page, { 5000: '3' });
    await page.getByTestId('count-observations').fill('Todo cuadra');
    await expectNoHorizontalOverflow(page, 'arqueo count');
    await expectTouchTargets(page, 'arqueo count');
    await snap(page, testInfo, 'arqueo-count');
    await page.getByTestId('save-count').click();
    await expect(page.getByTestId('close-cash')).toBeEnabled();
    expect(cash.state.requests.at(-1)?.body).toEqual({
      counts: [{ denomination: 100000, quantity: 1 }, { denomination: 5000, quantity: 3 }],
      observations: 'Todo cuadra',
    });

    await page.getByTestId('close-cash').click();
    await expect(page.getByTestId('close-expected')).toContainText('115.000');
    await expect(page.getByTestId('close-counted')).toContainText('115.000');
    await expect(page.getByTestId('close-difference')).toContainText('Exacto');
    await expectNoHorizontalOverflow(page, 'arqueo close dialog');
    await expectTouchTargets(page, 'arqueo close dialog');
    await snap(page, testInfo, 'arqueo-close-dialog');
    await page.getByTestId('close-confirm').click();
    await expect(page.getByTestId('closed-summary')).toBeVisible();
    await expect(page.getByTestId('closed-expected')).toContainText('115.000');
    await expect(page.getByTestId('closed-counted')).toContainText('115.000');
    await expect(page.getByTestId('closed-result')).toHaveText('Exacto');
    await expect(page.getByTestId('go-cash')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'arqueo closed summary');
    await expectTouchTargets(page, 'arqueo closed summary');
    await snap(page, testInfo, 'arqueo-closed-summary');
  });

  test('a movement after the count makes it stale and blocks closing until it is saved again (COUNT_STALE)', async ({ page }) => {
    await openAs(page, 'ADMIN');
    await openRegister(page, '10000');
    await page.goto('/arqueo');
    await expect(page.getByTestId('close-cash')).toBeDisabled();
    await count(page, { 10000: '1' });
    await page.getByTestId('save-count').click();
    await expect(page.getByTestId('close-cash')).toBeEnabled();

    await page.goto('/caja');
    await page.getByTestId('mv-amount').fill('1000');
    await page.getByTestId('mv-reason').fill('Cambio');
    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(1);

    await page.goto('/arqueo');
    await expect(page.getByTestId('count-stale')).toHaveText('Hubo movimientos después del conteo: vuelve a guardarlo.');
    await expect(page.getByTestId('close-cash')).toBeDisabled();
    await count(page, { 1000: '1' });
    await page.getByTestId('save-count').click();
    await expect(page.getByTestId('count-stale')).toHaveCount(0);
    await expect(page.getByTestId('close-cash')).toBeEnabled();
  });
});

test.describe('cash register and payments across roles', () => {
  test('the administrator opens the register; the cashier collects in cash; the administrator sees the sale', async ({ page }) => {
    const cash = await openAs(page, 'ADMIN');
    await openRegister(page, '10000');

    // Same register, now the cashier signs in and collects (the cashier never opens or touches the register).
    await mockApi(page, 'CASHIER', { cash });
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
    await startPayment(page);
    await confirmPayment(page);
    await expect(page.getByTestId('payment-result')).toContainText('Cuenta cerrada');

    await mockApi(page, 'ADMIN', { cash });
    await signInAs(page, 'ADMIN');
    await page.goto('/caja');
    await expect(page.getByTestId('sum-sales')).toContainText('45.000');
    await expect(page.getByTestId('sum-expected')).toContainText('55.000');
  });

  test('without an open register nobody can collect: the cashier is told to ask the administrator', async ({ page }) => {
    await mockApi(page, 'CASHIER', { cashOpen: false });
    await signInAs(page, 'CASHIER');
    await page.goto('/cobros');
    await page.getByTestId('pending-row').filter({ hasText: 'Mesa 9' }).click();
    await startPayment(page);
    await confirmPayment(page);
    await expect(page.getByTestId('pay-error')).toContainText('pide al administrador que la abra');
    await expect(page.getByTestId('payment-result')).toHaveCount(0);
  });

  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    for (const path of ['/caja', '/arqueo']) {
      test(`${role} neither sees Caja/Arqueo in the menu nor reaches ${path}`, async ({ page }) => {
        await openAs(page, role, '/inicio');
        await expect(page.getByRole('link', { name: 'Caja', exact: true })).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'Arqueo de caja', exact: true })).toHaveCount(0);
        await page.goto(path);
        await expect(page).not.toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByTestId('open-cash')).toHaveCount(0);
        await expect(page.getByTestId('count-row')).toHaveCount(0);
      });
    }
  }

  for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as const) {
    test(`${role} neither sees the history in the menu nor reaches /arqueo/historial`, async ({ page }) => {
      await openAs(page, role, '/inicio');
      await expect(page.getByRole('link', { name: 'Historial de caja' })).toHaveCount(0);
      await page.goto('/arqueo/historial');
      await expect(page).not.toHaveURL(/\/arqueo\/historial$/);
      await expect(page.getByTestId('ch-row')).toHaveCount(0);
    });
  }

  test('ADMIN sees "Caja" and "Arqueo de caja" in the menu', async ({ page }) => {
    await openAs(page, 'ADMIN', '/dashboard');
    const destinations = await reachableDestinations(page);
    expect(destinations).toContain('/caja');
    expect(destinations).toContain('/arqueo');
  });
});

test.describe('admin: Historial de caja (Phase 7C)', () => {
  test('lists closed sessions with who opened/closed, figures and result, and fits the viewport', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/arqueo/historial');
    await expect(page.getByRole('heading', { name: 'Historial de caja' })).toBeVisible();
    await expect(page.getByTestId('ch-row')).toHaveCount(20);
    await expect(page.getByTestId('ch-total')).toContainText('25 turnos');
    const first = page.getByTestId('ch-row').first();
    await expect(first.getByTestId('ch-people')).toContainText('Abrió Administrador demo');
    await expect(first.getByTestId('ch-people')).toContainText('Cerró Otra Admin');
    await expect(first.getByTestId('ch-opening')).toContainText('100.000');
    await expect(first.getByTestId('ch-sales')).toContainText('45.000');
    await expect(first.getByTestId('ch-in')).toContainText('20.000');
    await expect(first.getByTestId('ch-out')).toContainText('5.000');
    await expect(first.getByTestId('ch-expected')).toContainText('160.000');
    await expect(first.getByTestId('ch-counted')).toContainText('155.000');
    await expect(first.getByTestId('ch-result')).toHaveText('Faltante');
    await expect(first.getByTestId('ch-has-observations')).toHaveText('Con nota');
    await expect(page.getByTestId('ch-row').nth(1).getByTestId('ch-result')).toHaveText('Sobrante');
    await expect(page.getByTestId('ch-row').nth(2).getByTestId('ch-result')).toHaveText('Exacto');
    await expectNoHorizontalOverflow(page, 'cash history');
    await expectTouchTargets(page, 'cash history');
    await snap(page, testInfo, 'cash-history');
  });

  test('shows the movements of one session on demand', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/arqueo/historial');
    await page.getByTestId('ch-toggle').first().click();
    await expect(page.getByTestId('ch-observations')).toContainText('Faltó dar un vuelto');
    await expect(page.getByTestId('ch-movement')).toHaveCount(2);
    await expect(page.getByTestId('ch-movement').first()).toContainText('Aporte del dueño');
    await expect(page.getByTestId('ch-movement').nth(1)).toContainText('Hielo');
    await expect(page.getByTestId('ch-counts')).toContainText('3 × ');
    await expectNoHorizontalOverflow(page, 'cash history detail');
    await snap(page, testInfo, 'cash-history-detail');
    await page.getByTestId('ch-toggle').nth(1).click();
    await expect(page.getByTestId('ch-no-movements')).toBeVisible();
    await expect(page.getByTestId('ch-movement')).toHaveCount(0);
  });

  test('lists the movements of every shift in their own tab', async ({ page }, testInfo) => {
    await openAs(page, 'ADMIN', '/arqueo/historial');
    await page.getByTestId('ch-tab-movements').click();
    await expect(page.getByTestId('chm-row')).toHaveCount(2);
    await expect(page.getByTestId('chm-row').first()).toContainText('Hielo');
    await expectNoHorizontalOverflow(page, 'cash movement history');
    await expectTouchTargets(page, 'cash movement history');
    await snap(page, testInfo, 'cash-history-movements');
  });

  test('paginates and rejects an inverted range without calling the server', async ({ page }) => {
    await openAs(page, 'ADMIN', '/arqueo/historial');
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 1–20 de 25');
    await expect(page.getByTestId('pager-prev')).toBeDisabled();
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('ch-row')).toHaveCount(5);
    await expect(page.getByTestId('pager-range')).toContainText('Mostrando 21–25 de 25');
    await expect(page.getByTestId('pager-next')).toBeDisabled();
    await page.getByTestId('ch-from').fill('2026-12-10');
    await page.getByTestId('ch-to').fill('2026-12-01');
    await page.getByTestId('ch-apply').click();
    await expect(page.getByTestId('ch-form-error')).toContainText('no puede ser posterior');
  });

  test('is reachable from the menu and from Arqueo, and links back', async ({ page }) => {
    await openAs(page, 'ADMIN', '/arqueo');
    await page.getByTestId('go-history').click();
    await expect(page).toHaveURL(/\/arqueo\/historial$/);
    await page.getByTestId('back-to-count').click();
    await expect(page).toHaveURL(/\/arqueo$/);
  });
});

test.describe('admin: idempotent cash movements (P1)', () => {
  test('a retry after a lost response registers the movement once', async ({ page }) => {
    const cash = await openAs(page, 'ADMIN');
    await openRegister(page, '100000');
    cash.state.dropNextMovementResponse = true;
    await page.getByTestId('mv-amount').fill('20000');
    await page.getByTestId('mv-reason').fill('Aporte del dueño');
    await page.getByTestId('save-movement').click();
    // The server registered it but the answer was lost: the form keeps the data and shows an error.
    await expect(page.getByTestId('mv-error')).toBeVisible();
    await expect(page.getByTestId('mv-amount')).toHaveValue('20000');
    expect(cash.state.movements).toHaveLength(1);

    await page.getByTestId('save-movement').click();
    await expect(page.getByTestId('mv-row')).toHaveCount(1);
    expect(cash.state.movements).toHaveLength(1);
    await expect(page.getByTestId('sum-expected')).toContainText('120.000');
  });

  test('the same content entered again after a confirmed movement is a second movement', async ({ page }) => {
    const cash = await openAs(page, 'ADMIN');
    await openRegister(page, '100000');
    for (let i = 0; i < 2; i++) {
      await page.getByTestId('mv-type').selectOption('OUT');
      await page.getByTestId('mv-amount').fill('5000');
      await page.getByTestId('mv-reason').fill('Hielo');
      await page.getByTestId('save-movement').click();
      await expect(page.getByTestId('mv-row')).toHaveCount(i + 1);
    }
    expect(cash.state.movements).toHaveLength(2);
    await expect(page.getByTestId('sum-expected')).toContainText('90.000');
  });
});

test.describe('admin: the shift of a previous business day was not closed', () => {
  test('Caja warns with the opening date and leads to the count; closing it and opening a new one clears the warning', async ({ page }, testInfo) => {
    const cash = await openAs(page, 'ADMIN', '/caja', true);
    await expect(page.getByTestId('sum-expected')).toBeVisible();
    await expect(page.getByTestId('close-pending')).toHaveCount(0);

    cash.state.closeRequired = true;
    await page.getByTestId('refresh').click();
    await expect(page.getByTestId('close-pending')).toContainText('La caja del 06/12/2026 no se ha cerrado.');
    await expect(page.getByTestId('close-pending')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('save-movement')).toBeEnabled();
    await expectNoHorizontalOverflow(page, 'cash close required');
    await expectTouchTargets(page, 'cash close required');
    await snap(page, testInfo, 'cash-close-required');

    await page.getByTestId('close-pending-go').click();
    await expect(page).toHaveURL(/\/arqueo$/);
    await expect(page.getByTestId('close-pending')).toContainText('La caja del 06/12/2026 no se ha cerrado.');
    await expectNoHorizontalOverflow(page, 'count close required');
    await snap(page, testInfo, 'arqueo-close-required');
    await count(page, { 100000: '1' });
    await page.getByTestId('save-count').click();
    await page.getByTestId('close-cash').click();
    await page.getByTestId('close-confirm').click();
    await expect(page.getByTestId('closed-summary')).toBeVisible();
    await expect(page.getByTestId('close-pending')).toHaveCount(0);

    await page.getByTestId('go-cash').click();
    await openRegister(page, '50000');
    await expect(page.getByTestId('close-pending')).toHaveCount(0);
  });
});
