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
    expect(text('[data-testid="open-count"]')).toContain('2 abiertas');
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
    await openDetail();
    expect(text('[data-testid="ticket-restaurant"]')).toContain('Monguí');
    expect(text('[data-testid="ticket-number"]')).toBe('#12');
    expect(text('[data-testid="ticket-table"]')).toContain('4');
    expect(text('[data-testid="ticket-count"]')).toBe('5');
    $('[data-testid="add-line"]')?.click();
    await settle();
    submit().click();
    fixture.detectChanges();
    expect($('[data-testid="confirm-panel"]')).not.toBeNull();
    http.expectNone(PAY_URL);
    $('[data-testid="cancel-confirm"]')?.click();
    fixture.detectChanges();
    expect($('[data-testid="confirm-panel"]')).toBeNull();
    http.expectNone(PAY_URL);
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
    $('[data-testid="add-line"]')?.click();
    await settle();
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
    $('[data-testid="add-line"]')?.click();
    await settle();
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
    await type('line-amount', 0, '40000');
    await type('line-amount', 0, '45000');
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
    $('[data-testid="add-line"]')?.click();
    await settle();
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
    $('[data-testid="add-line"]')?.click();
    await settle();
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
      $('[data-testid="add-line"]')?.click();
      await settle();
      await type('line-amount', 0, '20000');
      $('[data-testid="add-line"]')?.click();
      await settle();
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
      $('[data-testid="add-line"]')?.click();
      await settle();
      await type('line-method', 0, 'NEQUI');
      await type('line-amount', 0, '20000');
      $('[data-testid="add-line"]')?.click();
      await settle();
      await type('line-method', 1, 'DAVIPLATA');
      await type('line-amount', 1, '15000');
      $('[data-testid="add-line"]')?.click();
      await settle();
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
      $('[data-testid="add-line"]')?.click();
      await settle();
      expect((all('[data-testid="line-amount"]')[0] as HTMLInputElement).value).toBe('39500');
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

    it('typing 100.000 as the CASH amount is still rejected (the account only takes its total)', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      $('[data-testid="add-line"]')?.click();
      await settle();
      await type('line-amount', 0, '100000');
      expect(submit().disabled).toBe(true);
      expect(text('[data-testid="pay-remaining"]')).toContain('Sobran');
    });

    it('received below the cash line says how much is missing, shows no change and blocks the payment until fixed or cleared', async () => {
      await create([ACCOUNT_39500]);
      await openDetail(DETAIL_39500);
      $('[data-testid="add-line"]')?.click();
      await settle();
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
      $('[data-testid="add-line"]')?.click();
      await settle();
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
      $('[data-testid="add-line"]')?.click();
      await settle();
      await type('line-amount', 0, '20000');
      $('[data-testid="add-line"]')?.click();
      await settle();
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
      $('[data-testid="add-line"]')?.click();
      await settle();
      await type('line-method', 0, 'NEQUI');
      expect($('[data-testid="cash-received"]')).toBeNull();
    });
  });
});
