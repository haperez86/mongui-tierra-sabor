import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { storeTestSession } from '../../../core/auth/testing';
import { businessToday } from '../../../shared/dates/business-date';
import { AdminDashboard } from './admin-dashboard';

const SALES = {
  period: { month: null, from: '2026-12-06', to: '2026-12-06' }, accounts: 3, collected: 100_000, averageTicket: 33_333,
  paymentMethods: [], topProducts: [], kitchen: { dishes: 0, averageMinutes: 0, maxMinutes: 0 },
};
const CASH = {
  id: 1, status: 'OPEN', openingAmount: 100_000, openedAt: '2026-12-06T12:02:00Z', openedBy: 'Usuario de prueba', closedAt: null, closedBy: null,
  cashSales: 0, cashIn: 0, cashOut: 0, expectedCash: 250_000, countedCash: null, difference: null, result: null, counts: [], movements: [],
  observations: null, countSavedAt: null, countStale: false, electronic: [], closeRequired: false,
};
const account = (id: number, status: string, total: number) => ({ id, ticketNumber: id, tableId: id, tableNumber: id, status, waiterId: 1, waiterName: 'Laura', openedAt: '2026-12-06T14:00:00Z', version: 1, total });
const ACCOUNTS = [account(1, 'OPEN', 50_000), account(2, 'OPEN', 20_000), account(3, 'PAYMENT_REQUESTED', 80_000)];
const TABLES = [
  { id: 1, number: 1, capacity: 4, active: true, status: 'OCCUPIED' }, { id: 2, number: 2, capacity: 4, active: true, status: 'FREE' },
  { id: 3, number: 3, capacity: 4, active: false, status: 'INACTIVE' },
];
const item = (id: number, status: string) => ({ id, product: 'Plato', quantity: 1, note: null, status, readyAt: null });
const BOARD = {
  serverTime: '2026-12-06T15:00:00Z',
  tickets: [{ commandId: 1, sequence: 1, table: 4, sentAt: '2026-12-06T14:48:00Z', items: [item(1, 'PENDING'), item(2, 'READY'), item(3, 'IN_PREPARATION')] }],
};
const ALERTS = [
  { itemId: 3, name: 'Agua', unitType: 'UNIT', unit: 'u', quantityOnHand: 0, minStock: 6, level: 'OUT' },
  { itemId: 1, name: 'Café', unitType: 'UNIT', unit: 'u', quantityOnHand: 2, minStock: 5, level: 'LOW' },
];

describe('AdminDashboard', () => {
  let fixture: ComponentFixture<AdminDashboard>;
  let root: HTMLElement;
  let http: HttpTestingController;

  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const text = (s: string) => $(s)?.textContent?.replace(/\s+/g, ' ').trim();
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  };
  const req = (part: string): TestRequest => http.expectOne((r) => r.url.includes(part));
  type Answer = object | 'fail' | 'closed';
  const answer = (part: string, body: Answer) => {
    const r = req(part);
    if (body === 'fail') r.flush({ detail: 'boom' }, { status: 500, statusText: 'Server Error' });
    else if (body === 'closed') r.flush({ code: 'CASH_NOT_OPEN', detail: 'No hay caja abierta.' }, { status: 404, statusText: 'Not Found' });
    else r.flush(body);
  };
  async function open(answers: Partial<Record<'sales' | 'cash' | 'accounts' | 'tables' | 'kitchen' | 'stock', Answer>> = {}) {
    storeTestSession('ADMIN');
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminDashboard);
    root = fixture.nativeElement;
    fixture.detectChanges();
    answer('/reports/sales', answers.sales ?? SALES);
    answer('/cash-sessions/current', answers.cash ?? CASH);
    answer('/accounts', answers.accounts ?? ACCOUNTS);
    answer('/tables', answers.tables ?? TABLES);
    answer('/kitchen/board', answers.kitchen ?? BOARD);
    answer('/inventory/alerts', answers.stock ?? ALERTS);
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('asks the sales report for the business day only: from and to are today in Bogotá', async () => {
    storeTestSession('ADMIN');
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminDashboard);
    fixture.detectChanges();
    const sales = req('/reports/sales');
    expect(sales.request.params.get('from')).toBe(businessToday());
    expect(sales.request.params.get('to')).toBe(businessToday());
    http.match(() => true);
  });

  it('without closed accounts the average says so, not that nothing was collected', async () => {
    await open({ sales: { ...SALES, accounts: 0, collected: 100000, averageTicket: 0 } });
    expect(text('[data-testid="kpi-average"]')).toContain('Sin cuentas cerradas hoy');
  });

  it('computes every indicator from its source', async () => {
    await open();
    expect(text('[data-testid="kpi-collected"] [data-testid="tile-value"]')).toContain('100.000');
    expect(text('[data-testid="kpi-collected"]')).toContain('3 cuentas cobradas');
    expect(text('[data-testid="kpi-average"] [data-testid="tile-value"]')).toContain('33.333');
    expect(text('[data-testid="kpi-open"] [data-testid="tile-value"]')).toBe('2');
    expect(text('[data-testid="kpi-open"]')).toContain('1 esperan cobro');
    expect(text('[data-testid="kpi-to-collect"] [data-testid="tile-value"]')).toContain('80.000');
    expect(text('[data-testid="kpi-tables"] [data-testid="tile-value"]')).toBe('1 de 2');
  });

  it('open register: status, opening time, who opened it, expected cash and the way to Caja and Arqueo', async () => {
    await open();
    expect(text('[data-testid="cash-status"]')).toBe('Abierta');
    expect(text('[data-testid="dash-cash"]')).toContain('Usuario de prueba');
    expect(text('[data-testid="cash-expected"]')).toContain('250.000');
    expect($('[data-testid="cash-go"]')?.getAttribute('href')).toBe('/caja');
    expect($('[data-testid="cash-arqueo"]')?.getAttribute('href')).toBe('/arqueo');
  });

  it('a shift of a previous business day warns in the cash card and makes Arqueo the main action', async () => {
    await open({ cash: { ...CASH, closeRequired: true } });
    expect(text('[data-testid="dash-cash"] [data-testid="close-pending"]')).toContain('La caja del 06/12/2026 no se ha cerrado.');
    expect($('[data-testid="cash-arqueo"]')?.getAttribute('href')).toBe('/arqueo');
    expect($('[data-testid="cash-arqueo"]')?.classList).toContain('primary');
    expect($('[data-testid="cash-go"]')?.classList).not.toContain('primary');
  });

  it('the shift of the current business day shows no warning', async () => {
    await open();
    expect($('[data-testid="close-pending"]')).toBeNull();
    expect($('[data-testid="cash-go"]')?.classList).toContain('primary');
  });

  it('closed register (404 CASH_NOT_OPEN) is a state with a way to open it, not an error', async () => {
    await open({ cash: 'closed' });
    expect(text('[data-testid="cash-status"]')).toBe('Caja cerrada');
    expect($('[data-testid="cash-open"]')?.getAttribute('href')).toBe('/caja');
    expect($('[data-testid="dash-cash"] [data-testid="card-error"]')).toBeNull();
  });

  it('kitchen: dishes by state and the age of the oldest pending command', async () => {
    await open();
    expect(text('[data-testid="kitchen-pending"]')).toBe('1');
    expect(text('[data-testid="kitchen-prep"]')).toBe('1');
    expect(text('[data-testid="kitchen-ready"]')).toBe('1');
    expect(text('[data-testid="kitchen-oldest"]')).toContain('12 min');
  });

  it('kitchen without orders and inventory without alerts say so', async () => {
    await open({ kitchen: { serverTime: BOARD.serverTime, tickets: [] }, stock: [] });
    expect(text('[data-testid="kitchen-empty"]')).toBe('Sin pedidos en cocina.');
    expect(text('[data-testid="stock-empty"]')).toBe('Sin alertas de inventario.');
    expect($('[data-testid="kitchen-oldest"]')).toBeNull();
  });

  it('inventory tells sold-out items from items under their minimum', async () => {
    await open();
    expect(text('[data-testid="stock-out"]')).toBe('1');
    expect(text('[data-testid="stock-low"]')).toBe('1');
  });

  it('one failing endpoint only fails its own card; Retry loads it again', async () => {
    await open({ kitchen: 'fail' });
    expect($('[data-testid="dash-kitchen"] [data-testid="card-error"]')).not.toBeNull();
    expect($('[data-testid="dash-stock"] [data-testid="card-error"]')).toBeNull();
    expect($('[data-testid="dash-cash"] [data-testid="card-error"]')).toBeNull();
    expect(text('[data-testid="kpi-open"] [data-testid="tile-value"]')).toBe('2');

    $('[data-testid="dash-kitchen"] [data-testid="card-retry"]')!.click();
    answer('/kitchen/board', BOARD);
    await settle();
    expect($('[data-testid="dash-kitchen"] [data-testid="card-error"]')).toBeNull();
    expect(text('[data-testid="kitchen-pending"]')).toBe('1');
  });

  it('a failing tile has its own Retry and the others keep their values', async () => {
    await open({ sales: 'fail' });
    expect($('[data-testid="kpi-collected"] [data-testid="tile-error"]')).not.toBeNull();
    expect(text('[data-testid="kpi-open"] [data-testid="tile-value"]')).toBe('2');
    $('[data-testid="kpi-collected"] [data-testid="tile-retry"]')!.click();
    answer('/reports/sales', SALES);
    await settle();
    expect(text('[data-testid="kpi-collected"] [data-testid="tile-value"]')).toContain('100.000');
  });

  it('shows when each card was last updated', async () => {
    await open();
    expect($('[data-testid="dash-kitchen"] [data-testid="updated-at"]')?.textContent).toMatch(/Actualizado \d{2}:\d{2}/);
    expect($('[data-testid="kpi-open"] [data-testid="updated-at"]')?.textContent).toMatch(/\d{2}:\d{2}/);
  });

  it('refreshes each source on its own interval: accounts at 30 s, sales at 60 s, stock at 5 min', async () => {
    await open();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(http.match((r) => r.url.includes('/accounts')).length).toBe(1);
    expect(http.match((r) => r.url.includes('/reports/sales')).length).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(http.match((r) => r.url.includes('/reports/sales')).length).toBe(1);
    expect(http.match((r) => r.url.includes('/inventory/alerts')).length).toBe(0);
    await vi.advanceTimersByTimeAsync(240_000);
    expect(http.match((r) => r.url.includes('/inventory/alerts')).length).toBe(1);
    http.match(() => true);
  });

  it('stops polling while the tab is hidden and fetches again when it is visible', async () => {
    await open();
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    http.expectNone(() => true);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(http.match(() => true).length).toBe(6);
  });

  it('leaving the dashboard (destroying it) stops every timer and listener', async () => {
    await open();
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    http.expectNone(() => true);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    http.expectNone(() => true);
  });
});
