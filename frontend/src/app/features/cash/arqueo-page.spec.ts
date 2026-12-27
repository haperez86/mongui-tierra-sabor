import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CashSession } from './cash.model';
import { CASH_CLOSE_URL, CASH_COUNT_URL, CASH_CURRENT_URL, CASH_OPEN_BALANCES_URL } from './cash.service';
import { ArqueoPage } from './arqueo-page';

const OPEN: CashSession = {
  id: 1, status: 'OPEN', openingAmount: 100000, openedAt: '2026-12-06T13:00:00Z', openedBy: 'Administrador demo',
  closedAt: null, closedBy: null, cashSales: 45000, cashIn: 10000, cashOut: 5000, expectedCash: 150000,
  countedCash: null, difference: null, result: null, counts: [], movements: [], observations: null,
  countSavedAt: null, countStale: false, electronic: [], closeRequired: false,
};
const COUNTED: CashSession = {
  ...OPEN, countedCash: 145000, difference: -5000, result: 'SHORTAGE', countSavedAt: '2026-12-06T20:00:00Z',
  counts: [{ denomination: 100000, quantity: 1 }, { denomination: 20000, quantity: 2 }, { denomination: 5000, quantity: 1 }],
};
const CLOSED: CashSession = { ...COUNTED, status: 'CLOSED', closedAt: '2026-12-06T21:00:00Z', closedBy: 'Administrador demo' };

describe('ArqueoPage (admin)', () => {
  let fixture: ComponentFixture<ArqueoPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const text = (s: string) => $(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const btn = (s: string) => $(s) as HTMLButtonElement;

  async function type(selector: string, value: string, index = 0): Promise<void> {
    const el = all(selector)[index] as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await settle();
  }

  /** Presses "Cerrar caja" and answers the pending balances the dialog warns about. */
  async function askClose(balances: object[] = []): Promise<void> {
    btn('[data-testid="close-cash"]').click();
    http.expectOne(CASH_OPEN_BALANCES_URL).flush(balances);
    await settle();
  }

  async function create(current: CashSession | 'closed' | { status: number; code: string | null }): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ArqueoPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    answerCurrent(current);
    await settle();
  }

  function answerCurrent(current: CashSession | 'closed' | { status: number; code: string | null }): void {
    const req: TestRequest = http.expectOne(CASH_CURRENT_URL);
    if (current === 'closed') {
      req.flush({ status: 404, code: 'CASH_NOT_OPEN', detail: 'No hay caja abierta.' }, { status: 404, statusText: 'Not Found' });
    } else if ('status' in current && typeof current.status === 'number') {
      const e = current as { status: number; code: string | null };
      req.flush({ status: e.status, ...(e.code ? { code: e.code } : {}), detail: 'detalle del servidor' }, { status: e.status, statusText: 'Error' });
    } else {
      req.flush(current);
    }
  }

  afterEach(() => {
    http.verify();
    document.body.classList.remove('scroll-locked');
  });

  it('a shift of a previous business day warns with its opening date and can still be closed; the warning goes away', async () => {
    await create({ ...COUNTED, closeRequired: true });
    expect(text('[data-testid="close-pending"]')).toContain('La caja del 06/12/2026 no se ha cerrado.');
    expect($('[data-testid="close-pending-go"]')).toBeNull();
    await askClose();
    await settle();
    btn('[data-testid="close-confirm"]').click();
    http.expectOne(CASH_CLOSE_URL).flush(CLOSED);
    await settle();
    expect($('[data-testid="closed-summary"]')).not.toBeNull();
    expect($('[data-testid="close-pending"]')).toBeNull();
  });

  it('no warning for the shift of the current business day', async () => {
    await create(OPEN);
    expect($('[data-testid="close-pending"]')).toBeNull();
  });

  it('without an open register it says so and sends the administrator to Caja (404 CASH_NOT_OPEN is not an error)', async () => {
    await create('closed');
    expect($('[data-testid="cash-load-error"]')).toBeNull();
    expect(text('[data-testid="closed-notice"]')).toContain('Ábrela primero en Caja');
    expect($('[data-testid="go-cash"]')?.getAttribute('href')).toBe('/caja');
    expect($('[data-testid="count-row"]')).toBeNull();
    expect($('[data-testid="close-cash"]')).toBeNull();
  });

  it('a real load failure (500) is shown as an error', async () => {
    await create({ status: 500, code: null });
    expect(text('[data-testid="cash-load-error"]')).toContain('detalle del servidor');
  });

  it('shows the summary with the expected cash next to the count', async () => {
    await create(OPEN);
    expect(text('[data-testid="sum-expected"]')).toMatch(/150\.000/);
    expect(text('[data-testid="count-expected"]')).toMatch(/150\.000/);
    expect($('[data-testid="open-cash"]')).toBeNull();
  });

  async function count(quantities: Record<number, string>): Promise<void> {
    const inputs = all('[data-testid="count-qty"]');
    for (const [i, el] of inputs.entries()) {
      const denomination = Number(el.id.replace('qty-', ''));
      if (quantities[denomination] !== undefined) await type('[data-testid="count-qty"]', quantities[denomination], i);
    }
  }

  it('lists the 11 denominations with subtotals and computes counted, difference and result live', async () => {
    await create(OPEN);
    expect(all('[data-testid="count-row"]')).toHaveLength(11);
    expect(text('[data-testid="count-counted"]')).toMatch(/^\$ 0$/);
    await count({ 100000: '1', 20000: '2', 5000: '1' });
    expect(all('[data-testid="count-subtotal"]').map((e) => e.textContent?.trim())).toContain('$ 40.000');
    expect(text('[data-testid="count-counted"]')).toMatch(/145\.000/);
    expect(text('[data-testid="count-expected"]')).toMatch(/150\.000/);
    expect(text('[data-testid="count-difference"]')).toContain('5.000');
    expect(text('[data-testid="count-result"]')).toBe('Faltante');
    await count({ 5000: '3' });
    expect(text('[data-testid="count-result"]')).toBe('Sobrante');
    expect(text('[data-testid="count-difference"]')).toContain('+');
    await count({ 5000: '2' });
    expect(text('[data-testid="count-counted"]')).toMatch(/150\.000/);
    expect(text('[data-testid="count-result"]')).toBe('Exacto');
  });

  it('rejects invalid quantities and an observation over 500 characters', async () => {
    await create(OPEN);
    await count({ 100000: '-1' });
    expect(text('[data-testid="error-quantity"]')).toContain('entera mayor o igual que cero');
    expect(btn('[data-testid="save-count"]').disabled).toBe(true);
    await count({ 100000: '1.5' });
    expect(btn('[data-testid="save-count"]').disabled).toBe(true);
    await count({ 100000: '1' });
    expect($('[data-testid="error-quantity"]')).toBeNull();
    await type('[data-testid="count-observations"]', 'x'.repeat(501));
    expect(text('[data-testid="error-observations"]')).toContain('Máximo 500');
    expect(btn('[data-testid="save-count"]').disabled).toBe(true);
  });

  it('saves the count: only non-zero lines and trimmed observations, then enables closing', async () => {
    await create(OPEN);
    expect(btn('[data-testid="close-cash"]').disabled).toBe(true);
    expect(text('[data-testid="close-hint"]')).toContain('Guarda el conteo');
    await count({ 100000: '1', 20000: '2', 5000: '1' });
    await type('[data-testid="count-observations"]', '  Todo bien  ');
    btn('[data-testid="save-count"]').click();
    const req = http.expectOne(CASH_COUNT_URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      counts: [{ denomination: 100000, quantity: 1 }, { denomination: 20000, quantity: 2 }, { denomination: 5000, quantity: 1 }],
      observations: 'Todo bien',
    });
    req.flush({ ...COUNTED, observations: 'Todo bien' });
    await settle();
    expect(btn('[data-testid="close-cash"]').disabled).toBe(false);
    expect($('[data-testid="close-hint"]')).toBeNull();
    expect($('[data-testid="count-stale"]')).toBeNull();
  });

  describe('electronic methods reconciliation (apart from the cash)', () => {
    const NEQUI = { code: 'NEQUI', name: 'Nequi', sales: 28000, reported: null, difference: null };
    const DAVI = { code: 'DAVIPLATA', name: 'Daviplata', sales: 20000, reported: null, difference: null };
    const WITH_METHODS: CashSession = { ...OPEN, electronic: [NEQUI, DAVI] };
    const rows = () => all('[data-testid="method-row"]');
    const reportedInput = (code: string) => root.querySelector<HTMLInputElement>(`[data-method="${code}"] [data-testid="method-reported"]`)!;
    const typeReported = async (code: string, value: string) => {
      const el = reportedInput(code);
      el.value = value;
      el.dispatchEvent(new Event('input'));
      await settle();
    };

    it('shows each method with its registered sales and never adds them to the cash expected or counted', async () => {
      await create(WITH_METHODS);
      expect(rows()).toHaveLength(2);
      expect(rows()[0].textContent).toContain('Nequi');
      expect(rows()[0].querySelector('[data-testid="method-sales"]')?.textContent).toMatch(/28\.000/);
      expect(rows()[1].querySelector('[data-testid="method-sales"]')?.textContent).toMatch(/20\.000/);
      // the cash figures are the server ones: 150.000 expected, nothing counted
      expect(text('[data-testid="count-expected"]')).toMatch(/150\.000/);
      expect(text('[data-testid="count-counted"]')).toMatch(/\$\s?0/);
    });

    it('typing the verified amount shows the difference live and leaves the cash difference untouched', async () => {
      await create(WITH_METHODS);
      await count({ 100000: '1', 50000: '1' }); // 150.000 counted = expected
      await typeReported('NEQUI', '30000');
      expect(rows()[0].querySelector('[data-testid="method-difference"]')?.textContent).toMatch(/\+.*2\.000/);
      expect(rows()[1].querySelector('[data-testid="method-difference"]')?.textContent).toContain('Sin verificar');
      expect(text('[data-testid="count-difference"]')).toMatch(/0/);
      expect(text('[data-testid="count-result"]')).toBe('Exacto');
      await typeReported('NEQUI', '25000');
      expect(rows()[0].querySelector('[data-testid="method-difference"]')?.textContent).toMatch(/3\.000/);
    });

    it('rejects letters, negatives, decimals, separators, exponents and values over the cap, and blocks saving', async () => {
      await create(WITH_METHODS);
      for (const bad of ['abc', '-5', '1.5', '1,000', '1e5', '1000000000000', ' 12 3']) {
        await typeReported('NEQUI', bad);
        expect($('[data-testid="error-reported"]'), bad).not.toBeNull();
        expect(btn('[data-testid="save-count"]').disabled, bad).toBe(true);
      }
      await typeReported('NEQUI', '');
      expect($('[data-testid="error-reported"]')).toBeNull();
      expect(btn('[data-testid="save-count"]').disabled).toBe(false);
      await typeReported('NEQUI', '0'); // zero is a valid verified amount
      expect($('[data-testid="error-reported"]')).toBeNull();
    });

    it('sends only the verified methods with the count; an empty one is "not verified" (left out)', async () => {
      await create(WITH_METHODS);
      await count({ 100000: '1' });
      await typeReported('NEQUI', '30000');
      btn('[data-testid="save-count"]').click();
      const req = http.expectOne(CASH_COUNT_URL);
      expect(req.request.body).toEqual({
        counts: [{ denomination: 100000, quantity: 1 }],
        methodReports: [{ methodCode: 'NEQUI', reportedAmount: 30000 }],
      });
      req.flush({ ...COUNTED, electronic: [{ ...NEQUI, reported: 30000, difference: 2000 }, DAVI] });
      await settle();
      expect(reportedInput('NEQUI').value).toBe('30000');
      expect(reportedInput('DAVIPLATA').value).toBe('');
    });

    it('does not send methodReports at all when there are no electronic methods', async () => {
      await create(OPEN);
      await count({ 100000: '1' });
      btn('[data-testid="save-count"]').click();
      const req = http.expectOne(CASH_COUNT_URL);
      expect('methodReports' in req.request.body).toBe(false);
      req.flush(COUNTED);
      await settle();
      expect($('[data-testid="electronic"]')).toBeNull();
    });

    it('blocks a cash count above the maximum amount', async () => {
      await create(OPEN);
      await count({ 100000: '999999999' });
      expect($('[data-testid="error-too-large"]')).not.toBeNull();
      expect(btn('[data-testid="save-count"]').disabled).toBe(true);
    });

    it('the close dialog and the closed summary recap the methods apart from the cash', async () => {
      const counted: CashSession = { ...COUNTED, electronic: [{ ...NEQUI, reported: 30000, difference: 2000 }, DAVI] };
      await create(counted);
      await askClose();
      await settle();
      const recap = document.body.querySelector('[data-testid="electronic-recap"]')!;
      expect(recap.textContent).toContain('no son efectivo del cajón');
      expect(recap.textContent).toContain('Verificado');
      expect(recap.textContent).toContain('Sin verificar');
      expect(document.body.querySelector('[data-testid="close-expected"]')?.textContent).toMatch(/150\.000/);
    });
  });

  it('countStale shows the notice and blocks closing until the count is saved again', async () => {
    await create({ ...COUNTED, countStale: true });
    expect(text('[data-testid="count-stale"]')).toBe('Hubo movimientos después del conteo: vuelve a guardarlo.');
    expect(btn('[data-testid="close-cash"]').disabled).toBe(true);
    expect(text('[data-testid="close-hint"]')).toContain('Vuelve a guardar');
    btn('[data-testid="save-count"]').click();
    http.expectOne(CASH_COUNT_URL).flush(COUNTED);
    await settle();
    expect($('[data-testid="count-stale"]')).toBeNull();
    expect(btn('[data-testid="close-cash"]').disabled).toBe(false);
  });

  it('confirms the close showing expected, counted and difference; cancelling sends nothing', async () => {
    await create(COUNTED);
    await askClose();
    await settle();
    expect(text('[data-testid="close-expected"]')).toMatch(/150\.000/);
    expect(text('[data-testid="close-counted"]')).toMatch(/145\.000/);
    expect(text('[data-testid="close-difference"]')).toContain('Faltante');
    btn('[data-testid="close-cancel"]').click();
    await settle();
    expect($('[data-testid="close-confirm"]')).toBeNull();
    http.expectNone(CASH_CLOSE_URL);
  });

  it('warns about the accounts with a pending balance and still lets the register close', async () => {
    await create(COUNTED);
    await askClose([{ accountId: 5, ticketNumber: 12, tableNumber: 4, total: 640000, paid: 300000, balance: 340000 }]);
    const warning = document.body.querySelector('[data-testid="close-open-balances"]')!;
    expect(warning.textContent).toContain('Mesa 4');
    expect(warning.textContent).toMatch(/340\.000/);
    expect(btn('[data-testid="close-confirm"]').disabled).toBe(false);
  });

  it('keeps the close blocked while the balances load and allows it, warned, when they cannot be read', async () => {
    await create(COUNTED);
    btn('[data-testid="close-cash"]').click();
    await settle();
    expect(btn('[data-testid="close-confirm"]').disabled).toBe(true);
    http.expectOne(CASH_OPEN_BALANCES_URL).flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(document.body.querySelector('[data-testid="close-balances-error"]')).not.toBeNull();
    expect(btn('[data-testid="close-confirm"]').disabled).toBe(false);
  });

  it('closes with no body and shows the closed summary, then points to Caja to open again', async () => {
    await create(COUNTED);
    await askClose();
    await settle();
    btn('[data-testid="close-confirm"]').click();
    const req = http.expectOne(CASH_CLOSE_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush(CLOSED);
    await settle();
    expect(text('[data-testid="closed-expected"]')).toMatch(/150\.000/);
    expect(text('[data-testid="closed-counted"]')).toMatch(/145\.000/);
    expect(text('[data-testid="closed-difference"]')).toContain('5.000');
    expect(text('[data-testid="closed-result"]')).toBe('Faltante');
    expect($('[data-testid="go-cash"]')).not.toBeNull();
    expect($('[data-testid="sum-expected"]')).toBeNull();
  });

  it.each([
    ['COUNT_REQUIRED', 'Realiza el arqueo antes de cerrar la caja.'],
    ['COUNT_STALE', 'vuelve a guardarlo para cerrar'],
  ])('%s shows its Spanish message, closes the dialog and reloads the session', async (code, message) => {
    await create(COUNTED);
    await askClose();
    await settle();
    btn('[data-testid="close-confirm"]').click();
    http.expectOne(CASH_CLOSE_URL).flush({ status: 409, code, detail: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    answerCurrent({ ...COUNTED, countStale: code === 'COUNT_STALE' });
    await settle();
    expect(text('[data-testid="close-error"]')).toContain(message);
    expect($('[data-testid="close-confirm"]')).toBeNull();
    expect($('[data-testid="sum-expected"]')).not.toBeNull();
  });

  it('CASH_NOT_OPEN on close reloads into the closed register', async () => {
    await create(COUNTED);
    await askClose();
    await settle();
    btn('[data-testid="close-confirm"]').click();
    http.expectOne(CASH_CLOSE_URL).flush({ status: 409, code: 'CASH_NOT_OPEN', detail: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    answerCurrent('closed');
    await settle();
    expect($('[data-testid="go-cash"]')).not.toBeNull();
  });

  it('a double tap on confirm sends one request', async () => {
    await create(COUNTED);
    await askClose();
    await settle();
    btn('[data-testid="close-confirm"]').click();
    btn('[data-testid="close-confirm"]').click();
    http.expectOne(CASH_CLOSE_URL).flush(CLOSED);
    await settle();
  });
});
