import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { storeTestSession } from '../../core/auth/testing';
import { ITEMS_URL } from '../accounts/accounts.service';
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
/** A server page: `total` matches overall, this one holding `orders` (page 0-based). */
function paged(orders: Order[], total = orders.length, page = 0, size = 20): OrdersResult {
  return { orders, page, size, totalElements: total, totalPages: Math.ceil(total / size) };
}
const RESULT: OrdersResult = paged([ORDER]);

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
    const row = $('[data-testid="ticket"]')!;
    expect(row.textContent).toContain('Comanda 2');
    expect(row.querySelector('.table-num')?.textContent).toBe('4');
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

  it('lays the dishes out by state with notes, text states and the total without cancelled dishes; closed states stay collapsed', async () => {
    await create();
    expect(all('[data-testid="ticket-item"]')).toHaveLength(2); // READY + IN_PREPARATION; the cancelled one is hidden
    expect($('[data-testid="column-READY"] [data-testid="ticket-item"]')?.textContent).toContain('1× Papas fritas');
    expect($('[data-testid="column-READY"] [data-testid="ticket-note"]')?.textContent).toContain('OBS: sin sal');
    expect(all('[data-testid="item-status"]').map((e) => e.textContent?.trim())).toEqual(['En preparación', 'Listo']);
    // 7.000 + 2 × 9.000; the cancelled soup is not counted
    expect($('[data-testid="order-total"]')?.textContent).toMatch(/25\.000/);
    expect($('[data-testid="column-CANCELLED"]')).toBeNull();
    $('[data-testid="toggle-closed"]')?.click();
    await settle();
    expect($('[data-testid="column-CANCELLED"] [data-testid="item-status"]')?.textContent).toContain('Cancelado');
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
    req.flush(paged([]));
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

  describe('server-side pagination', () => {
    const many = (from: number, to: number): Order[] =>
      Array.from({ length: to - from + 1 }, (_, i) => ({ ...ORDER, commandId: from + i, sequence: from + i }));
    const label = (): string[] => all('[data-testid="column-READY"] .cmd').map((e) => e.textContent!.trim());

    it('asks for page 0 with the default size and shows total, range and page of pages', async () => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(OrdersPage);
      root = fixture.nativeElement;
      fixture.detectChanges();
      const req = http.expectOne((r) => r.url === ORDERS_URL);
      expect(req.request.params.get('page')).toBe('0');
      expect(req.request.params.get('size')).toBe('20');
      req.flush(paged(many(41, 60), 45));
      await settle();
      expect($('[data-testid="od-total"]')?.textContent).toContain('45 comandas');
      expect($('[data-testid="pager-range"]')?.textContent).toContain('1–20 de 45');
      expect($('[data-testid="pager-page"]')?.textContent).toContain('1 / 3');
      expect(($('[data-testid="pager-prev"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('Next asks the server for the following page with the SAME applied filters, even if the form was edited', async () => {
      await create(paged(many(41, 60), 45));
      await type('[data-testid="od-from"]', '2026-12-01');
      await type('[data-testid="od-table"]', '4');
      ($('[data-testid="od-apply"]') as HTMLButtonElement).click();
      answer(paged(many(41, 60), 45));
      await settle();
      // edited but not applied: the pager must keep the applied filters
      await type('[data-testid="od-table"]', '9');
      ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
      const req = http.expectOne((r) => r.url === ORDERS_URL);
      expect(req.request.params.get('page')).toBe('1');
      expect(req.request.params.get('table')).toBe('4');
      expect(req.request.params.get('from')).toBe('2026-12-01');
      req.flush(paged(many(21, 40), 45, 1));
      await settle();
      expect($('[data-testid="pager-page"]')?.textContent).toContain('2 / 3');
      expect(label()[0]).toContain('Comanda 21');
      expect(($('[data-testid="pager-prev"]') as HTMLButtonElement).disabled).toBe(false);
    });

    it('does not send a second request while one is in flight', async () => {
      await create(paged(many(41, 60), 45));
      const next = $('[data-testid="pager-next"]') as HTMLButtonElement;
      next.click();
      next.click();
      expect(http.match((r) => r.url === ORDERS_URL)).toHaveLength(1);
    });

    it('changing the page size goes back to page 0 with the new size', async () => {
      await create(paged(many(41, 60), 45));
      const select = $('[data-testid="pager-size"]') as HTMLSelectElement;
      select.value = '10';
      select.dispatchEvent(new Event('change'));
      const req = http.expectOne((r) => r.url === ORDERS_URL);
      expect(req.request.params.get('page')).toBe('0');
      expect(req.request.params.get('size')).toBe('10');
      req.flush(paged(many(36, 45), 45, 0, 10));
      await settle();
      expect($('[data-testid="pager-page"]')?.textContent).toContain('1 / 5');
    });

    it('a new search goes back to page 0', async () => {
      await create(paged(many(41, 60), 45));
      ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
      answer(paged(many(21, 40), 45, 1));
      await settle();
      ($('[data-testid="od-apply"]') as HTMLButtonElement).click();
      const req = http.expectOne((r) => r.url === ORDERS_URL);
      expect(req.request.params.get('page')).toBe('0');
      req.flush(paged(many(41, 60), 45));
      await settle();
    });

    it('shows the empty message with no pager when there are no results', async () => {
      await create(paged([]));
      expect($('[data-testid="od-empty"]')).not.toBeNull();
      expect($('[data-testid="pager"]')).toBeNull();
    });

    it('if the page ran out (asked beyond the end), shows the last real page', async () => {
      await create(paged(many(41, 60), 45));
      ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
      answer(paged([], 45, 1));
      await settle();
      const retry = http.expectOne((r) => r.url === ORDERS_URL);
      expect(retry.request.params.get('page')).toBe('2');
      retry.flush(paged(many(1, 5), 45, 2));
      await settle();
      expect($('[data-testid="pager-page"]')?.textContent).toContain('3 / 3');
    });

    it('keeps the current page when a dish is cancelled (reload of the same page)', async () => {
      storeTestSession('ADMIN');
      await create(paged([{ ...ORDER, items: [{ id: 21, product: 'Sopa', quantity: 1, unitPrice: 5000, note: null, status: 'PENDING' }] }], 45));
      ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
      answer(paged([{ ...ORDER, items: [{ id: 21, product: 'Sopa', quantity: 1, unitPrice: 5000, note: null, status: 'PENDING' }] }], 45, 1));
      await settle();
      ($('[data-testid="cancel-item"]') as HTMLElement).click();
      await settle();
      ($('[data-testid="confirm-cancel-item"]') as HTMLButtonElement).click();
      http.expectOne(`${ITEMS_URL}/21/cancel`).flush({ id: 21, status: 'CANCELLED', accountVersion: 3 });
      await settle();
      const req = http.expectOne((r) => r.url === ORDERS_URL);
      expect(req.request.params.get('page')).toBe('1');
      req.flush(paged([{ ...ORDER, items: [{ id: 21, product: 'Sopa', quantity: 1, unitPrice: 5000, note: null, status: 'CANCELLED' }] }], 45, 1));
      await settle();
      expect($('[data-testid="column-PENDING"] [data-testid="ticket"]')).toBeNull();
      expect($('[data-testid="pager-page"]')?.textContent).toContain('2 / 3');
    });
  });

  it('shows the server message when the request fails', async () => {
    await create({ status: 500 });
    expect($('[data-testid="od-error"]')).not.toBeNull();
  });

  describe('cancel a dish (H-01)', () => {
    const MORE: Order = {
      ...ORDER,
      items: [
        { id: 21, product: 'Sopa', quantity: 1, unitPrice: 5000, note: null, status: 'PENDING' },
        ...ORDER.items,
        { id: 25, product: 'Jugo', quantity: 1, unitPrice: 3000, note: null, status: 'DELIVERED' },
      ],
    };
    const open = async () => settle();
    const withCancel = () =>
      all('[data-testid="ticket-item"]').filter((li) => li.querySelector('[data-testid="cancel-item"]')).map((li) => li.querySelector('.dish')?.textContent?.trim());

    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    it('the administrator can cancel PENDING, IN_PREPARATION and READY dishes of an OPEN account only', async () => {
      storeTestSession('ADMIN');
      await create(paged([MORE]));
      await open();
      expect(withCancel()).toEqual(['1× Sopa', '2× Trucha', '1× Papas fritas']);
    });

    it('is not offered when the account is not OPEN', async () => {
      storeTestSession('ADMIN');
      await create(paged([{ ...MORE, accountStatus: 'PAYMENT_REQUESTED' }]));
      await open();
      expect(withCancel()).toEqual([]);
    });

    it('is not offered to other roles', async () => {
      storeTestSession('CASHIER');
      await create(paged([MORE]));
      await open();
      expect(withCancel()).toEqual([]);
    });

    it('confirms, posts once, reloads and shows the dish as cancelled', async () => {
      storeTestSession('ADMIN');
      await create(paged([MORE]));
      await open();
      ($('[data-testid="cancel-item"]') as HTMLElement).click();
      await settle();
      expect($('[data-testid="cancel-item-summary"]')?.textContent).toContain('Sopa ×1');
      expect($('[data-testid="cancel-item-summary"]')?.textContent).toContain('Mesa 4');
      http.expectNone(`${ITEMS_URL}/21/cancel`);
      const confirm = $('[data-testid="confirm-cancel-item"]') as HTMLButtonElement;
      confirm.click();
      confirm.click();
      http.expectOne(`${ITEMS_URL}/21/cancel`).flush({ id: 21, status: 'CANCELLED', accountVersion: 3 });
      await settle();
      answer(paged([{ ...MORE, items: [{ ...MORE.items[0], status: 'CANCELLED' }, ...MORE.items.slice(1)] }]));
      await settle();
      expect($('[data-testid="confirm-cancel-item"]')).toBeNull();
      expect($('[data-testid="order-total"]')?.textContent).toMatch(/28.000/);
      $('[data-testid="toggle-closed"]')?.click();
      await settle();
      expect($('[data-testid="column-CANCELLED"] [data-testid="item-status"]')?.textContent).toContain('Cancelado');
    });

    it('dismissing does nothing; a refusal shows the server message and keeps the dialog', async () => {
      storeTestSession('ADMIN');
      await create(paged([MORE]));
      await open();
      ($('[data-testid="cancel-item"]') as HTMLElement).click();
      await settle();
      $('[data-testid="dismiss-cancel-item"]')?.click();
      await settle();
      http.expectNone(`${ITEMS_URL}/21/cancel`);
      expect($('[data-testid="confirm-cancel-item"]')).toBeNull();
      ($('[data-testid="cancel-item"]') as HTMLElement).click();
      await settle();
      $('[data-testid="confirm-cancel-item"]')?.click();
      http.expectOne(`${ITEMS_URL}/21/cancel`).flush({ detail: 'La cuenta no está abierta.', code: 'ACCOUNT_NOT_OPEN' }, { status: 409, statusText: 'Conflict' });
      await settle();
      expect($('[data-testid="cancel-item-error"]')?.textContent).toContain('La cuenta no está abierta.');
      expect($('[data-testid="confirm-cancel-item"]')).not.toBeNull();
    });
  });
});
