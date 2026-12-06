import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Account, AccountDetail } from '../accounts/accounts.model';
import { ACCOUNTS_URL } from '../accounts/accounts.service';
import { PAYMENT_ERROR_MESSAGES, PAYMENT_FORBIDDEN_MESSAGE, PaymentMethod } from './payments.model';
import { PAYMENT_METHODS_URL } from './payments.service';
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
  const settle = async () => {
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

  async function openDetail(detail: AccountDetail = DETAIL): Promise<void> {
    $('[data-testid="pending-row"]')?.click();
    http.expectOne(`${ACCOUNTS_URL}/5`).flush(detail);
    http.expectOne(PAYMENT_METHODS_URL).flush(METHODS);
    await settle();
  }

  async function type(testid: string, index: number, value: string): Promise<void> {
    const el = all(`[data-testid="${testid}"]`)[index] as HTMLInputElement | HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    fixture.detectChanges();
    await settle();
  }

  async function fillTwoLines(): Promise<void> {
    $('[data-testid="add-line"]')?.click();
    await settle();
    await type('line-amount', 0, '20000');
    $('[data-testid="add-line"]')?.click();
    await settle();
    await type('line-amount', 1, '25000');
  }

  const submit = () => $('[data-testid="submit-payment"]') as HTMLButtonElement;

  afterEach(() => {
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

  it('opens the detail: commands, items with state, cancelled ones struck out and excluded from the total', async () => {
    await create();
    await openDetail();
    const items = all('[data-testid="pay-item"]');
    expect(items).toHaveLength(3);
    expect(items[1].textContent).toContain('Trucha ×4');
    expect(items[1].textContent).toContain('Entregado');
    expect(items[2].textContent).toContain('Cancelado');
    expect(items[2].classList).toContain('cancelled');
    expect(text('[data-testid="pay-total"]')).toMatch(/45\.000/);
    expect($('[data-testid="undelivered-warning"]')).toBeNull();
  });

  it('warns (without blocking) when a dish is not delivered yet', async () => {
    await create();
    const pending = { ...DETAIL, commands: [{ ...DETAIL.commands[0], items: [{ ...DETAIL.commands[0].items[0], status: 'READY' as const }] }] };
    await openDetail(pending);
    expect(text('[data-testid="undelivered-warning"]')).toContain('platos que aún no se han entregado');
    expect($('[data-testid="add-line"]')).not.toBeNull();
  });

  it('enables the submit only when the lines sum the total, with the running difference', async () => {
    await create();
    await openDetail();
    expect(submit().disabled).toBe(true);
    $('[data-testid="add-line"]')?.click();
    await settle();
    // The first line is pre-filled with the remaining amount.
    expect((all('[data-testid="line-amount"]')[0] as HTMLInputElement).value).toBe('45000');
    expect(submit().disabled).toBe(false);
    await type('line-amount', 0, '20000');
    expect(text('[data-testid="pay-remaining"]')).toMatch(/Faltan.*25\.000/);
    expect(submit().disabled).toBe(true);
    await type('line-amount', 0, '50000');
    expect(text('[data-testid="pay-remaining"]')).toMatch(/Sobran.*5\.000/);
    expect(submit().disabled).toBe(true);
    await type('line-amount', 0, '0');
    expect(submit().disabled).toBe(true);
    await type('line-amount', 0, '45000.5');
    expect(submit().disabled).toBe(true);
    await type('line-amount', 0, '45000');
    expect(submit().disabled).toBe(false);
  });

  it('rejects a repeated method and lets a line be removed', async () => {
    await create();
    await openDetail();
    await fillTwoLines();
    expect(submit().disabled).toBe(false);
    await type('line-method', 1, 'CASH');
    expect(text('[data-testid="pay-error"]')).toContain('no puede repetirse');
    expect(submit().disabled).toBe(true);
    await type('line-method', 1, 'NEQUI');
    expect($('[data-testid="pay-error"]')).toBeNull();
    all('[data-testid="remove-line"]')[1].click();
    await settle();
    expect(all('[data-testid="line-amount"]')).toHaveLength(1);
    expect(submit().disabled).toBe(true);
  });

  it('pays with two methods: exact body and Idempotency-Key, then shows "Cuenta cerrada" and goes back to a fresh list', async () => {
    await create();
    await openDetail();
    await fillTwoLines();
    await type('line-method', 1, 'NEQUI');
    submit().click();
    const req = http.expectOne(PAY_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ expectedVersion: 7, lines: [{ method: 'CASH', amount: 20000 }, { method: 'NEQUI', amount: 25000 }] });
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
    $('[data-testid="add-line"]')?.click();
    await settle();
    submit().click();
    submit().click();
    fixture.detectChanges();
    expect(submit().disabled).toBe(true);
    const req = http.expectOne(PAY_URL);
    req.flush(RESULT, { status: 201, statusText: 'Created' });
    await settle();
  });

  it('retries the identical body with the SAME key after a network failure, and uses a NEW key when the lines change', async () => {
    await create();
    await openDetail();
    $('[data-testid="add-line"]')?.click();
    await settle();
    submit().click();
    const first = http.expectOne(PAY_URL);
    const key = first.request.headers.get('Idempotency-Key');
    first.error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(text('[data-testid="pay-error"]')).toContain('No se pudo conectar');
    expect(submit().disabled).toBe(false);
    submit().click();
    const retry = http.expectOne(PAY_URL);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.error(new ProgressEvent('error'), { status: 0 });
    await settle();
    await type('line-amount', 0, '40000');
    await type('line-amount', 0, '45000');
    submit().click();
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
    submit().click();
    const req = http.expectOne(PAY_URL);
    expect(req.request.body).toEqual({ expectedVersion: 7, lines: [] });
    req.flush({ ...RESULT, total: 0, lines: [] }, { status: 201, statusText: 'Created' });
    await settle();
    expect(text('[data-testid="payment-result"]')).toContain('Cuenta cerrada');
  });

  async function failWith(status: number, code: string | null): Promise<TestRequest> {
    await create();
    await openDetail();
    $('[data-testid="add-line"]')?.click();
    await settle();
    submit().click();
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
    $('[data-testid="add-line"]')?.click();
    await settle();
    submit().click();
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
});
