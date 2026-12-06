import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CashSession } from './cash.model';
import { CASH_CLOSE_URL, CASH_COUNT_URL, CASH_CURRENT_URL, CASH_MOVEMENTS_URL, CASH_URL } from './cash.service';
import { CashPage } from './cash-page';

const OPEN: CashSession = {
  id: 1, status: 'OPEN', openingAmount: 100000, openedAt: '2026-12-06T13:00:00Z', openedBy: 'Carla Gómez',
  closedAt: null, closedBy: null, cashSales: 45000, cashIn: 10000, cashOut: 5000, expectedCash: 150000,
  countedCash: null, difference: null, result: null, counts: [], movements: [], observations: null,
  countSavedAt: null, countStale: false,
};
const COUNTED: CashSession = {
  ...OPEN, countedCash: 145000, difference: -5000, result: 'SHORTAGE', countSavedAt: '2026-12-06T20:00:00Z',
  counts: [{ denomination: 100000, quantity: 1 }, { denomination: 20000, quantity: 2 }, { denomination: 5000, quantity: 1 }],
};
const CLOSED: CashSession = { ...COUNTED, status: 'CLOSED', closedAt: '2026-12-06T21:00:00Z', closedBy: 'Carla Gómez' };

describe('CashPage', () => {
  let fixture: ComponentFixture<CashPage>;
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
    const el = all(selector)[index] as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    fixture.detectChanges();
    await settle();
  }

  async function create(current: CashSession | 'closed' | { status: number; code: string | null }): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CashPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    answerCurrent(current);
    await settle();
  }

  function answerCurrent(current: CashSession | 'closed' | { status: number; code: string | null }): void {
    const req = http.expectOne(CASH_CURRENT_URL);
    reply(req, current);
  }

  function reply(req: TestRequest, current: CashSession | 'closed' | { status: number; code: string | null }): void {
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

  it('404 CASH_NOT_OPEN is the closed state (open form), not an error', async () => {
    await create('closed');
    expect($('[data-testid="cash-load-error"]')).toBeNull();
    expect($('[data-testid="open-cash"]')).not.toBeNull();
    expect(text('[data-testid="closed-notice"]')).toContain('La caja está cerrada');
    expect($('[data-testid="sum-expected"]')).toBeNull();
  });

  it('a real load failure (500) is shown as an error', async () => {
    await create({ status: 500, code: null });
    expect(text('[data-testid="cash-load-error"]')).toContain('detalle del servidor');
  });

  it('opens with the base: exact body, then shows the summary', async () => {
    await create('closed');
    await type('[data-testid="opening-amount"]', '100000');
    expect($('[data-testid="zero-warning"]')).toBeNull();
    btn('[data-testid="open-cash"]').click();
    const req = http.expectOne(CASH_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ openingAmount: 100000 });
    req.flush({ ...OPEN, cashSales: 0, cashIn: 0, cashOut: 0, expectedCash: 100000 }, { status: 201, statusText: 'Created' });
    await settle();
    expect(text('[data-testid="sum-opening"]')).toMatch(/100\.000/);
    expect(text('[data-testid="sum-expected"]')).toMatch(/100\.000/);
    expect($('[data-testid="open-cash"]')).toBeNull();
  });

  it('a base of 0 is allowed but warns gently', async () => {
    await create('closed');
    await type('[data-testid="opening-amount"]', '0');
    expect(text('[data-testid="zero-warning"]')).toBe('La base inicial es 0');
    btn('[data-testid="open-cash"]').click();
    const req = http.expectOne(CASH_URL);
    expect(req.request.body).toEqual({ openingAmount: 0 });
    req.flush({ ...OPEN, openingAmount: 0 }, { status: 201, statusText: 'Created' });
    await settle();
  });

  it.each(['', '-5', '1.5', 'abc'])('rejects the base "%s" without calling the server', async (value) => {
    await create('closed');
    await type('[data-testid="opening-amount"]', value);
    btn('[data-testid="open-cash"]').click();
    await settle();
    expect(text('[data-testid="open-error"]')).toContain('entero mayor o igual que cero');
  });

  it('CASH_ALREADY_OPEN shows its message and reloads the current session', async () => {
    await create('closed');
    await type('[data-testid="opening-amount"]', '5000');
    btn('[data-testid="open-cash"]').click();
    http.expectOne(CASH_URL).flush({ status: 409, code: 'CASH_ALREADY_OPEN', detail: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    answerCurrent(OPEN);
    await settle();
    expect($('[data-testid="sum-expected"]')).not.toBeNull();
  });

  it('shows the summary: base, cash sales, in, out and expected cash', async () => {
    await create(OPEN);
    expect(text('[data-testid="sum-opening"]')).toMatch(/100\.000/);
    expect(text('[data-testid="sum-sales"]')).toMatch(/45\.000/);
    expect(text('[data-testid="sum-in"]')).toMatch(/10\.000/);
    expect(text('[data-testid="sum-out"]')).toMatch(/5\.000/);
    expect(text('[data-testid="sum-expected"]')).toMatch(/150\.000/);
    expect($('[data-testid="mv-empty"]')).not.toBeNull();
  });

  async function addMovement(type_: 'IN' | 'OUT', amount: string, reason: string): Promise<void> {
    await type('[data-testid="mv-type"]', type_);
    await type('[data-testid="mv-amount"]', amount);
    await type('[data-testid="mv-reason"]', reason);
    btn('[data-testid="save-movement"]').click();
    await settle();
  }

  it('validates the movement (amount >= 1, concept required, max 120) before calling the server', async () => {
    await create(OPEN);
    await addMovement('IN', '0', '');
    expect(text('[data-testid="error-mv-amount"]')).toBe('Ingresa un valor entero mayor que cero.');
    expect(text('[data-testid="error-mv-reason"]')).toBe('Indica el concepto del movimiento.');
    await type('[data-testid="mv-amount"]', '1.5');
    expect($('[data-testid="error-mv-amount"]')).not.toBeNull();
    await type('[data-testid="mv-amount"]', '2000');
    await type('[data-testid="mv-reason"]', 'x'.repeat(121));
    expect(text('[data-testid="error-mv-reason"]')).toBe('Máximo 120 caracteres.');
    btn('[data-testid="save-movement"]').click();
    await settle();
    http.expectNone(CASH_MOVEMENTS_URL);
  });

  it('registers an expense: exact body, then refreshes the session and lists it', async () => {
    await create(OPEN);
    await addMovement('OUT', '2500', '  Hielo  ');
    const req = http.expectOne(CASH_MOVEMENTS_URL);
    expect(req.request.body).toEqual({ type: 'OUT', amount: 2500, reason: 'Hielo' });
    req.flush({ id: 7, type: 'OUT', amount: 2500, reason: 'Hielo', userName: 'Carla Gómez', createdAt: '2026-12-06T14:00:00Z' }, { status: 201, statusText: 'Created' });
    await settle();
    answerCurrent({
      ...OPEN, cashOut: 7500, expectedCash: 147500,
      movements: [{ id: 7, type: 'OUT', amount: 2500, reason: 'Hielo', userName: 'Carla Gómez', createdAt: '2026-12-06T14:00:00Z' }],
    });
    await settle();
    expect(text('[data-testid="sum-expected"]')).toMatch(/147\.500/);
    expect(all('[data-testid="mv-row"]')).toHaveLength(1);
    expect(text('[data-testid="mv-row"]')).toContain('Egreso');
    expect(text('[data-testid="mv-row"]')).toContain('Hielo');
    expect((root.querySelector('[data-testid="mv-amount"]') as HTMLInputElement).value).toBe('');
  });

  it('OUT_ABOVE_EXPECTED keeps the form and shows its message', async () => {
    await create(OPEN);
    await addMovement('OUT', '999999', 'Pago');
    http.expectOne(CASH_MOVEMENTS_URL).flush(
      { status: 422, code: 'OUT_ABOVE_EXPECTED', detail: 'La salida supera el efectivo esperado en caja.' },
      { status: 422, statusText: 'Unprocessable' },
    );
    await settle();
    expect(text('[data-testid="mv-error"]')).toBe('La salida supera el efectivo esperado en caja.');
    expect((root.querySelector('[data-testid="mv-amount"]') as HTMLInputElement).value).toBe('999999');
  });

  it('a movement answered CASH_NOT_OPEN reloads and shows the closed register', async () => {
    await create(OPEN);
    await addMovement('IN', '1000', 'Base extra');
    http.expectOne(CASH_MOVEMENTS_URL).flush({ status: 409, code: 'CASH_NOT_OPEN', detail: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    answerCurrent('closed');
    await settle();
    expect($('[data-testid="open-cash"]')).not.toBeNull();
  });

  describe('count and close', () => {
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
      btn('[data-testid="close-cash"]').click();
      await settle();
      expect(text('[data-testid="close-expected"]')).toMatch(/150\.000/);
      expect(text('[data-testid="close-counted"]')).toMatch(/145\.000/);
      expect(text('[data-testid="close-difference"]')).toContain('Faltante');
      btn('[data-testid="close-cancel"]').click();
      await settle();
      expect($('[data-testid="close-confirm"]')).toBeNull();
      http.expectNone(CASH_CLOSE_URL);
    });

    it('closes with no body and shows the closed summary with the open form again', async () => {
      await create(COUNTED);
      btn('[data-testid="close-cash"]').click();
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
      expect($('[data-testid="open-cash"]')).not.toBeNull();
      expect($('[data-testid="sum-expected"]')).toBeNull();
    });

    it.each([
      ['COUNT_REQUIRED', 'Realiza el arqueo antes de cerrar la caja.'],
      ['COUNT_STALE', 'vuelve a guardarlo para cerrar'],
    ])('%s shows its Spanish message, closes the dialog and reloads the session', async (code, message) => {
      await create(COUNTED);
      btn('[data-testid="close-cash"]').click();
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
      btn('[data-testid="close-cash"]').click();
      await settle();
      btn('[data-testid="close-confirm"]').click();
      http.expectOne(CASH_CLOSE_URL).flush({ status: 409, code: 'CASH_NOT_OPEN', detail: 'x' }, { status: 409, statusText: 'Conflict' });
      await settle();
      answerCurrent('closed');
      await settle();
      expect($('[data-testid="open-cash"]')).not.toBeNull();
    });

    it('a double tap on confirm sends one request', async () => {
      await create(COUNTED);
      btn('[data-testid="close-cash"]').click();
      await settle();
      btn('[data-testid="close-confirm"]').click();
      btn('[data-testid="close-confirm"]').click();
      http.expectOne(CASH_CLOSE_URL).flush(CLOSED);
      await settle();
    });
  });
});
