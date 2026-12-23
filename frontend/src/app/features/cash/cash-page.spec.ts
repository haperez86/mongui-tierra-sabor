import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CashMovement, CashSession } from './cash.model';
import { CASH_CURRENT_URL, CASH_MOVEMENTS_URL, CASH_URL } from './cash.service';
import { CashPage } from './cash-page';

const OPEN: CashSession = {
  id: 1, status: 'OPEN', openingAmount: 100000, openedAt: '2026-12-06T13:00:00Z', openedBy: 'Carla Gómez',
  closedAt: null, closedBy: null, cashSales: 45000, cashIn: 10000, cashOut: 5000, expectedCash: 150000,
  countedCash: null, difference: null, result: null, counts: [], movements: [], observations: null,
  countSavedAt: null, countStale: false, electronic: [], closeRequired: false,
};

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
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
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

  it('a shift of a previous business day warns with its opening date in Bogotá and links to the count; movements stay available', async () => {
    // 01:30 UTC of the 7th is still the 6th in Bogotá.
    await create({ ...OPEN, openedAt: '2026-12-07T01:30:00Z', closeRequired: true });
    expect(text('[data-testid="close-pending"]')).toContain('La caja del 06/12/2026 no se ha cerrado.');
    expect($('[data-testid="close-pending-go"]')?.getAttribute('href')).toBe('/arqueo');
    expect(btn('[data-testid="save-movement"]').disabled).toBe(false);
  });

  it('the shift of the current business day shows no warning, whatever its date: the server decides', async () => {
    await create({ ...OPEN, openedAt: '2020-01-01T13:00:00Z' });
    expect($('[data-testid="close-pending"]')).toBeNull();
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

  describe('idempotency of the movements (P1)', () => {
    const CREATED: CashMovement = { id: 7, type: 'OUT', amount: 2500, reason: 'Hielo', userName: 'Carla Gómez', createdAt: '2026-12-06T14:00:00Z' };
    const keyOf = (req: { request: { headers: { get(name: string): string | null } } }) => req.request.headers.get('Idempotency-Key');

    it('the first request carries an Idempotency-Key (1 to 80 characters)', async () => {
      await create(OPEN);
      await addMovement('OUT', '2500', 'Hielo');
      const req = http.expectOne(CASH_MOVEMENTS_URL);
      const key = keyOf(req);
      expect(key).toBeTruthy();
      expect(key!.length).toBeGreaterThan(0);
      expect(key!.length).toBeLessThanOrEqual(80);
      req.flush(CREATED, { status: 201, statusText: 'Created' });
      await settle();
      answerCurrent(OPEN);
      await settle();
    });

    it('retrying the same body after a network failure reuses the key; the form keeps its data', async () => {
      await create(OPEN);
      await addMovement('OUT', '2500', 'Hielo');
      const first = http.expectOne(CASH_MOVEMENTS_URL);
      const key = keyOf(first);
      first.error(new ProgressEvent('error'));
      await settle();
      expect(text('[data-testid="mv-error"]')).not.toBe('');
      expect((root.querySelector('[data-testid="mv-amount"]') as HTMLInputElement).value).toBe('2500');

      btn('[data-testid="save-movement"]').click();
      await settle();
      const retry = http.expectOne(CASH_MOVEMENTS_URL);
      expect(keyOf(retry)).toBe(key);
      // the server answers the replay with 200 and the original movement: it is a success
      retry.flush(CREATED, { status: 200, statusText: 'OK' });
      await settle();
      answerCurrent({ ...OPEN, movements: [CREATED] });
      await settle();
      expect(all('[data-testid="mv-row"]')).toHaveLength(1);
      expect((root.querySelector('[data-testid="mv-amount"]') as HTMLInputElement).value).toBe('');
    });

    it('a rejected movement keeps its key; editing the body starts a new one', async () => {
      await create(OPEN);
      await addMovement('OUT', '999999', 'Pago');
      const first = http.expectOne(CASH_MOVEMENTS_URL);
      const key = keyOf(first);
      first.flush({ status: 422, code: 'OUT_ABOVE_EXPECTED', detail: 'x' }, { status: 422, statusText: 'Unprocessable' });
      await settle();

      btn('[data-testid="save-movement"]').click();
      await settle();
      const same = http.expectOne(CASH_MOVEMENTS_URL);
      expect(keyOf(same)).toBe(key);
      same.flush({ status: 422, code: 'OUT_ABOVE_EXPECTED', detail: 'x' }, { status: 422, statusText: 'Unprocessable' });
      await settle();

      await type('[data-testid="mv-amount"]', '1000');
      btn('[data-testid="save-movement"]').click();
      await settle();
      const edited = http.expectOne(CASH_MOVEMENTS_URL);
      expect(keyOf(edited)).not.toBe(key);
      edited.flush({ ...CREATED, amount: 1000 }, { status: 201, statusText: 'Created' });
      await settle();
      answerCurrent(OPEN);
      await settle();
    });

    it('after a confirmed movement, the same content entered again is a new operation with another key', async () => {
      await create(OPEN);
      await addMovement('OUT', '2500', 'Hielo');
      const first = http.expectOne(CASH_MOVEMENTS_URL);
      const key = keyOf(first);
      first.flush(CREATED, { status: 201, statusText: 'Created' });
      await settle();
      answerCurrent(OPEN);
      await settle();

      await addMovement('OUT', '2500', 'Hielo');
      const second = http.expectOne(CASH_MOVEMENTS_URL);
      expect(keyOf(second)).not.toBe(key);
      expect(second.request.body).toEqual({ type: 'OUT', amount: 2500, reason: 'Hielo' });
      second.flush({ ...CREATED, id: 8 }, { status: 201, statusText: 'Created' });
      await settle();
      answerCurrent(OPEN);
      await settle();
    });

    it('while a request is in flight a second click sends nothing', async () => {
      await create(OPEN);
      await addMovement('OUT', '2500', 'Hielo');
      const req = http.expectOne(CASH_MOVEMENTS_URL);
      btn('[data-testid="save-movement"]').click();
      await settle();
      http.expectNone(CASH_MOVEMENTS_URL);
      req.flush(CREATED, { status: 201, statusText: 'Created' });
      await settle();
      answerCurrent(OPEN);
      await settle();
    });
  });

  it('links to the count and close, which now live in Arqueo', async () => {
    await create(OPEN);
    expect($('[data-testid="go-count"]')?.getAttribute('href')).toBe('/arqueo');
    expect($('[data-testid="count-row"]')).toBeNull();
    expect($('[data-testid="close-cash"]')).toBeNull();
  });
});
