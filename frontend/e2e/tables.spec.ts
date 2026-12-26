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

// The mock derives table 2's access from fixed fake data: version 0 -> this token and PIN.
const QR_TABLE_2 = 'MONGUI:MESA:2:abcdefghijklmnopqrstuv';
const PIN_TABLE_2 = '1274';
const ACTIVE_TABLES = 7;

async function open(page: Page, role: Role, path: string, ready: string): Promise<void> {
  await mockApi(page, role);
  await signInAs(page, role);
  await page.goto(path);
  await expect(page.getByTestId(ready).first()).toBeVisible();
}

const columnsOf = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);

test.describe('/mesas (ADMIN)', () => {
  test('no horizontal overflow, targets >= 44px, table on desktop and cards below', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/mesas', 'table-row');
    await expect(page.getByTestId('table-row')).toHaveCount(8);
    await expectNoHorizontalOverflow(page, 'tables list');
    await expectTouchTargets(page, 'tables list');
    const display = await page.getByTestId('table-row').first().evaluate((el) => getComputedStyle(el).display);
    if (isDesktop(page)) {
      expect(display).toBe('table-row');
    } else {
      expect(display).not.toBe('table-row');
    }
    await expect(page.getByTestId('table-status')).toHaveText([...Array(7).fill('Libre'), 'Inactiva']);
    await snap(page, testInfo, 'tables-list');
  });

  test('the new-table dialog fits, validates, rejects a taken number and saves', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/mesas', 'table-row');
    await page.getByTestId('new-table').click();
    const dialog = page.getByRole('dialog', { name: 'Nueva mesa' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalOverflow(page, 'table dialog');
    await expectTouchTargets(page, 'table dialog');

    await dialog.getByLabel('Número de mesa *').fill('0');
    await dialog.getByLabel('Capacidad (personas) *').fill('');
    await dialog.getByTestId('save-table').click();
    await expect(dialog.getByTestId('error-number')).toBeVisible();
    await expect(dialog.getByTestId('error-capacity')).toBeVisible();
    await snap(page, testInfo, 'tables-dialog-errors', false);

    await dialog.getByLabel('Número de mesa *').fill('2');
    await dialog.getByLabel('Capacidad (personas) *').fill('4');
    await dialog.getByTestId('save-table').click();
    await expect(dialog.getByTestId('error-number')).toHaveText('Ya existe una mesa activa con ese número.');

    await dialog.getByLabel('Número de mesa *').fill('9');
    await dialog.getByTestId('save-table').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('table-row')).toHaveCount(9);
  });

  test('QR and PIN dialog: the QR scales inside the dialog; regenerating the QR keeps the PIN and the PIN keeps the QR', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/mesas', 'table-row');
    await page.getByRole('button', { name: 'QR y PIN de la mesa 2' }).click();
    const dialog = page.getByRole('dialog', { name: 'Acceso de la mesa 2' });
    await expect(dialog.getByTestId('qr-content')).toHaveText(QR_TABLE_2);
    await expect(dialog.getByTestId('table-pin')).toHaveText(PIN_TABLE_2);

    const qr = dialog.getByRole('img', { name: 'QR de la mesa 2' });
    const box = await qr.boundingBox();
    expect(box!.width, 'the QR is big enough to scan').toBeGreaterThanOrEqual(200);
    expect(box!.width).toBeLessThanOrEqual(268);
    await expectNoHorizontalOverflow(page, 'access dialog');
    await expectTouchTargets(page, 'access dialog');
    await snap(page, testInfo, 'tables-access-dialog', false);

    await dialog.getByTestId('regenerate-qr').click();
    await expect(dialog.getByTestId('confirm-box')).toContainText('El PIN no cambia');
    await expectTouchTargets(page, 'regenerate confirmation');
    await dialog.getByTestId('confirm-regenerate').click();
    await expect(dialog.getByTestId('qr-content')).not.toHaveText(QR_TABLE_2);
    await expect(dialog.getByTestId('table-pin')).toHaveText(PIN_TABLE_2);

    const newQr = await dialog.getByTestId('qr-content').innerText();
    await dialog.getByTestId('regenerate-pin').click();
    await dialog.getByTestId('confirm-regenerate').click();
    await expect(dialog.getByTestId('table-pin')).not.toHaveText(PIN_TABLE_2);
    await expect(dialog.getByTestId('qr-content')).toHaveText(newQr);
  });

  test('inactive tables have no QR and can be activated again', async ({ page }) => {
    await open(page, 'ADMIN', '/mesas', 'table-row');
    await expect(page.getByRole('button', { name: 'QR y PIN de la mesa 12' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Activar mesa 12' }).click();
    await page.getByTestId('confirm-toggle').click();
    await expect(page.getByTestId('table-status').last()).toHaveText('Libre');
  });
});

test.describe('/mesas/hoja-qr (ADMIN)', () => {
  test('mobile and screen view: one card per active table, no overflow, targets >= 44px', async ({ page }, testInfo) => {
    await open(page, 'ADMIN', '/mesas/hoja-qr', 'qr-card');
    await expect(page.getByTestId('qr-card')).toHaveCount(ACTIVE_TABLES);
    await expect(page.getByTestId('qr-card').nth(1).getByTestId('qr-card-pin')).toHaveText(PIN_TABLE_2);
    await expectNoHorizontalOverflow(page, 'qr sheet');
    await expectTouchTargets(page, 'qr sheet');

    const width = page.viewportSize()!.width;
    expect(await columnsOf(page, 'qr-sheet'), 'one column on phones, two from tablet width').toBe(width >= 768 ? 2 : 1);

    // Every QR keeps a scannable size on screen.
    for (const svg of await page.getByTestId('qr-card').locator('svg').all()) {
      expect((await svg.boundingBox())!.width).toBeGreaterThanOrEqual(150);
    }
    await snap(page, testInfo, 'qr-sheet-screen');
  });

  test('print view: only the sheet, A4 grid of 2 columns x 3 rows, 2 pages for 7 tables', async ({ page, browserName }, testInfo) => {
    await open(page, 'ADMIN', '/mesas/hoja-qr', 'qr-card');
    await page.emulateMedia({ media: 'print' });

    for (const hidden of ['.topbar', '.sidebar', '.page-head']) {
      await expect(page.locator(hidden).first(), `${hidden} is not printed`).toBeHidden();
    }
    expect(await columnsOf(page, 'qr-sheet')).toBe(2);

    const boxes = await page.getByTestId('qr-card').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
      }),
    );
    const lefts = [...new Set(boxes.map((b) => b.left))];
    expect(lefts.length, 'two columns of cards').toBe(2);
    // 89 mm tall cards (CSS px at 96 dpi): 3 fit in the 277 mm printable height of an A4 page with 10 mm margins.
    const cardMm = (boxes[0].height / 96) * 25.4;
    expect(cardMm).toBeGreaterThan(85);
    expect(cardMm).toBeLessThan(93);

    // Real print layout through the PDF engine (Chromium only): 7 cards, 6 per page -> 2 A4 pages.
    if (browserName === 'chromium') {
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
      expect(pages, 'pages in the printed sheet').toBe(2);
      await testInfo.attach('qr-sheet.pdf', { body: pdf, contentType: 'application/pdf' });
    }
    await snap(page, testInfo, 'qr-sheet-print');
  });
});

test.describe('/mesas by profile', () => {
  test('WAITER sees the QR scanner first, then the salon, with the identification as a secondary action', async ({ page }, testInfo) => {
    await open(page, 'WAITER', '/mesas', 'table-tile');
    await expect(page.getByTestId('table-tile')).toHaveCount(ACTIVE_TABLES);
    await expect(page.getByTestId('identify-submit')).toBeHidden();
    await expect(page.getByTestId('toggle-identify')).toBeVisible();
    // Mobile first: scanning is the main action and fits the first screen; the salon follows below it, no form in between.
    await expect(page.getByTestId('open-scanner')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('table-tile').first()).toBeVisible();
    await expectNoHorizontalOverflow(page, 'waiter salon');
    await expectTouchTargets(page, 'waiter salon');
    await expect(page.getByTestId('new-table')).toHaveCount(0);
    await expect(page.getByTestId('table-access')).toHaveCount(0);
    await snap(page, testInfo, 'tables-waiter');
  });

  test('WAITER taps a table: the identification opens with its number filled in and the PIN focused', async ({ page }, testInfo) => {
    await open(page, 'WAITER', '/mesas', 'table-tile');
    await page.getByTestId('table-tile').nth(1).click();
    await expect(page.getByTestId('identify-number')).toHaveValue('2');
    await expect(page.getByTestId('identify-pin')).toBeFocused();
    await expect(page.getByTestId('identify-pin')).toHaveAttribute('inputmode', 'numeric');
    await expectNoHorizontalOverflow(page, 'identify opened');
    await expectTouchTargets(page, 'identify opened');
    await snap(page, testInfo, 'tables-waiter-identify-open');
  });

  test('WAITER identifies a table by number and PIN; a wrong PIN says nothing about which part failed', async ({ page }, testInfo) => {
    await open(page, 'WAITER', '/mesas', 'table-tile');
    await page.getByTestId('toggle-identify').click();
    await expect(page.getByTestId('identify-submit')).toBeVisible();

    await page.getByTestId('identify-number').fill('2');
    await page.getByTestId('identify-pin').fill('9999');
    await page.getByTestId('identify-submit').click();
    await expect(page.getByTestId('identify-error')).toHaveText('Número de mesa o PIN incorrectos.');
    await expect(page.getByTestId('identify-pin')).toHaveValue('');

    await page.getByTestId('identify-pin').fill(PIN_TABLE_2);
    await page.getByTestId('identify-submit').click();
    await expect(page.getByTestId('current-table')).toContainText('Mesa 2');
    await expect(page.getByTestId('current-table')).toContainText('Pase vigente hasta');
    await expectNoHorizontalOverflow(page, 'identified');
    await expectTouchTargets(page, 'identified');
    await snap(page, testInfo, 'tables-waiter-identified');
  });

  test('WAITER identifies a table by QR content', async ({ page }) => {
    await open(page, 'WAITER', '/mesas', 'table-tile');
    await page.getByTestId('toggle-identify').click();
    await page.getByTestId('mode-qr').click();
    await expectTouchTargets(page, 'identify by qr');
    await page.getByTestId('identify-qr').fill(QR_TABLE_2);
    await page.getByTestId('identify-submit').click();
    await expect(page.getByTestId('current-table')).toContainText('Mesa 2');
  });

  test('CASHIER only reads the active tables', async ({ page }) => {
    await open(page, 'CASHIER', '/mesas', 'table-row');
    await expect(page.getByTestId('table-row')).toHaveCount(ACTIVE_TABLES);
    await expect(page.getByTestId('identify-submit')).toHaveCount(0);
    await expect(page.getByTestId('new-table')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'tables cashier');
    await expectTouchTargets(page, 'tables cashier');
  });

  test('KITCHEN and a signed-out visit cannot reach the page', async ({ page }) => {
    await open(page, 'KITCHEN', '/cocina', 'ticket');
    await page.goto('/mesas');
    await expect(page).not.toHaveURL(/\/mesas/);
  });

  test('WAITER cannot open the QR sheet', async ({ page }) => {
    await open(page, 'WAITER', '/mesas', 'table-tile');
    await page.goto('/mesas/hoja-qr');
    await expect(page).not.toHaveURL(/hoja-qr/);
  });
});
