import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CashHistoryPage as HistoryResult, CashHistoryRow, CashSession } from './cash.model';
import { CASH_MOVEMENT_HISTORY_URL, CASH_URL } from './cash.service';
import { CashHistoryPage, HISTORY_RANGE_ORDER, daysBefore } from './cash-history-page';

const ROW: CashHistoryRow = {
  id: 7, status: 'CLOSED', openedAt: '2026-12-01T13:00:00Z', openedBy: 'Laura Gómez', closedAt: '2026-12-01T23:00:00Z', closedBy: 'Pedro Ruiz',
  openingAmount: 100000, cashSales: 45000, cashIn: 20000, cashOut: 5000, expectedCash: 160000, countedCash: 155000,
  difference: -5000, result: 'SHORTAGE', observations: 'Faltó un vuelto',
};
const PAGE: HistoryResult = { sessions: [ROW], page: 0, size: 20, totalElements: 1, totalPages: 1 };
const DETAIL: CashSession = {
  ...ROW, status: 'CLOSED', counts: [{ denomination: 50000, quantity: 3 }, { denomination: 5000, quantity: 1 }], countSavedAt: ROW.closedAt, countStale: false, electronic: [], closeRequired: false,
  movements: [{ id: 1, type: 'IN', amount: 20000, reason: 'Aporte', userName: 'Laura Gómez', createdAt: '2026-12-01T15:00:00Z' }],
};

describe('CashHistoryPage (admin)', () => {
  let fixture: ComponentFixture<CashHistoryPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const listRequest = () => http.expectOne((r) => r.url === CASH_URL && r.method === 'GET');

  async function create(result: HistoryResult | { status: number } = PAGE): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CashHistoryPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const req = listRequest();
    if ('sessions' in result) req.flush(result);
    else req.flush({ detail: 'Error' }, { status: result.status, statusText: 'Error' });
    await settle();
  }

  it('asks for the last 30 days with the first page and 20 per page', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CashHistoryPage);
    fixture.detectChanges();
    const req = listRequest();
    const to = req.request.params.get('to')!;
    expect(req.request.params.get('from')).toBe(daysBefore(to, 29));
    expect(req.request.params.get('size')).toBe('20');
    expect(req.request.params.has('page')).toBe(false);
    req.flush(PAGE);
    http.verify();
  });

  it('shows who opened and closed, every figure and the result stored for the session', async () => {
    await create();
    expect($('[data-testid="ch-people"]')?.textContent).toContain('Abrió Laura Gómez');
    expect($('[data-testid="ch-people"]')?.textContent).toContain('Cerró Pedro Ruiz');
    const text = (id: string) => $(`[data-testid="${id}"]`)?.textContent ?? '';
    expect(text('ch-opening')).toContain('100.000');
    expect(text('ch-sales')).toContain('45.000');
    expect(text('ch-in')).toContain('20.000');
    expect(text('ch-out')).toContain('5.000');
    expect(text('ch-expected')).toContain('160.000');
    expect(text('ch-counted')).toContain('155.000');
    expect(text('ch-difference')).toContain('5.000');
    expect(text('ch-result').trim()).toBe('Faltante');
    expect(text('ch-has-observations').trim()).toBe('Con nota');
    expect(text('ch-total')).toContain('1 turno');
    http.verify();
  });

  it('fetches the movements of a session only when asked, and hides them again', async () => {
    await create();
    expect($('[data-testid="ch-detail"]')).toBeNull();
    $('[data-testid="ch-toggle"]')!.click();
    http.expectOne(`${CASH_URL}/7`).flush(DETAIL);
    await settle();
    expect($('[data-testid="ch-observations"]')?.textContent).toContain('Faltó un vuelto');
    expect(all('[data-testid="ch-movement"]').length).toBe(1);
    expect($('[data-testid="ch-movement"]')?.textContent).toContain('Aporte');
    expect($('[data-testid="ch-counts"]')?.textContent).toContain('3 ×');
    $('[data-testid="ch-toggle"]')!.click();
    fixture.detectChanges();
    expect($('[data-testid="ch-detail"]')).toBeNull();
    http.verify();
  });

  it('says so when the session had no movements', async () => {
    await create();
    $('[data-testid="ch-toggle"]')!.click();
    http.expectOne(`${CASH_URL}/7`).flush({ ...DETAIL, movements: [] });
    await settle();
    expect($('[data-testid="ch-no-movements"]')).not.toBeNull();
  });

  it('an inverted range is rejected without calling the server', async () => {
    await create();
    (root.querySelector('[data-testid="ch-from"]') as HTMLInputElement).value = '2026-12-10';
    root.querySelector('[data-testid="ch-from"]')!.dispatchEvent(new Event('input'));
    (root.querySelector('[data-testid="ch-to"]') as HTMLInputElement).value = '2026-12-01';
    root.querySelector('[data-testid="ch-to"]')!.dispatchEvent(new Event('input'));
    $('[data-testid="ch-apply"]')!.click();
    await settle();
    expect($('[data-testid="ch-form-error"]')?.textContent).toContain(HISTORY_RANGE_ORDER);
    http.verify();
  });

  it('pages through the results on the server and shows "Mostrando X–Y de N"', async () => {
    await create({ ...PAGE, totalElements: 25, totalPages: 2 });
    expect(($('[data-testid="pager-prev"]') as HTMLButtonElement).disabled).toBe(true);
    expect($('[data-testid="pager-range"]')?.textContent?.trim()).toBe('Mostrando 1–20 de 25');
    $('[data-testid="pager-next"]')!.click();
    const req = listRequest();
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('size')).toBe('20');
    req.flush({ ...PAGE, page: 1, totalElements: 25, totalPages: 2 });
    await settle();
    expect($('[data-testid="pager-range"]')?.textContent?.trim()).toBe('Mostrando 21–25 de 25');
    expect(($('[data-testid="pager-next"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('changing the page size asks the server for page 0 with the new size, keeping the date filters', async () => {
    await create({ ...PAGE, totalElements: 60, totalPages: 3 });
    const select = $('[data-testid="pager-size"]') as HTMLSelectElement;
    select.value = '50';
    select.dispatchEvent(new Event('change'));
    const req = listRequest();
    expect(req.request.params.get('page') ?? '0').toBe('0'); // page 0 is the server default
    expect(req.request.params.get('size')).toBe('50');
    expect(req.request.params.get('from')).toBeTruthy();
    req.flush({ ...PAGE, size: 50, totalElements: 60, totalPages: 2 });
    await settle();
  });

  it('Next keeps the APPLIED range even if the date fields were edited afterwards', async () => {
    await create({ ...PAGE, totalElements: 25, totalPages: 2 });
    const applied = ($('[data-testid="ch-from"]') as HTMLInputElement).value;
    const from = $('[data-testid="ch-from"]') as HTMLInputElement;
    from.value = '2020-01-01';
    from.dispatchEvent(new Event('input'));
    await settle();
    $('[data-testid="pager-next"]')!.click();
    const req = listRequest();
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('from')).toBe(applied);
    req.flush({ ...PAGE, page: 1, totalElements: 25, totalPages: 2 });
    await settle();
  });

  it('does not send a second request while one is in flight', async () => {
    await create({ ...PAGE, totalElements: 25, totalPages: 2 });
    const next = $('[data-testid="pager-next"]') as HTMLButtonElement;
    next.click();
    next.click();
    expect(http.match((r) => r.url === CASH_URL && r.method === 'GET')).toHaveLength(1);
  });

  it('an empty range says there are no closed sessions', async () => {
    await create({ ...PAGE, sessions: [], totalElements: 0, totalPages: 0 });
    expect($('[data-testid="ch-empty"]')).not.toBeNull();
  });

  it('shows a clear error when the history cannot be loaded', async () => {
    await create({ status: 500 });
    expect($('[data-testid="ch-error"]')).not.toBeNull();
  });

  it('asks for every status by default and applies the chosen one', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CashHistoryPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const first = listRequest();
    expect(first.request.params.get('status')).toBe('ALL');
    first.flush(PAGE);
    await settle();
    const select = $('[data-testid="ch-status"]') as HTMLSelectElement;
    select.value = 'OPEN';
    select.dispatchEvent(new Event('change'));
    $('[data-testid="ch-apply"]')!.click();
    const req = listRequest();
    expect(req.request.params.get('status')).toBe('OPEN');
    req.flush(PAGE);
    await settle();
  });

  it('shows the open shift without closing figures', async () => {
    const open: CashHistoryRow = { ...ROW, status: 'OPEN', closedAt: null, closedBy: null, countedCash: null, difference: null, result: null, observations: null };
    await create({ ...PAGE, sessions: [open] });
    expect($('[data-testid="ch-result"]')?.textContent?.trim()).toBe('Abierto');
    expect($('[data-testid="ch-expected"]')?.textContent).toContain('160.000');
    expect($('[data-testid="ch-counted"]')?.textContent?.trim()).toBe('—');
    expect($('[data-testid="ch-difference"]')?.textContent?.trim()).toBe('—');
    expect($('[data-testid="ch-people"]')?.textContent).not.toContain('Cerró');
  });

  const movementsRequest = () => http.expectOne((r) => r.url === CASH_MOVEMENT_HISTORY_URL);
  const MOVES = {
    movements: [{ id: 3, sessionId: 7, type: 'OUT' as const, amount: 5000, reason: 'Hielo', userName: 'Pedro Ruiz', createdAt: '2026-12-01T16:00:00Z' }],
    page: 0, size: 20, totalElements: 1, totalPages: 1,
  };

  it('lists the movements of every shift in their own tab', async () => {
    await create();
    $('[data-testid="ch-tab-movements"]')!.click();
    fixture.detectChanges();
    const req = movementsRequest();
    expect(req.request.params.get('from')).toBeTruthy();
    expect(req.request.params.has('type')).toBe(false);
    req.flush(MOVES);
    await settle();
    const text = $('[data-testid="chm-row"]')!.textContent!;
    for (const part of ['#7', 'Salida', 'Hielo', 'Pedro Ruiz', '5.000']) expect(text).toContain(part);
    http.verify();
  });

  it('filters the movements by type and shift number', async () => {
    await create();
    $('[data-testid="ch-tab-movements"]')!.click();
    fixture.detectChanges();
    movementsRequest().flush(MOVES);
    await settle();
    const type = $('[data-testid="chm-type"]') as HTMLSelectElement;
    type.value = 'IN';
    type.dispatchEvent(new Event('change'));
    const shift = $('[data-testid="chm-session"]') as HTMLInputElement;
    shift.value = '7';
    shift.dispatchEvent(new Event('input'));
    $('[data-testid="chm-apply"]')!.click();
    const req = movementsRequest();
    expect(req.request.params.get('type')).toBe('IN');
    expect(req.request.params.get('sessionId')).toBe('7');
    req.flush({ ...MOVES, movements: [], totalElements: 0, totalPages: 0 });
    await settle();
    expect($('[data-testid="chm-empty"]')).not.toBeNull();
  });
});
