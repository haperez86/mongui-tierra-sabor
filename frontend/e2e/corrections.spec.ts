import { Page } from '@playwright/test';
import { MIN_TARGET, expect, expectNoHorizontalOverflow, mockApi, signInAs, snap, test } from './fixtures';

/** Same rule as the shared check (every control >= 44px), except that a checkbox counts with the label that wraps it: the whole row is the tap target. */
async function expectTouchTargets(page: Page, label: string): Promise<void> {
  const offenders = await page.evaluate((min) => {
    const found: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]'))) {
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const box = el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.closest('label') ?? el) : el;
      const rect = box.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (Math.min(rect.width, rect.height) < min - 0.5) found.push(`${el.tagName.toLowerCase()} "${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.id}" ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`);
    }
    return found;
  }, MIN_TARGET);
  expect(offenders, `${label}: targets smaller than ${MIN_TARGET}px`).toEqual([]);
}

const OPEN_ACCOUNT = {
  accountId: 50, ticketNumber: 17, tableId: 1, tableNumber: 4, waiterName: 'María Fernanda Rodríguez de la Hoz', status: 'OPEN', version: 7, total: 35000,
  items: [
    { itemId: 900, commandSequence: 1, productName: 'Bandeja paisa con chicharrón, arepa y aguacate', quantity: 2, unitPrice: 15000, subtotal: 30000, status: 'PENDING', restockDefault: true, stockDeducted: true },
    { itemId: 901, commandSequence: 1, productName: 'Limonada', quantity: 1, unitPrice: 5000, subtotal: 5000, status: 'READY', restockDefault: false, stockDeducted: true },
  ],
};
const PAID = [
  { accountId: 60, ticketNumber: 21, tableNumber: 2, total: 45000, paidAt: '2026-12-20T15:00:00Z', methods: ['CASH', 'CARD'], cashSessionId: 3, cashSessionStatus: 'OPEN', version: 4, voidable: true, blockedReason: null },
  { accountId: 61, ticketNumber: 20, tableNumber: 7, total: 12000, paidAt: '2026-12-19T15:00:00Z', methods: ['TRANSFER'], cashSessionId: 2, cashSessionStatus: 'CLOSED', version: 2, voidable: false, blockedReason: 'La caja de este cobro ya está cerrada.' },
];
const CASH = [
  { id: 3, status: 'OPEN', openedAt: '2026-12-20T08:00:00Z', openingAmount: 100000, activePayments: 0, cashIn: 0, cashOut: 0, version: 2, voidable: true, blockedReason: null },
  { id: 2, status: 'CLOSED', openedAt: '2026-12-19T08:00:00Z', openingAmount: 80000, activePayments: 5, cashIn: 0, cashOut: 0, version: 5, voidable: false, blockedReason: 'Tiene cobros activos.' },
];
const AUDIT = Array.from({ length: 25 }, (_, i) => ({
  id: i + 1, kind: i % 2 ? 'ACCOUNT_VOIDED' : 'ITEM_REMOVED', actorName: i % 3 ? 'Administrador demo' : 'Otra Administradora', at: `2026-12-${String(20 - (i % 5)).padStart(2, '0')}T16:00:00Z`,
  entityType: i % 2 ? 'ACCOUNT' : 'COMMAND_ITEM', entityId: 900 + i, reason: 'Se retira por prueba de cortesía autorizada por la gerencia',
  before: i % 2 ? { status: 'CLOSED', total: 45000 } : { status: 'DELIVERED', total: 8000, tableNumber: 5 },
  after: i % 2 ? { status: 'VOIDED', total: 0 } : { status: 'CANCELLED', total: 0 },
}));

const ACTOR_IDS: Record<string, number> = { 'Administrador demo': 1, 'Otra Administradora': 2 };
const MOCK_USERS = [
  { id: 1, username: 'admin', fullName: 'Administrador demo', role: 'ADMIN', active: true },
  { id: 2, username: 'otra', fullName: 'Otra Administradora', role: 'ADMIN', active: true },
];
const bogotaDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

async function open(page: Page, path: string): Promise<void> {
  await mockApi(page, 'ADMIN');
  await signInAs(page, 'ADMIN');
  await page.route(/\/api\/v1\/tables$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 1, number: 4, capacity: 4, active: true, status: 'OCCUPIED', account: { accountId: 50, version: 7, ticketNumber: 17, hasOrders: false, waiter: 'Laura' } }]) })
      : route.fallback(),
  );
  await page.route(/\/api\/v1\/users$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_USERS) })
      : route.fallback(),
  );
  await page.route('**/api/v1/corrections/**', (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/open-accounts')) return json([OPEN_ACCOUNT]);
    if (url.pathname.endsWith('/paid-accounts')) return json(PAID);
    if (url.pathname.endsWith('/cash-sessions')) return json(CASH);
    if (url.pathname.endsWith('/audit')) {
      const size = Number(url.searchParams.get('size') ?? 20);
      const pageNo = Number(url.searchParams.get('page') ?? 0);
      const q = url.searchParams;
      const kind = q.get('kind');
      const actorId = q.get('actorId');
      const from = q.get('from');
      const to = q.get('to');
      const matching = AUDIT.filter(
        (e) =>
          (!kind || e.kind === kind) &&
          (!actorId || ACTOR_IDS[e.actorName] === Number(actorId)) &&
          (!from || bogotaDay(e.at) >= from) &&
          (!to || bogotaDay(e.at) <= to),
      );
      return json({ content: matching.slice(pageNo * size, (pageNo + 1) * size), page: pageNo, size, totalElements: matching.length });
    }
    return route.fallback();
  });
  await page.goto(path);
}

async function check(page: Page, testInfo: import('@playwright/test').TestInfo, name: string): Promise<void> {
  await expectNoHorizontalOverflow(page, name);
  await expectTouchTargets(page, name);
  await snap(page, testInfo, `corr-${name}`, false);
}

test.describe('corrections', () => {
  test('hub: lists, danger zone, no overflow, 44px targets', async ({ page }, testInfo) => {
    await open(page, '/correcciones');
    await expect(page.getByTestId('open-account')).toBeVisible();
    await expect(page.getByTestId('danger-zone')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'hub');
    await expectTouchTargets(page, 'hub');
    await snap(page, testInfo, 'corr-hub');
  });

  test('remove item dialog: cancel focused, confirm disabled until a valid reason', async ({ page }, testInfo) => {
    await open(page, '/correcciones');
    await page.getByTestId('remove-item').first().click();
    await expect(page.getByTestId('cancel-remove')).toBeFocused();
    await expect(page.getByTestId('confirm-remove')).toBeDisabled();
    await check(page, testInfo, 'remove-empty');
    await page.getByLabel(/Motivo/).fill('corto');
    await expect(page.getByTestId('confirm-remove')).toBeDisabled();
    await page.getByLabel(/Motivo/).fill('Cortesía autorizada por la gerencia');
    await expect(page.getByTestId('confirm-remove')).toBeEnabled();
    await expect(page.getByTestId('confirm-remove')).toBeInViewport({ ratio: 1 });
    await check(page, testInfo, 'remove-valid');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('confirm-remove')).toHaveCount(0);
  });

  test('void account, void cash and reset dialogs', async ({ page }, testInfo) => {
    await open(page, '/correcciones');
    await page.getByTestId('void-account').first().click();
    await expect(page.getByTestId('cancel-void-account')).toBeFocused();
    await check(page, testInfo, 'void-account');
    await page.keyboard.press('Escape');
    await page.getByTestId('void-cash').first().click();
    await expect(page.getByTestId('cancel-void-cash')).toBeFocused();
    await check(page, testInfo, 'void-cash');
    await page.keyboard.press('Escape');
    await page.getByTestId('open-reset').scrollIntoViewIfNeeded();
    await page.getByTestId('open-reset').click();
    await expect(page.getByTestId('confirm-reset')).toBeDisabled();
    await check(page, testInfo, 'reset');
  });

  test('audit: filters, cards, detail, pager, no overflow', async ({ page }, testInfo) => {
    await open(page, '/correcciones/auditoria');
    await expect(page.getByTestId('audit-row').first()).toBeVisible();
    await expectNoHorizontalOverflow(page, 'audit');
    await expectTouchTargets(page, 'audit');
    await snap(page, testInfo, 'corr-audit');
    const toggle = page.getByTestId('audit-filters-toggle');
    const collapsible = await toggle.isVisible();
    if (collapsible) {
      await toggle.click();
      await expectNoHorizontalOverflow(page, 'audit-filters');
      await snap(page, testInfo, 'corr-audit-filters', false);
    }
    const before = await page.getByTestId('audit-row').count();
    await page.getByTestId('audit-user').selectOption({ label: 'Otra Administradora' });
    await expect.poll(() => page.getByTestId('audit-row').count()).toBeLessThan(before);
    for (const who of await page.getByTestId('audit-row').allTextContents()) expect(who).toContain('Otra Administradora');
    await page.getByTestId('audit-user').selectOption({ label: 'Todos' });
    await expect.poll(() => page.getByTestId('audit-row').count()).toBe(before);
    if (collapsible) await toggle.click();
    await page.getByTestId('audit-toggle').first().click();
    await expect(page.getByTestId('audit-detail')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'audit-detail');
    await expectTouchTargets(page, 'audit-detail');
    await snap(page, testInfo, 'corr-audit-detail');
  });
});
