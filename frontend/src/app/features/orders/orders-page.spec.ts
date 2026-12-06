import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Order, OrdersPage as OrdersResult } from './orders.model';
import { ORDERS_URL } from './orders.service';
import { OrdersPage, RANGE_ORDER, TABLE_INVALID, today } from './orders-page';

const ORDER: Order = {
  commandId: 9, sequence: 2, sentAt: '2026-12-02T18:05:00Z', accountId: 5, ticketNumber: 12, accountStatus: 'OPEN',
  tableNumber: 4, waiterName: 'Laura Gómez',
  items: [
    { id: 22, product: 'Papas fritas', quantity: 1, unitPrice: 7000, note: 'sin sal', status: 'READY' },
    { id: 23, product: 'Trucha', quantity: 2, unitPrice: 9000, note: null, status: 'IN_PREPARATION' },
    { id: 24, product: 'Sopa', quantity: 1, unitPrice: 4000, note: null, status: 'CANCELLED' },
  ],
};
const RESULT: OrdersResult = { orders: [ORDER], truncated: false };

describe('OrdersPage (admin supervision)', () => {
  let fixture: ComponentFixture<OrdersPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));

  async function create(result: OrdersResult | { status: number } = RESULT): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OrdersPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    answer(result);
    await settle();
  }

  function answer(result: OrdersResult | { status: number }) {
    const req = http.expectOne((r) => r.url === ORDERS_URL);
    if ('status' in result) {
      req.flush({ detail: 'Error' }, { status: result.status, statusText: 'Error' });
    } else {
      req.flush(result);
    }
    return req;
  }

  async function type(selector: string, value: string): Promise<void> {
    const el = $(selector) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await settle();
  }

  it('loads today by default and lists the command with table, waiter, ticket and account state', async () => {
    await create();
    const row = $('[data-testid="order"]')!;
    expect(row.textContent).toContain('Comanda 2 · Mesa 4');
    expect(row.textContent).toContain('Mesero: Laura Gómez');
    expect(row.textContent).toContain('Ticket 12');
    expect(row.textContent).toContain('Abierta');
  });

  it('asks the server for today when it opens (from = to = today)', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OrdersPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const req = http.expectOne((r) => r.url === ORDERS_URL);
    expect(req.request.params.get('from')).toBe(today());
    expect(req.request.params.get('to')).toBe(today());
    expect(req.request.params.has('table')).toBe(false);
    expect(req.request.params.has('status')).toBe(false);
    req.flush(RESULT);
    await settle();
  });

  it('shows the dishes only when the detail is opened, with notes, states and the total without cancelled dishes', async () => {
    await create();
    expect($('[data-testid="order-detail"]')).toBeNull();
    $('[data-testid="order-toggle"]')?.click();
    await settle();
    const items = all('[data-testid="order-item"]');
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain('Papas fritas ×1');
    expect(items[0].textContent).toContain('Observación: sin sal');
    expect(all('[data-testid="order-item-status"]').map((e) => e.textContent?.trim())).toEqual(['Listo', 'En preparación', 'Cancelado']);
    // 7.000 + 2 × 9.000; the cancelled soup is not counted
    expect($('[data-testid="order-total"]')?.textContent).toMatch(/25\.000/);
    $('[data-testid="order-toggle"]')?.click();
    await settle();
    expect($('[data-testid="order-detail"]')).toBeNull();
  });

  it('links to the account detail', async () => {
    await create();
    expect($('[data-testid="order-account"]')?.getAttribute('href')).toBe('/cuentas/5');
  });

  it('sends the chosen filters as query parameters', async () => {
    await create();
    await type('[data-testid="od-from"]', '2026-12-01');
    await type('[data-testid="od-to"]', '2026-12-05');
    await type('[data-testid="od-table"]', '4');
    const select = $('[data-testid="od-status"]') as HTMLSelectElement;
    select.value = 'READY';
    select.dispatchEvent(new Event('change'));
    await settle();
    ($('[data-testid="od-apply"]') as HTMLButtonElement).click();
    const req = http.expectOne((r) => r.url === ORDERS_URL);
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.get('to')).toBe('2026-12-05');
    expect(req.request.params.get('table')).toBe('4');
    expect(req.request.params.get('status')).toBe('READY');
    req.flush({ orders: [], truncated: false });
    await settle();
    expect($('[data-testid="od-empty"]')).not.toBeNull();
  });

  it('does not ask the server when the range is inverted or the table is not a positive integer', async () => {
    await create();
    await type('[data-testid="od-from"]', '2026-12-09');
    await type('[data-testid="od-to"]', '2026-12-01');
    ($('[data-testid="od-apply"]') as HTMLButtonElement).click();
    await settle();
    expect($('[data-testid="od-form-error"]')?.textContent).toContain(RANGE_ORDER);
    await type('[data-testid="od-from"]', '2026-12-01');
    await type('[data-testid="od-table"]', 'abc');
    ($('[data-testid="od-apply"]') as HTMLButtonElement).click();
    await settle();
    expect($('[data-testid="od-form-error"]')?.textContent).toContain(TABLE_INVALID);
    http.expectNone((r) => r.url === ORDERS_URL);
  });

  it('warns when the server truncated the result', async () => {
    await create({ orders: [ORDER], truncated: true });
    expect($('[data-testid="od-truncated"]')).not.toBeNull();
  });

  it('shows the server message when the request fails', async () => {
    await create({ status: 500 });
    expect($('[data-testid="od-error"]')).not.toBeNull();
  });
});
