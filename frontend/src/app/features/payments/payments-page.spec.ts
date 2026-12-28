import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Account, AccountDetail } from '../accounts/accounts.model';
import { ACCOUNTS_URL } from '../accounts/accounts.service';
import { PAYMENT_ERROR_MESSAGES, PAYMENT_FORBIDDEN_MESSAGE, PaymentMethod, referenceRule } from './payments.model';
import { RESTAURANT_URL } from '../restaurant/restaurant.service';
import { CASHIER_ME_URL, PAYMENT_METHODS_URL } from './payments.service';
import { PaymentsPage } from './payments-page';

const LIST_URL = `${ACCOUNTS_URL}?status=PAYMENT_REQUESTED`;
const ACCOUNT: Account = {
  id: 5, ticketNumber: 12, tableId: 3, tableNumber: 4, status: 'PAYMENT_REQUESTED', waiterId: 1, waiterName: 'Laura Gómez',
  openedAt: '2026-12-02T18:00:00Z', version: 7, total: 45000,
};
const DETAIL: AccountDetail = {
  id: 5, ticketNumber: 12, table: { id: 3, number: 4 }, status: 'PAYMENT_REQUESTED', waiterId: 1, waiterName: 'Laura Gómez',
  openedAt: '2026-12-02T18:00:00Z', version: 7, total: 45000,
  commands: [{
    id: 9, sequence: 1, sentAt: '2026-12-02T18:05:00Z',
    items: [
      { id: 22, product: 'Papas fritas', quantity: 1, unitPrice: 9000, note: null, status: 'DELIVERED' },
      { id: 23, product: 'Trucha', quantity: 4, unitPrice: 9000, note: null, status: 'DELIVERED' },
      { id: 24, product: 'Gaseosa', quantity: 1, unitPrice: 5000, note: null, status: 'CANCELLED' },
    ],
  }],
};
const METHODS: PaymentMethod[] = [
  { code: 'CASH', name: 'Efectivo', isCash: true },
  { code: 'NEQUI', name: 'Nequi', isCash: false },
  { code: 'DAVIPLATA', name: 'Daviplata', isCash: false },
  { code: 'CARD', name: 'Tarjeta', isCash: false },
];
const RESULT = {
  paymentId: 55, account: { id: 5, status: 'CLOSED' }, table: { id: 3, status: 'FREE' }, total: 45000,
  lines: [{ method: 'CASH', amount: 20000 }, { method: 'NEQUI', amount: 25000 }], paidAt: '2026-12-06T15:00:00Z',
};
const PAY_URL = `${ACCOUNTS_URL}/5/payment`;

describe('PaymentsPage', () => {
  let fixture: ComponentFixture<PaymentsPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  /** "Mi actividad" (its own spec) loads whenever the list view shows; here it just answers empty. */
  const answerActivity = () => {
    for (const r of http.match((q) => q.url === `${RESTAURANT_URL}/identity`)) r.flush({ name: 'Monguí Tierra y Sabor', hasLogo: false });
    for (const r of http.match((q) => q.url.startsWith(CASHIER_ME_URL))) {
      if (r.request.url.endsWith('/summary')) r.flush({ from: '', to: '', payments: 0, total: 0, average: 0, methods: [] });
      else r.flush({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    }
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    answerActivity();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const text = (s: string) => $(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function create(list: Account[] = [ACCOUNT]): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaymentsPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush(list);
    await settle();
  }

  /** Opens the ticket of the first account and, by default, the payment step ("Cobrar"). */
  async function openDetail(detail: AccountDetail = DETAIL, openPay = true): Promise<void> {
    $('[data-testid="pending-row"]')?.click();
    http.expectOne(`${ACCOUNTS_URL}/5`).flush(detail);
    http.expectOne(PAYMENT_METHODS_URL).flush(METHODS);
    await settle();
    if (openPay) {
      $('[data-testid="charge"]')?.click();
      await settle();
    }
  }

  /**
   * The first line is made with a big method button (cash); the next ones with "Dividir / Agregar otra línea", which asks
   * for the method: without one, the first method not used yet.
   */
  async function addLine(code?: string): Promise<void> {
    const split = $('[data-testid="add-line"]');
    if (!split) {
      await choose(code ?? 'CASH');
      return;
    }
    split.click();
    await settle();
    const used = all('[data-testid="pay-line"] select').map((e) => (e as HTMLSelectElement).value);
    if (used.length === 0) used.push(all('[data-testid^="method-"][aria-pressed="true"]')[0]?.dataset['testid']?.slice(7) ?? '');
    const pick = code ?? METHODS.map((m) => m.code).find((c) => !used.includes(c));
    $(`[data-testid="add-method-${pick}"]`)?.click();
    await settle();
  }

  const choose = async (code: string) => {
    $(`[data-testid="method-${code}"]`)?.click();
    await settle();
  };

  async function type(testid: string, index: number, value: string): Promise<void> {
    const el = all(`[data-testid="${testid}"]`)[index] as HTMLInputElement | HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    fixture.detectChanges();
    await settle();
  }

  async function fillTwoLines(): Promise<void> {
    await addLine();
    await addLine();
    await type('line-amount', 0, '20000');
    await type('line-amount', 1, '25000');
    if (all('[data-testid="line-reference"]').length) await type('line-reference', 0, 'NQ123456');
  }

  const submit = () => $('[data-testid="submit-payment"]') as HTMLButtonElement;
  const pay = () => {
    submit().click();
    fixture.detectChanges();
    ($('[data-testid="confirm-payment"]') as HTMLButtonElement | null)?.click();
  };

  afterEach(() => {
    // After a payment the page re-reads the saved receipt; tests that do not care about it just let it fail (the page keeps its own).
    http.match((r) => r.method === 'GET' && r.url === PAY_URL).forEach((r) => r.flush(null, { status: 404, statusText: 'Not Found' }));
    http.verify();
    vi.useRealTimers();
  });

  it('lists the accounts to collect with table, waiter and total, and shows the empty state', async () => {
    await create();
    const row = text('[data-testid="pending-row"]');
    expect(row).toContain('Mesa 4');
    expect(row).toContain('Laura Gómez');
    expect(row).toMatch(/45\.000/);
    fixture.destroy();
    TestBed.resetTestingModule();
    await create([]);
    expect(text('[data-testid="pending-empty"]')).toContain('No hay cuentas por cobrar');
  });

  it('"Actualizar" reloads the list and the page refreshes it every 20 s until destroyed', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await create();
    $('[data-testid="refresh"]')?.click();
    http.expectOne(LIST_URL).flush([]);
    await settle();
    expect($('[data-testid="pending-empty"]')).not.toBeNull();
    vi.advanceTimersByTime(20_000);
    http.expectOne(LIST_URL).flush([ACCOUNT]);
    await settle();
    expect(all('[data-testid="pending-row"]')).toHaveLength(1);
    fixture.destroy();
    vi.advanceTimersByTime(60_000);
    http.expectNone(LIST_URL);
  });

  it('shows the list error', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaymentsPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush({ status: 500 }, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(text('[data-testid="pending-error"]')).toContain('No se pudieron cargar las cuentas por cobrar');
  });

  it('shows the status with icon and text, the open counter and filters by search and waiter', async () => {
    const other: Account = { ...ACCOUNT, id: 6, ticketNumber: 13, tableNumber: 9, waiterName: 'Andrés Ruiz' };
    await create([ACCOUNT, other]);
    expect(text('[data-testid="pending-row"]')).toContain('Cuenta solicitada');
    expect(text('[data-testid="open-count"]')).toBe('2');
    expect($('[data-testid="open-count"]')?.getAttribute('aria-label')).toBe('2 cuentas abiertas');
    const search = $('[data-testid="search"]') as HTMLInputElement;
    search.value = 'andres';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(all('[data-testid="pending-row"]')).toHaveLength(1);
    expect(text('[data-testid="pending-row"]')).toContain('Mesa 9');
    search.value = '77';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect($('[data-testid="no-match"]')).not.toBeNull();
    $('[data-testid="clear-filters"]')?.click();
    fixture.detectChanges();
    expect(all('[data-testid="pending-row"]')).toHaveLength(2);
    all('[data-testid="waiter-chip"]')[1].click();
    fixture.detectChanges();
    expect(all('[data-testid="pending-row"]')).toHaveLength(1);
    expect(text('[data-testid="pending-row"]')).toContain('Laura Gómez');
  });

  it('renders the digital ticket and asks for confirmation before registering the payment', async () => {
    await create();
    await openDetail(DETAIL, false);
    expect(text('[data-testid="ticket-number"]')).toBe('#12');
    expect(text('[data-testid="ticket-table"]')).toContain('4');
    expect(text('[data-testid="ticket-count"]')).toBe('5 productos');
    expect($('[data-testid="pay-sheet"]')).toBeNull();
    $('[data-testid="charge"]')?.click();
    await settle();
    await addLine();
    submit().click();
    fixture.detectChanges();
    expect($('[data-testid="confirm-panel"]')).not.toBeNull();
    http.expectNone(PAY_URL);
    $('[data-testid="cancel-confirm"]')?.click();
    fixture.detectChanges();
    expect($('[data-testid="confirm-panel"]')).toBeNull();
    http.expectNone(PAY_URL);
  });

  it('shows each product on ONE line ("4 × Trucha" and its subtotal), with no kitchen status, and leaves cancelled ones out', async () => {
    await create();
    await openDetail(DETAIL, false);
    const items = all('[data-testid="pay-item"]');
    expect(items).toHaveLength(2);
    expect(text('[data-testid="pay-item-name"]')).toBe('1 × Papas fritas');
    expect(items[1].querySelector('[data-testid="pay-item-name"]')?.textContent?.trim()).toBe('4 × Trucha');
    expect(items[1].textContent).toMatch(/36\.000/);
    expect(items[1].textContent).not.toMatch(/Entregado|Pendiente|Listo|preparación/);
    expect(items[1].querySelector('.pill')).toBeNull();
    expect(root.textContent).not.toContain('Gaseosa');
    expect(text('[data-testid="cancelled-note"]')).toContain('1 producto cancelado');
    expect(text('[data-testid="pay-total"]')).toMatch(/45\.000/);
    expect($('[data-testid="undelivered-warning"]')).toBeNull();
    // One command: no group title.
    expect($('.command-title')).toBeNull();
  });

  it('groups by command with a quiet title only when there is more than one', async () => {
    await create();
    const second = { id: 10, sequence: 2, sentAt: '2026-12-02T18:30:00Z', items: [{ id: 30, product: 'Ajiaco', quantity: 2, unitPrice: 30000, note: null, status: 'DELIVERED' as const }] };
    await openDetail({ ...DETAIL, commands: [...DETAIL.commands, second] }, false);
    expect(all('.command-title').map((e) => e.textContent?.trim())).toEqual(['Comanda 1', 'Comanda 2']);
    expect(all('[data-testid="pay-item-name"]').map((e) => e.textContent?.trim())).toContain('2 × Ajiaco');
  });

  it('keeps the TOTAL and the "Cobrar" button in the sticky footer of the ticket', async () => {
    await create();
    await openDetail(DETAIL, false);
    expect($('.foot [data-testid="pay-total"]')?.textContent).toMatch(/45\.000/);
    const charge = $('.foot [data-testid="charge"]') as HTMLButtonElement;
    expect(charge.textContent?.trim()).toBe('Cobrar');
    expect(charge.disabled).toBe(false);
    expect($('.body [data-testid="charge"]')).toBeNull();
  });

  it('lists the requested bills first', async () => {
    const open: Account = { ...ACCOUNT, id: 6, ticketNumber: 13, tableNumber: 9, status: 'OPEN', openedAt: '2026-12-02T17:00:00Z' };
    await create([open, ACCOUNT]);
    expect(all('[data-testid="pending-row"]').map((r) => r.textContent)).toEqual([expect.stringContaining('Mesa 4'), expect.stringContaining('Mesa 9')]);
  });

  it('opens on "Por cobrar" with the counter and switches to "Historial" and back', async () => {
    await create([ACCOUNT, { ...ACCOUNT, id: 6, tableNumber: 9 }]);
    expect($('[role="tablist"]')).not.toBeNull();
    expect($('[data-testid="tab-pending"]')?.getAttribute('aria-selected')).toBe('true');
    expect($('[data-testid="tab-history"]')?.getAttribute('aria-selected')).toBe('false');
    expect(text('[data-testid="open-count"]')).toBe('2');
    expect($('[data-testid="my-activity"]')).toBeNull();
    $('[data-testid="tab-history"]')?.click();
    await settle();
    expect($('[data-testid="tab-history"]')?.getAttribute('aria-selected')).toBe('true');
    expect($('[data-testid="my-activity"]')).not.toBeNull();
    expect($('[data-testid="pending-row"]')).toBeNull();
    expect(text('[data-testid="open-count"]')).toBe('2');
    $('[data-testid="tab-pending"]')?.click();
    await settle();
    expect(all('[data-testid="pending-row"]')).toHaveLength(2);
    expect($('[data-testid="my-activity"]')).toBeNull();
  });

  it('shows each line options and the surcharge only when it is above 0', async () => {
    await create();
    const base = DETAIL.commands[0].items[0];
    const options = [{ groupName: 'Tipo', name: 'Ranchera', extraPrice: 1000 }, { groupName: 'Salsa', name: 'Rosada', extraPrice: 0 }];
    await openDetail({ ...DETAIL, commands: [{ ...DETAIL.commands[0], items: [{ ...base, options }, { ...base, id: 99 }] }] });
    const items = all('[data-testid="pay-item"]');
    expect(items[0].textContent).toContain('Ranchera');
    expect(items[0].textContent).toContain('Rosada');
    expect(all('[data-testid="pay-option-extra"]')).toHaveLength(1);
    expect(items[0].querySelector('[data-testid="pay-option-extra"]')?.textContent).toMatch(/\+ .*1\.000/);
    expect(items[1].querySelector('[data-testid="pay-options"]')).toBeNull();
  });

  it('warns (without blocking) when a dish is not delivered yet', async () => {
    await create();
    const pending = { ...DETAIL, commands: [{ ...DETAIL.commands[0], items: [{ ...DETAIL.commands[0].items[0], status: 'READY' as const }] }] };
    await openDetail(pending, false);
    expect(text('[data-testid="undelivered-warning"]')).toContain('platos que aún no se han entregado');
    expect(($('[data-testid="charge"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('enables the submit only when the lines sum the total, with the running difference', async () => {
    await create();
    await openDetail();
    expect(submit().disabled).toBe(true);
    await addLine();
    // A single method carries the whole total: nothing to type, the pay button is ready.
    expect(all('[data-testid="line-amount"]')).toHaveLength(0);
    expect(submit().disabled).toBe(false);
    expect(submit().textContent).toMatch(/Cobrar.*45\.000/);
    await addLine(); // split: the first line keeps the total, the second is empty
    await type('line-method', 1, 'CARD'); // card: the reference is optional
    expect((all('[data-testid="line-amount"]')[0] as HTMLInputElement).value).toBe('45000');
    expect(submit().disabled).toBe(true);
    await type('line-amount', 0, '20000');
    expect(text('[data-testid="pay-remaining"]')).toMatch(/Faltan.*25\.000/);
    expect(submit().disabled).toBe(true);
    await type('line-amount', 1, '30000');
    expect(text('[data-testid="pay-remaining"]')).toMatch(/Sobran.*5\.000/);
    expect(submit().disabled).toBe(true);
    await type('line-amount', 1, '0');
    expect(submit().disabled).toBe(true);
    await type('line-amount', 1, '25000.5');
    expect(submit().disabled).toBe(true);
    await type('line-amount', 1, '25000');
    expect(submit().disabled).toBe(false);
  });

  it('rejects a second cash line and lets a line be removed', async () => {
    await create();
    await openDetail();
    await fillTwoLines();
    expect(submit().disabled).toBe(false);
    await type('line-method', 1, 'CASH');
    expect(text('[data-testid="pay-error"]')).toContain('El efectivo va en una sola línea');
    expect(submit().disabled).toBe(true);
    await type('line-method', 1, 'NEQUI');
    expect($('[data-testid="pay-error"]')).toBeNull();
    all('[data-testid="remove-line"]')[1].click();
    await settle();
    // Back to a single line: the big method buttons are back and the amount is the whole total again.
    expect(all('[data-testid="line-amount"]')).toHaveLength(0);
    expect($('[data-testid="method-NEQUI"]')).not.toBeNull();
    expect(submit().disabled).toBe(false); // back to one method: that line takes the whole total
  });

  it('pays with two methods: exact body and Idempotency-Key, then shows "Cuenta cerrada" and goes back to a fresh list', async () => {
    await create();
    await openDetail();
    await fillTwoLines();
    await type('line-method', 1, 'NEQUI');
    await type('line-reference', 0, 'NQ123456');
    pay();
    const req = http.expectOne(PAY_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 20000 }, { method: 'NEQUI', amount: 25000, reference: 'NQ123456' }] });
    expect(req.request.headers.get('Idempotency-Key')).toMatch(/\S{16,}/);
    req.flush(RESULT, { status: 201, statusText: 'Created' });
    await settle();
    expect(text('[data-testid="payment-result"]')).toContain('Cuenta cerrada');
    expect(text('[data-testid="payment-result"]')).toContain('La mesa 4 quedó libre');
    expect(text('[data-testid="result-total"]')).toMatch(/45\.000/);
    expect(all('[data-testid="result-line"]').map((l) => l.textContent)).toEqual([
      expect.stringContaining('Efectivo'), expect.stringContaining('Nequi'),
    ]);
    $('[data-testid="result-done"]')?.click();
    http.expectOne(LIST_URL).flush([]);
    await settle();
    expect($('[data-testid="pending-empty"]')).not.toBeNull();
    expect($('[data-testid="payment-result"]')).toBeNull();
  });

  it('protects against a double tap: one request while sending', async () => {
    await create();
    await openDetail();
    await addLine();
    pay();
    pay();
    fixture.detectChanges();
    expect(submit().disabled).toBe(true);
    const req = http.expectOne(PAY_URL);
    req.flush(RESULT, { status: 201, statusText: 'Created' });
    await settle();
  });

  it('retries the identical body with the SAME key after a network failure, and uses a NEW key when the lines change', async () => {
    await create();
    await openDetail();
    await addLine();
    pay();
    const first = http.expectOne(PAY_URL);
    const key = first.request.headers.get('Idempotency-Key');
    first.error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(text('[data-testid="pay-error"]')).toContain('No se pudo conectar');
    expect(submit().disabled).toBe(false);
    pay();
    const retry = http.expectOne(PAY_URL);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.error(new ProgressEvent('error'), { status: 0 });
    await settle();
    await choose('CARD');
    pay();
    const changed = http.expectOne(PAY_URL);
    expect(changed.request.headers.get('Idempotency-Key')).not.toBe(key);
    changed.flush(RESULT, { status: 200, statusText: 'OK', headers: { 'Idempotency-Replayed': 'true' } });
    await settle();
    expect(text('[data-testid="payment-result"]')).toContain('Cuenta cerrada');
  });

  it('an account with total 0 is closed with no lines', async () => {
    await create();
    await openDetail({ ...DETAIL, total: 0, commands: [] });
    expect($('[data-testid="add-line"]')).toBeNull();
    expect(submit().disabled).toBe(false);
    pay();
    const req = http.expectOne(PAY_URL);
    expect(req.request.body).toEqual({ expectedVersion: 7, lines: [] });
    req.flush({ ...RESULT, total: 0, lines: [] }, { status: 201, statusText: 'Created' });
    await settle();
    expect(text('[data-testid="payment-result"]')).toContain('Cuenta cerrada');
  });

  async function failWith(status: number, code: string | null): Promise<TestRequest> {
    await create();
    await openDetail();
    await addLine();
    pay();
    const req = http.expectOne(PAY_URL);
    req.flush(code ? { status, code, detail: 'detalle del servidor' } : { status }, { status, statusText: 'Error' });
    await settle();
    return req;
  }

  it('STALE_ACCOUNT reloads the detail, keeps the cashier on it and asks to review', async () => {
    await failWith(409, 'STALE_ACCOUNT');
    http.expectOne(`${ACCOUNTS_URL}/5`).flush({ ...DETAIL, version: 8, total: 54000 });
    await settle();
    expect(text('[data-testid="pay-error"]')).toBe(PAYMENT_ERROR_MESSAGES['STALE_ACCOUNT']);
    expect(text('[data-testid="pay-total"]')).toMatch(/54\.000/);
    expect(all('[data-testid="line-amount"]')).toHaveLength(0);
    await addLine();
    pay();
    expect(http.expectOne(PAY_URL).request.body.expectedVersion).toBe(8);
  });

  it.each([
    ['PAYMENT_MISMATCH', 409],
    ['UNDELIVERED_ITEMS', 409],
    ['PAYMENT_METHOD_INVALID', 422],
  ])('%s shows its message and keeps the account on screen', async (code, status) => {
    await failWith(status, code);
    expect(text('[data-testid="pay-error"]')).toBe(PAYMENT_ERROR_MESSAGES[code]);
    expect($('[data-testid="pay-item"]')).not.toBeNull();
    expect(submit().disabled).toBe(false);
  });

  it('CASH_CLOSED asks the administrator to open the register, offers no link to /caja and keeps the account untouched', async () => {
    await failWith(403, 'CASH_CLOSED');
    expect(text('[data-testid="pay-error"]')).toBe('No hay caja abierta: pide al administrador que la abra para poder cobrar.');
    expect(PAYMENT_ERROR_MESSAGES['CASH_CLOSED']).toBe('No hay caja abierta: pide al administrador que la abra para poder cobrar.');
    expect($('[data-testid="open-cash-link"]')).toBeNull();
    expect(root.querySelector('a[href="/caja"]')).toBeNull();
    expect($('[data-testid="pay-item"]')).not.toBeNull();
    expect(submit().disabled).toBe(false);
    expect($('[data-testid="payment-result"]')).toBeNull();
  });

  it('CASH_CLOSE_REQUIRED keeps the account and the typed lines, offers no link to /caja and retries with the same key', async () => {
    const rejected = await failWith(409, 'CASH_CLOSE_REQUIRED');
    expect(text('[data-testid="pay-error"]')).toBe('La caja anterior no se ha cerrado: pide al administrador que la cierre y abra un nuevo turno.');
    expect(root.querySelector('a[href="/caja"], a[href="/arqueo"]')).toBeNull();
    expect($('[data-testid="pay-item"]')).not.toBeNull();
    expect($('[data-testid="payment-result"]')).toBeNull();
    pay();
    const retry = http.expectOne(PAY_URL);
    expect(retry.request.body).toEqual(rejected.request.body);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(rejected.request.headers.get('Idempotency-Key'));
  });

  it('UNDELIVERED_ITEMS message tells the account stays open', () => {
    expect(PAYMENT_ERROR_MESSAGES['UNDELIVERED_ITEMS']).toContain('aún no se han entregado');
    expect(PAYMENT_ERROR_MESSAGES['UNDELIVERED_ITEMS']).toContain('La cuenta sigue abierta');
  });

  it.each(['ACCOUNT_NOT_OPEN', 'CLOSE_NOT_REQUESTED'])('%s goes back to the list, refreshed, with its message', async (code) => {
    await failWith(409, code);
    http.expectOne(LIST_URL).flush([]);
    await settle();
    expect($('[data-testid="pending-empty"]')).not.toBeNull();
    expect(text('[data-testid="pending-notice"]')).toBe(PAYMENT_ERROR_MESSAGES[code]);
  });

  it('403 shows the permission message', async () => {
    await failWith(403, null);
    expect(text('[data-testid="pay-error"]')).toBe(PAYMENT_FORBIDDEN_MESSAGE);
  });

  it('keeps a detail-load failure on the list', async () => {
    await create();
    $('[data-testid="pending-row"]')?.click();
    http.expectOne(`${ACCOUNTS_URL}/5`).flush({ status: 500 }, { status: 500, statusText: 'x' });
    http.expectOne(PAYMENT_METHODS_URL).flush(METHODS);
    await settle();
    expect(text('[data-testid="pending-error"]')).toContain('No se pudo cargar la cuenta');
  });

  describe('transaction references (per line)', () => {
    const refs = () => all('[data-testid="line-reference"]') as HTMLInputElement[];

    async function twoLines(second: string): Promise<void> {
      await addLine();
      await addLine();
      await type('line-amount', 0, '20000');
      await type('line-amount', 1, '25000');
      await type('line-method', 1, second);
    }

    it('rules per method: Nequi, Daviplata and transfer require it, card allows it, cash has none', () => {
      const by = (code: string) => METHODS.find((m) => m.code === code);
      expect(referenceRule(by('NEQUI'))).toBe('required');
      expect(referenceRule(by('DAVIPLATA'))).toBe('required');
      expect(referenceRule({ code: 'TRANSFER', name: 'Transferencia', isCash: false })).toBe('required');
      expect(referenceRule(by('CARD'))).toBe('optional');
      expect(referenceRule(by('CASH'))).toBe('none');
    });

    it('a digital line asks for its reference and blocks the submit until it is typed; cash shows no field', async () => {
      await create();
      await openDetail();
      await twoLines('NEQUI');
      expect(refs()).toHaveLength(1); // the cash line has no field
      expect(refs()[0].getAttribute('aria-required')).toBe('true');
      expect(submit().disabled).toBe(true);
      await type('line-reference', 0, '   ');
      expect(submit().disabled).toBe(true);
      await type('line-reference', 0, 'NQ123456');
      expect(submit().disabled).toBe(false);
    });

    it('card is optional: the submit is enabled without a reference and none is sent', async () => {
      await create();
      await openDetail();
      await twoLines('CARD');
      expect(submit().disabled).toBe(false);
      pay();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 20000 }, { method: 'CARD', amount: 25000 }] });
      req.flush(RESULT, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('changing the method clears the reference: it never travels to the new method', async () => {
      await create();
      await openDetail();
      await twoLines('NEQUI');
      await type('line-reference', 0, 'NQ123456');
      await type('line-method', 1, 'DAVIPLATA');
      expect(refs()[0].value).toBe('');
      expect(submit().disabled).toBe(true);
      await type('line-method', 1, 'CASH');
      expect(refs()).toHaveLength(0);
      await type('line-method', 1, 'NEQUI');
      expect(refs()[0].value).toBe('');
    });

    it('a combined payment sends each line with its own reference and the cash line with none', async () => {
      await create();
      await openDetail();
      await addLine();
      await choose('NEQUI');
      await addLine();
      await type('line-amount', 0, '20000');
      await type('line-method', 1, 'DAVIPLATA');
      await type('line-amount', 1, '15000');
      await addLine();
      expect(all('[data-testid="line-method"]').map((e) => (e as HTMLSelectElement).value)).toEqual(['NEQUI', 'DAVIPLATA', 'CASH']);
      await type('line-reference', 0, 'NQ123456');
      await type('line-reference', 1, ' DV987654 ');
      expect(submit().disabled).toBe(false);
      pay();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body).toEqual({
        expectedVersion: 7,
        lines: [
          { method: 'NEQUI', amount: 20000, reference: 'NQ123456' },
          { method: 'DAVIPLATA', amount: 15000, reference: 'DV987654' },
          { method: 'CASH', amount: 10000 },
        ],
      });
      req.flush({ ...RESULT, lines: req.request.body.lines }, { status: 201, statusText: 'Created' });
      await settle();
      expect(all('[data-testid="result-reference"]').map((e) => e.textContent?.trim())).toEqual(['Referencia: NQ123456', 'Referencia: DV987654']);
    });

    it('editing a line after a failed attempt keeps its reference and a new body gets a new key', async () => {
      await create();
      await openDetail();
      await twoLines('NEQUI');
      await type('line-reference', 0, 'NQ123456');
      pay();
      const first = http.expectOne(PAY_URL);
      first.error(new ProgressEvent('error'));
      await settle();
      expect(refs()[0].value).toBe('NQ123456');
      await type('line-reference', 0, 'NQ999999');
      pay();
      const second = http.expectOne(PAY_URL);
      expect(second.request.body.lines[1].reference).toBe('NQ999999');
      expect(second.request.headers.get('Idempotency-Key')).not.toBe(first.request.headers.get('Idempotency-Key'));
      second.flush({ ...RESULT, lines: second.request.body.lines }, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('the receipt is built from the saved payment (GET), with each reference, and the print button prints', async () => {
      await create();
      await openDetail();
      await twoLines('NEQUI');
      await type('line-reference', 0, 'NQ123456');
      pay();
      http.expectOne(PAY_URL).flush({ ...RESULT, lines: [{ method: 'CASH', amount: 20000 }, { method: 'NEQUI', amount: 25000, reference: 'NQ123456' }] }, { status: 201, statusText: 'Created' });
      await settle();
      const get = http.expectOne((r) => r.method === 'GET' && r.url === PAY_URL);
      get.flush({
        paymentId: 55, ticketNumber: 12, tableNumber: 4, total: 45000, paidAt: '2026-12-06T15:00:00Z',
        lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 20000 }, { method: 'NEQUI', methodName: 'Nequi', amount: 25000, reference: 'SAVED-777' }],
      });
      await settle();
      expect(text('[data-testid="receipt-title"]')).toBe('COMPROBANTE DE PAGO');
      expect(text('[data-testid="receipt-account"]')).toBe('Cuenta 12');
      expect(text('[data-testid="receipt-table"]')).toBe('Mesa 4');
      expect(text('[data-testid="receipt-when"]')).toContain('06/12/2026');
      expect(all('[data-testid="receipt-line"]').map((l) => l.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        expect.stringMatching(/^EFECTIVO\s*Valor: .*20\.000$/), expect.stringMatching(/^NEQUI\s*Valor: .*25\.000\s*Referencia: SAVED-777$/),
      ]);
      expect(all('[data-testid="receipt-reference"]')).toHaveLength(1); // cash prints none
      expect(text('[data-testid="receipt-total"]')).toMatch(/TOTAL: .*45\.000/);
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
      $('[data-testid="print-receipt"]')?.click();
      expect(print).toHaveBeenCalledOnce();
      print.mockRestore();
    });

    it('the receipt does not invent establishment or tax data', async () => {
      await create();
      await openDetail();
      await twoLines('CARD');
      pay();
      http.expectOne(PAY_URL).flush(RESULT, { status: 201, statusText: 'Created' });
      await settle();
      const receipt = text('[data-testid="payment-receipt"]');
      expect(receipt).not.toMatch(/(NIT|IVA|RUT|Resoluci[oó]n|Direcci[oó]n|Tel[eé]fono)/i);
    });
  });

  describe('cash handed over and change', () => {
    const ACCOUNT_39500 = { ...ACCOUNT, total: 39500 };
    const DETAIL_39500: AccountDetail = {
      ...DETAIL,
      total: 39500,
      commands: [{ id: 9, sequence: 1, sentAt: '2026-12-02T18:05:00Z', items: [{ id: 22, product: 'Bandeja', quantity: 1, unitPrice: 39500, note: null, status: 'DELIVERED' }] }],
    };
    const RESULT_39500 = { ...RESULT, total: 39500, lines: [{ method: 'CASH', amount: 39500, cashReceivedAmount: 100000, cashChange: 60500 }] };

    it('$39.500 with $100.000 received: sends amount 39.500 and cashReceivedAmount 100.000, shows the change the server saved', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      await addLine();
      await type('cash-received', 0, '100000');
      expect(text('[data-testid="pay-change"]')).toMatch(/60\.500/);
      expect(submit().disabled).toBe(false);
      pay();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 39500, cashReceivedAmount: 100000 }] }); // applied stays 39.500
      req.flush(RESULT_39500, { status: 201, statusText: 'Created' });
      await settle();
      expect(text('[data-testid="result-received"]')).toMatch(/100\.000/);
      expect(text('[data-testid="result-applied"]')).toMatch(/39\.500/);
      expect(text('[data-testid="result-change"]')).toMatch(/60\.500/);
      expect(text('[data-testid="result-total"]')).toMatch(/39\.500/);
    });

    it('quick buttons: exact amount and the notes that cover it; tapping one fills the received value and the big change', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      expect($('[data-testid="cash-box"]')).toBeNull();
      await addLine();
      const quick = () => all('[data-testid="quick-cash"]');
      expect(quick().map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        expect.stringMatching(/^Exacto .*39\.500$/), expect.stringMatching(/50\.000$/), expect.stringMatching(/100\.000$/), expect.stringMatching(/200\.000$/),
      ]);
      quick()[0].click();
      await settle();
      expect((all('[data-testid="cash-received"]')[0] as HTMLInputElement).value).toBe('39500');
      expect(text('[data-testid="pay-change"]')).toMatch(/Cambio a devolver.*\$\s?0/);
      quick()[1].click();
      await settle();
      expect(text('[data-testid="pay-change"]')).toMatch(/10\.500/);
      quick()[3].click();
      await settle();
      expect(text('[data-testid="pay-change"]')).toMatch(/160\.500/);
      expect(submit().disabled).toBe(false);
      pay();
      expect(http.expectOne(PAY_URL).request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 39500, cashReceivedAmount: 200000 }] });
    });

    it('a note smaller than the cash line is not offered', async () => {
      await create([ACCOUNT_39500]);
      await openDetail({ ...DETAIL_39500, total: 120000, commands: [{ ...DETAIL_39500.commands[0], items: [{ ...DETAIL_39500.commands[0].items[0], unitPrice: 120000 }] }] });
      await addLine();
      expect(all('[data-testid="quick-cash"]').map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        expect.stringMatching(/^Exacto .*120\.000$/), expect.stringMatching(/200\.000$/),
      ]);
    });

    it('typing 100.000 as the CASH amount is still rejected (the account only takes its total)', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      await addLine();
      await addLine();
      await type('line-amount', 0, '100000');
      expect(submit().disabled).toBe(true);
      expect(text('[data-testid="pay-remaining"]')).toContain('Sobran');
    });

    it('received below the cash line says how much is missing, shows no change and blocks the payment until fixed or cleared', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      await addLine();
      await type('cash-received', 0, '30000');
      expect(text('[data-testid="pay-change-short"]')).toMatch(/9\.500/);
      expect($('[data-testid="pay-change"]')).toBeNull();
      expect(submit().disabled).toBe(true);
      await type('cash-received', 0, '');
      expect(submit().disabled).toBe(false);
    });

    it('without a received value the body carries no cashReceivedAmount (the server assumes an exact payment)', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      await addLine();
      pay();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 39500 }] });
      req.flush({ ...RESULT_39500, lines: [{ method: 'CASH', amount: 39500, cashReceivedAmount: 39500, cashChange: 0 }] }, { status: 201, statusText: 'Created' });
      await settle();
      expect(text('[data-testid="result-change"]')).toMatch(/0/);
      expect(text('[data-testid="result-received"]')).toMatch(/39\.500/);
    });

    it('with a combined payment the change is computed against the CASH line only', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      await addLine();
      await addLine();
      await type('line-amount', 0, '20000');
      await type('line-amount', 1, '19500');
      await type('line-method', 1, 'NEQUI');
      await type('line-reference', 0, 'NQ777');
      await type('cash-received', 0, '50000');
      expect(text('[data-testid="pay-change"]')).toMatch(/30\.000/);
      expect(text('[data-testid="pay-remaining"]')).toContain('Cuadra');
      pay();
      const req = http.expectOne(PAY_URL);
      // Only the CASH line carries the received cash; Nequi keeps its reference exactly as before.
      expect(req.request.body.lines).toEqual([
        { method: 'CASH', amount: 20000, cashReceivedAmount: 50000 },
        { method: 'NEQUI', amount: 19500, reference: 'NQ777' },
      ]);
      req.flush({ ...RESULT_39500, lines: [{ method: 'CASH', amount: 20000, cashReceivedAmount: 50000, cashChange: 30000 }, { method: 'NEQUI', amount: 19500, reference: 'NQ777' }] }, { status: 201, statusText: 'Created' });
    });

    it('without a cash line there is no cash-received field', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      await addLine();
      await choose('NEQUI');
      expect($('[data-testid="cash-received"]')).toBeNull();
    });
  });

  describe('split payment and amount entry (account of $75.000)', () => {
    const BIG: AccountDetail = { ...DETAIL, total: 75000 };
    const amounts = () => all('[data-testid="line-amount"]').map((el) => (el as HTMLInputElement).value);
    const remaining = () => text('[data-testid="pay-remaining"]');
    const reason = () => text('[data-testid="pay-blocked"]');

    async function openBig(): Promise<void> {
      await create([{ ...ACCOUNT, total: 75000 }]);
      await openDetail(BIG);
      await choose('CASH');
    }

    /** Cash, then split with Nequi and type its amount and reference. */
    async function splitWithNequi(amount = '40000'): Promise<void> {
      await openBig();
      await addLine();
      await type('line-amount', 1, amount);
      await type('line-reference', 0, 'NQ1');
    }

    async function addDaviplata(amount: string): Promise<void> {
      await addLine();
      await type('line-amount', 2, amount);
      await type('line-reference', 1, 'DP1');
    }

    it('1. the first line takes the total minus the others', async () => {
      await splitWithNequi();
      expect(amounts()).toEqual(['35000', '40000']);
      expect(remaining()).toContain('Cuadra');
      expect(submit().disabled).toBe(false);
    });

    it('2. adding another method recalculates it', async () => {
      await splitWithNequi();
      await addDaviplata('10000');
      expect(amounts()).toEqual(['25000', '40000', '10000']);
      expect(remaining()).toContain('Cuadra');
      expect(submit().disabled).toBe(false);
    });

    it('3. removing a method recalculates it, and back to one method it takes the whole total', async () => {
      await splitWithNequi();
      await addDaviplata('10000');
      all('[data-testid="remove-line"]')[1].click();
      await settle();
      expect(amounts()).toEqual(['65000', '10000']);
      expect(remaining()).toContain('Cuadra');
      all('[data-testid="remove-line"]')[1].click();
      await settle();
      expect(amounts()).toEqual([]);
      pay();
      expect(http.expectOne(PAY_URL).request.body.lines).toEqual([{ method: 'CASH', amount: 75000 }]);
    });

    it('4. an edited first line is respected from then on', async () => {
      await splitWithNequi();
      await type('line-amount', 0, '30000');
      expect(remaining()).toMatch(/Faltan \$\s?5\.000/);
      expect(submit().disabled).toBe(true);
      await type('line-amount', 1, '45000');
      expect(amounts()).toEqual(['30000', '45000']);
    });

    it('5. never negative: the others above the total leave it at 0', async () => {
      await splitWithNequi('80000');
      expect(amounts()).toEqual(['0', '80000']);
      expect(remaining()).toMatch(/Sobran \$\s?5\.000/);
      expect(submit().disabled).toBe(true);
    });

    it('6. change is computed over the cash part only', async () => {
      await splitWithNequi();
      await type('cash-received', 0, '50.000');
      expect(text('[data-testid="pay-change"]')).toMatch(/15\.000/);
      expect(submit().disabled).toBe(false);
    });

    for (const written of ['80500', '80.500', '$ 80.500', '$\u00a080.500']) {
      it(`7. received written as "${written}" is 80500`, async () => {
        await openBig();
        await type('cash-received', 0, written);
        expect(text('[data-testid="pay-change"]')).toMatch(/Cambio a devolver\s*\$\s?5\.500/);
        pay();
        expect(http.expectOne(PAY_URL).request.body.lines).toEqual([{ method: 'CASH', amount: 75000, cashReceivedAmount: 80500 }]);
      });
    }

    it('8. received below the total says how much is missing next to the button', async () => {
      await openBig();
      await type('cash-received', 0, '50000');
      expect(reason()).toMatch(/faltan \$\s?25\.000/);
      expect(submit().disabled).toBe(true);
    });

    for (const written of ['80.5', '80,50', 'abc', '-80500', '80.50', '8.0500']) {
      it(`9. received "${written}" is rejected with a visible message`, async () => {
        await openBig();
        await type('cash-received', 0, written);
        expect(reason()).toContain('Efectivo recibido no válido');
        expect($('[data-testid="pay-change"]')).toBeNull();
        expect(submit().disabled).toBe(true);
      });
    }

    it('9b. the amount field uses the same parsing', async () => {
      await splitWithNequi('40.000');
      expect(amounts()[0]).toBe('35000');
      expect(submit().disabled).toBe(false);
      await type('line-amount', 1, '40,50');
      expect(reason()).toContain('Monto de Nequi no válido');
      expect(submit().disabled).toBe(true);
    });

    it('10. a valid split payment sends lines that sum the total', async () => {
      await splitWithNequi();
      await type('cash-received', 0, '50000');
      pay();
      expect(http.expectOne(PAY_URL).request.body.lines).toEqual([
        { method: 'CASH', amount: 35000, cashReceivedAmount: 50000 },
        { method: 'NEQUI', amount: 40000, reference: 'NQ1' },
      ]);
    });

    it('always shows why the button is disabled', async () => {
      await create([{ ...ACCOUNT, total: 75000 }]);
      await openDetail(BIG);
      expect(reason()).toContain('Elige un medio de pago');
      await choose('NEQUI');
      expect(reason()).toContain('Falta la referencia de Nequi');
      await addLine();
      expect(reason()).toContain('Escribe el monto de Efectivo');
      await type('line-amount', 1, '75000');
      expect(reason()).toContain('Nequi queda en $');
      expect($('.foot [data-testid="pay-sum"]')).not.toBeNull();
      expect($('.foot [data-testid="pay-remaining"]')).not.toBeNull();
    });
  });

  describe('cash part at $0 and the shortage message (account of $45.000)', () => {
    async function received30000(): Promise<void> {
      await create();
      await openDetail();
      await choose('CASH');
      await type('cash-received', 0, '30000');
    }

    for (const [others, label] of [['60000', 'above'], ['45000', 'exactly']] as const) {
      it(`shows no change while the others are ${label} the total, and recalculates it after`, async () => {
        await received30000();
        await addLine();
        await type('line-amount', 1, others);
        expect((all('[data-testid="line-amount"]')[0] as HTMLInputElement).value).toBe('0');
        expect($('[data-testid="pay-change"]')).toBeNull();
        expect($('[data-testid="pay-change-short"]')).toBeNull();
        expect(submit().disabled).toBe(true);
        await type('line-amount', 1, '20000');
        expect(text('[data-testid="pay-change"]')).toMatch(/Cambio a devolver\s*\$\s?5\.000/);
      });
    }

    const shortages = () => root.textContent!.match(/no alcanza/g)?.length ?? 0;

    it('says the cash is short only once, next to the button, and describes the field with it', async () => {
      await received30000();
      expect(shortages()).toBe(1);
      expect(text('.foot [data-testid="pay-change-short"]')).toMatch(/faltan \$\s?15\.000/);
      const field = $('[data-testid="cash-received"]')!;
      expect(field.getAttribute('aria-invalid')).toBe('true');
      const described = field.getAttribute('aria-describedby')!;
      expect(root.querySelector(`#${described}`)?.textContent).toContain('no alcanza');
    });

    it('keeps the shortage visible when something else is also missing', async () => {
      await received30000();
      await addLine();
      await type('line-amount', 1, '5000'); // cash takes 40000 and Nequi still lacks its reference
      expect(shortages()).toBe(1);
      expect(text('.foot [data-testid="pay-change-short"]')).toMatch(/faltan \$\s?10\.000/);
    });
  });

  it('with the switch off the charge request is the same as ever', async () => {
    await create();
    await openDetail();
    await choose('CASH');
    pay();
    const req = http.expectOne(PAY_URL);
    expect(req.request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 45000 }] });
    req.flush({ ...RESULT, lines: req.request.body.lines });
    await settle();
    expect($('[data-testid="result-breakdown"]')).toBeNull();
    expect(text('[data-testid="result-total"]')).toMatch(/45\.000/);
  });

  describe('partial payments', () => {
    const PARTS_URL = `${ACCOUNTS_URL}/5/payments`;
    const bill = (paid = 0, version = 7): AccountDetail => ({
      ...DETAIL, version, total: 640000, paid, balance: 640000 - paid, partialPaymentsEnabled: true,
    });
    const STATEMENT = {
      accountId: 5, status: 'PAYMENT_REQUESTED', total: 640000, paid: 100000, balance: 540000, version: 8, partialEnabled: true,
      payments: [{
        id: 71, at: '2026-12-06T15:00:00Z', cashier: 'Caja', amount: 100000, balanceAfter: 540000, status: 'ACTIVE',
        lines: [{ method: 'NEQUI', methodName: 'Nequi', amount: 100000, reference: 'NQ1' }],
      }],
    };
    const DONE = { paymentId: 71, accountId: 5, accountStatus: 'PAYMENT_REQUESTED', amount: 100000, balance: 540000, version: 8, paidAt: '2026-12-06T15:00:00Z' };

    const startAbono = async (value: string) => {
      $('[data-testid="toggle-abono"]')!.click();
      await settle();
      await type('abono-amount', 0, value);
    };
    const flushStatement = async () => {
      http.match((r) => r.method === 'GET' && r.url === PARTS_URL).forEach((r) => r.flush(STATEMENT));
      await settle();
    };
    const open = async (detail: AccountDetail = bill()) => {
      await create();
      await openDetail(detail);
      if (detail.paid) await flushStatement();
    };
    const post = () => http.expectOne((r) => r.method === 'POST' && r.url === PARTS_URL);

    it('with the switch off there is no balance box nor partial payment button', async () => {
      await create();
      await openDetail();
      expect($('[data-testid="sheet-balance-box"]')).toBeNull();
      expect($('[data-testid="toggle-abono"]')).toBeNull();
      expect(submit().textContent).toMatch(/Cobrar\s+\$/);
    });

    it('shows total, paid and balance with "Cobrar todo" first and "Abonar una parte" second', async () => {
      await open(bill(100000, 8));
      expect(text('[data-testid="sheet-total"]')).toMatch(/640\.000/);
      expect(text('[data-testid="sheet-paid"]')).toMatch(/100\.000/);
      expect(text('[data-testid="sheet-balance"]')).toMatch(/540\.000/);
      expect(submit().textContent).toContain('Cobrar todo');
      expect(submit().textContent).toMatch(/540\.000/);
      expect(text('[data-testid="toggle-abono"]')).toBe('Abonar una parte');
      expect(text('[data-testid="abono-row"]')).toContain('Nequi · NQ1');
    });

    for (const written of ['80500', '80.500', '$ 80.500']) {
      it(`the value starts empty and accepts ${written}`, async () => {
        await open();
        $('[data-testid="toggle-abono"]')!.click();
        await settle();
        expect(($('[data-testid="abono-amount"]') as HTMLInputElement).value).toBe('');
        await choose('CASH');
        expect(submit().disabled).toBe(true);
        await type('abono-amount', 0, written);
        pay();
        const req = post();
        expect(req.request.body.lines).toEqual([{ method: 'CASH', amount: 80500 }]);
        req.flush({ ...DONE, amount: 80500, balance: 559500, lines: req.request.body.lines });
        await settle();
        http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(80500, 8));
        await settle();
        await flushStatement();
      });
    }

    it('rejects a value above the balance', async () => {
      await open(bill(340000, 8));
      await startAbono('300001');
      await choose('CASH');
      expect(submit().disabled).toBe(true);
      expect(text('[data-testid="pay-blocked"]')).toContain('no puede superar el saldo');
    });

    it('splits the value of the partial payment, not the total', async () => {
      await open();
      await startAbono('100.000');
      await choose('CASH');
      await addLine();
      await type('line-amount', 1, '40000');
      expect((all('[data-testid="line-amount"]')[0] as HTMLInputElement).value).toBe('60000');
      expect(text('[data-testid="pay-remaining"]')).toBe('Cuadra con el abono');
    });

    it('stays on the account after a partial payment, with the new balance and the change', async () => {
      await open();
      await startAbono('40000');
      await choose('CASH');
      await type('cash-received', 0, '50000').catch(() => undefined);
      pay();
      post().flush({ ...DONE, amount: 40000, balance: 600000, lines: [{ method: 'CASH', amount: 40000, cashReceivedAmount: 50000, cashChange: 10000 }] });
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(40000, 8));
      await settle();
      await flushStatement();
      expect(text('[data-testid="abono-balance"]')).toMatch(/600\.000/);
      expect(text('[data-testid="abono-change"]')).toMatch(/10\.000/);
      expect($('[data-testid="pay-sheet"]')).not.toBeNull();
    });

    it('asks before registering a look-alike and sends the confirmation with a new key', async () => {
      await open(bill(100000, 8));
      await startAbono('100000');
      await choose('CASH');
      pay();
      const first = post();
      first.flush(
        { code: 'DUPLICATE_PAYMENT_SUSPECTED', previousPaidAt: '2026-12-06T15:00:00Z', amount: 100000, method: 'CASH' },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();
      const panel = text('[data-testid="duplicate-panel"]');
      expect(panel).toMatch(/100\.000/);
      expect(panel).toContain('Efectivo');
      $('[data-testid="duplicate-confirm"]')!.click();
      const second = post();
      expect(second.request.body.confirmDuplicate).toBe(true);
      expect(second.request.headers.get('Idempotency-Key')).not.toBe(first.request.headers.get('Idempotency-Key'));
      second.flush({ ...DONE, lines: second.request.body.lines, balance: 440000 });
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(200000, 9));
      await settle();
      await flushStatement();
    });

    it('case 2: a second partial payment with another reference leaves 340.000', async () => {
      await open(bill(100000, 8));
      await startAbono('200000');
      await choose('NEQUI');
      await type('line-reference', 0, 'NQ2');
      pay();
      const req = post();
      expect(req.request.body).toEqual({ expectedVersion: 8, lines: [{ method: 'NEQUI', amount: 200000, reference: 'NQ2' }] });
      req.flush({ ...DONE, amount: 200000, balance: 340000, version: 9, lines: req.request.body.lines });
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(300000, 9));
      await settle();
      await flushStatement();
      expect(text('[data-testid="abono-balance"]')).toMatch(/340\.000/);
      expect(text('[data-testid="sheet-balance"]')).toMatch(/340\.000/);
    });

    it('case 9: paying the balance closes the account and shows total, earlier payments and this one', async () => {
      await open(bill(140000, 8));
      await choose('CASH');
      pay();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body.lines).toEqual([{ method: 'CASH', amount: 500000 }]);
      req.flush({ ...RESULT, total: 500000, lines: req.request.body.lines });
      await settle();
      expect(text('[data-testid="result-account-total"]')).toMatch(/640\.000/);
      expect(text('[data-testid="result-paid-before"]')).toMatch(/140\.000/);
      expect(text('[data-testid="result-total"]')).toMatch(/500\.000/);
    });

    it('case 9: a partial payment worth the whole balance closes the account', async () => {
      await open(bill(140000, 8));
      await startAbono('500000');
      await choose('CASH');
      pay();
      post().flush({ ...DONE, accountStatus: 'CLOSED', amount: 500000, balance: 0, lines: [{ method: 'CASH', amount: 500000 }] });
      await settle();
      expect(text('[data-testid="payment-result"]')).toContain('Cuenta cerrada');
      expect(text('[data-testid="result-total"]')).toMatch(/500\.000/);
    });

    it('case 18: a repeated reference is rejected with its message', async () => {
      await open(bill(100000, 8));
      await startAbono('50000');
      await choose('NEQUI');
      await type('line-reference', 0, 'NQ1');
      pay();
      post().flush({ code: 'PAYMENT_REFERENCE_REPEATED' }, { status: 409, statusText: 'Conflict' });
      await settle();
      expect(text('[data-testid="pay-error"]')).toBe(PAYMENT_ERROR_MESSAGES['PAYMENT_REFERENCE_REPEATED']);
      expect($('[data-testid="duplicate-panel"]')).toBeNull();
    });

    it('the list and the ticket follow a partial payment on their own, the balance first', async () => {
      await open();
      await startAbono('100000');
      await choose('CASH');
      pay();
      post().flush({ ...DONE, lines: [{ method: 'CASH', amount: 100000 }] });
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(100000, 8));
      await settle();
      await flushStatement();
      http.expectNone(LIST_URL);
      expect(text('[data-testid="row-balance"]')).toMatch(/540\.000/);
      expect(text('[data-testid="row-total"]')).toMatch(/Total \$\s?640\.000/);
      expect(text('[data-testid="pay-balance"]')).toMatch(/540\.000/);
      expect(text('[data-testid="pay-total"]')).toMatch(/640\.000/);
    });

    it('editing the form drops the look-alike question', async () => {
      await open(bill(100000, 8));
      await startAbono('100000');
      await choose('CASH');
      pay();
      post().flush(
        { code: 'DUPLICATE_PAYMENT_SUSPECTED', previousPaidAt: '2026-12-06T15:00:00Z', amount: 100000, method: 'CASH' },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();
      await type('abono-amount', 0, '300000');
      expect($('[data-testid="duplicate-panel"]')).toBeNull();
    });

    it('after a network failure reads the account again and keeps the key when nothing was saved', async () => {
      await open();
      await startAbono('100000');
      await choose('CASH');
      pay();
      const first = post();
      first.error(new ProgressEvent('error'));
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill());
      await settle();
      expect(text('[data-testid="pay-error"]')).toBe('No se registró nada. Puedes reintentar.');
      pay();
      const retry = post();
      expect(retry.request.headers.get('Idempotency-Key')).toBe(first.request.headers.get('Idempotency-Key'));
      retry.flush({ ...DONE, lines: retry.request.body.lines });
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(100000, 8));
      await settle();
      await flushStatement();
    });

    it('allows no other attempt while the account cannot be read again', async () => {
      await open();
      await startAbono('100000');
      await choose('CASH');
      pay();
      post().error(new ProgressEvent('error'));
      await settle();
      http.expectOne(`${ACCOUNTS_URL}/5`).error(new ProgressEvent('error'));
      await settle();
      expect(submit().disabled).toBe(true);
      $('[data-testid="reload-account"]')!.click();
      http.expectOne(`${ACCOUNTS_URL}/5`).flush(bill(100000, 8));
      await settle();
      await flushStatement();
      expect(text('[data-testid="pay-error"]')).toContain('revisa los abonos');
    });

    it('issue #15: changing the cash received is a new body and takes a new key', async () => {
      await create();
      await openDetail();
      await choose('CASH');
      await type('cash-received', 0, '50000');
      pay();
      const first = http.expectOne(PAY_URL);
      first.error(new ProgressEvent('error'));
      await settle();
      await type('cash-received', 0, '100000');
      pay();
      const second = http.expectOne(PAY_URL);
      expect(second.request.headers.get('Idempotency-Key')).not.toBe(first.request.headers.get('Idempotency-Key'));
      second.flush(RESULT);
      await settle();
    });

    it('an account the partial payments already cover is closed without a payment', async () => {
      await open(bill(640000, 9));
      expect(text('[data-testid="submit-payment"]')).toBe('Cerrar cuenta');
      submit().click();
      await settle();
      $('[data-testid="confirm-payment"]')!.click();
      const req = http.expectOne(`${ACCOUNTS_URL}/5/close-settled`);
      expect(req.request.body).toEqual({ expectedVersion: 9 });
      req.flush({ accountId: 5, status: 'CLOSED', total: 640000 });
      await settle();
      http.expectOne(LIST_URL).flush([]);
      await settle();
      expect(text('[data-testid="pending-notice"]')).toContain('quedó libre');
      http.expectOne(PAY_URL).flush({ paymentId: 71, ticketNumber: 12, tableNumber: 4, total: 640000, paidAt: '2026-12-06T15:00:00Z', lines: [] });
      await settle();
      expect($('[data-testid="print-final"]')).not.toBeNull();
    });
  });

  describe('repeated methods in one payment (account of $45.000)', () => {
    const referencesOf = async (...refs: string[]) => {
      for (const [i, ref] of refs.entries()) await type('line-reference', i, ref);
    };

    async function twoNequi(): Promise<void> {
      await create();
      await openDetail();
      await choose('NEQUI');
      await addLine('NEQUI');
    }

    it('adds another line of a method already used; the first line keeps taking what is missing', async () => {
      await twoNequi();
      await type('line-amount', 1, '15000');
      await referencesOf('A1', 'B2');

      pay();

      const req = http.expectOne(PAY_URL);
      expect(req.request.body.lines).toEqual([
        { method: 'NEQUI', amount: 30000, reference: 'A1' },
        { method: 'NEQUI', amount: 15000, reference: 'B2' },
      ]);
      req.flush(RESULT, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('allows cash in one line only', async () => {
      await create();
      await openDetail();
      await choose('CASH');
      $('[data-testid="add-line"]')?.click();
      await settle();

      expect(($('[data-testid="add-method-CASH"]') as HTMLButtonElement).disabled).toBe(true);
      $('[data-testid="add-method-NEQUI"]')?.click();
      await settle();
      const cashOption = all('[data-testid="line-method"]')[1].querySelector('option[value="CASH"]') as HTMLOptionElement;
      expect(cashOption.disabled).toBe(true);
    });

    it('stops at ten lines', async () => {
      await twoNequi();
      for (let i = 2; i < 10; i++) await addLine('NEQUI');

      expect(all('[data-testid="pay-line"]')).toHaveLength(10);
      expect(($('[data-testid="add-line"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('asks to confirm two lines of this payment with the same method and value', async () => {
      await twoNequi();
      await type('line-amount', 0, '22500');
      await type('line-amount', 1, '22500');
      await referencesOf('A1', 'B2');
      pay();
      http.expectOne(PAY_URL).flush({ code: 'DUPLICATE_PAYMENT_SUSPECTED', amount: 22500, method: 'NEQUI' }, { status: 409, statusText: 'Conflict' });
      await settle();

      expect(text('[data-testid="duplicate-panel"]')).toContain('Hay dos líneas de $ 22.500 en Nequi');
      $('[data-testid="duplicate-confirm"]')?.click();
      await settle();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body.confirmDuplicate).toBe(true);
      req.flush(RESULT, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('lists every suspected duplicate before accepting them all', async () => {
      await twoNequi();
      await type('line-amount', 0, '22500');
      await type('line-amount', 1, '22500');
      await referencesOf('A1', 'B2');
      pay();
      http.expectOne(PAY_URL).flush(
        {
          code: 'DUPLICATE_PAYMENT_SUSPECTED', amount: 22500, method: 'NEQUI', previousPaidAt: '2026-12-28T15:00:00Z',
          duplicates: [
            { method: 'NEQUI', amount: 22500, previousPaidAt: '2026-12-28T15:00:00Z' },
            { method: 'NEQUI', amount: 22500, lines: 2 },
          ],
        },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();

      const items = all('[data-testid="duplicate-item"]').map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
      expect(items).toHaveLength(2);
      expect(items[0]).toContain('Ya hay un abono de $ 22.500 en Nequi');
      expect(items[1]).toContain('Hay 2 líneas de $ 22.500 en Nequi');
      $('[data-testid="duplicate-confirm"]')?.click();
      await settle();
      const req = http.expectOne(PAY_URL);
      expect(req.request.body.confirmDuplicate).toBe(true);
      req.flush(RESULT, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('takes the focus to the amount of the line just added', async () => {
      await twoNequi();

      expect(document.activeElement).toBe(all('[data-testid="line-amount"]')[1]);
    });

    it('marks the lines of a repeated reference and goes to the last one', async () => {
      await twoNequi();
      await type('line-amount', 1, '15000');
      await referencesOf('A1', 'a1');
      pay();
      http.expectOne(PAY_URL).flush({ code: 'PAYMENT_REFERENCE_REPEATED', method: 'NEQUI', reference: 'a1' }, { status: 409, statusText: 'Conflict' });
      await settle();

      expect(all('[data-testid="pay-line"].bad')).toHaveLength(2);
      expect(document.activeElement).toBe(all('[data-testid="line-reference"]')[1]);
      await type('line-reference', 1, 'B2');
      expect(all('[data-testid="pay-line"].bad')).toHaveLength(0);
    });

    it('marks the line that blocks the payment and offers to go there', async () => {
      await twoNequi();
      await type('line-amount', 1, '15000');
      await type('line-reference', 1, 'B2');

      expect(all('[data-testid="pay-line"]').map((e) => e.classList.contains('bad'))).toEqual([true, false]);
      $('[data-testid="go-to-line"]')?.click();
      await settle();
      expect(document.activeElement).toBe(all('[data-testid="line-reference"]')[0]);
    });
  });
});
