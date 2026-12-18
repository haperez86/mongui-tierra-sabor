import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { today } from '../orders/orders-page';
import { ACCOUNTS_URL } from '../accounts/accounts.service';
import { ActivityPage, ActivitySummary } from './payments.model';
import { CASHIER_ME_URL } from './payments.service';
import { MyActivity } from './my-activity';

const TODAY = today();
const SUMMARY: ActivitySummary = {
  from: TODAY, to: TODAY, payments: 3, total: 100_000, average: 33_333,
  methods: [
    { method: 'CASH', methodName: 'Efectivo', payments: 2, amount: 60_000 },
    { method: 'NEQUI', methodName: 'Nequi', payments: 2, amount: 40_000 },
  ],
};
const PAGE: ActivityPage = {
  page: 0, size: 20, totalElements: 2, totalPages: 1,
  content: [
    {
      paymentId: 11, paidAt: '2026-12-06T20:00:00Z', accountId: 5, ticketNumber: 105, tableNumber: 4, total: 39_500,
      lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 39_500, cashReceivedAmount: 100_000, cashChange: 60_500 }],
    },
    {
      paymentId: 10, paidAt: '2026-12-06T19:00:00Z', accountId: 4, ticketNumber: 104, tableNumber: 2, total: 50_000,
      lines: [
        { method: 'NEQUI', methodName: 'Nequi', amount: 30_000, reference: 'NQ-77' },
        { method: 'CASH', methodName: 'Efectivo', amount: 20_000 }, // historical: no received cash stored
      ],
    },
  ],
};

describe('MyActivity', () => {
  let fixture: ComponentFixture<MyActivity>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    // The receipt shown on screen asks for the business identity once; answer it with the default.
    for (const r of http.match((q) => q.url === '/api/v1/restaurant-profile/identity')) r.flush({ name: 'Monguí Tierra y Sabor', hasLogo: false });
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const text = (s: string) => $(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  /** Answers the pair of requests every load makes (summary + payments). */
  async function answer(summary: ActivitySummary | null = SUMMARY, page: ActivityPage = PAGE): Promise<void> {
    const s = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/summary`);
    const p = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/payments`);
    if (summary) s.flush(summary);
    else s.flush({ detail: 'x' }, { status: 500, statusText: 'Server Error' });
    p.flush(page);
    await settle();
  }

  async function create(summary: ActivitySummary | null = SUMMARY, page: ActivityPage = PAGE): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyActivity);
    root = fixture.nativeElement;
    fixture.detectChanges();
    await answer(summary, page);
  }

  afterEach(() => http.verify());

  it('asks only for the day range and paging: it never sends a cashier id', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyActivity);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const s = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/summary`);
    const p = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/payments`);
    expect(s.request.params.keys().sort()).toEqual(['from', 'to']);
    expect(p.request.params.keys().sort()).toEqual(['from', 'page', 'size', 'to']);
    expect(s.request.params.get('from')).toBe(TODAY);
    expect(p.request.params.get('size')).toBe('20');
    s.flush(SUMMARY);
    p.flush(PAGE);
    await settle();
  });

  it('shows the personal indicators from the server (applied total, count, average) and the method breakdown', async () => {
    await create();
    expect(text('[data-testid="ma-total"]')).toMatch(/100\.000/);
    expect(text('[data-testid="ma-count"]')).toBe('3');
    expect(text('[data-testid="ma-average"]')).toMatch(/33\.333/);
    expect(all('[data-testid="ma-method"]').map((m) => m.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringMatching(/Efectivo.*60\.000/), expect.stringMatching(/Nequi.*40\.000/),
    ]);
  });

  it('lists combined payments as ONE row with references, and shows received/change only when stored', async () => {
    await create();
    expect(all('[data-testid="ma-row"]')).toHaveLength(2);
    const rows = all('[data-testid="ma-row"]');
    expect(rows[0].textContent).toMatch(/Ticket 105/);
    expect(rows[0].textContent).toMatch(/Recibido[\s\S]*100\.000[\s\S]*Cambio[\s\S]*60\.500/);
    expect(rows[0].querySelector('[data-testid="ma-row-total"]')?.textContent).toMatch(/39\.500/); // applied, not 100.000
    expect(rows[1].querySelectorAll('[data-testid="ma-line"]')).toHaveLength(2);
    expect(rows[1].querySelector('[data-testid="ma-reference"]')?.textContent).toContain('NQ-77');
    expect(rows[1].querySelector('[data-testid="ma-cash"]')).toBeNull(); // historical cash: nothing invented
  });

  it('searches by table or ticket over the loaded rows and says so when nothing matches', async () => {
    await create();
    const search = (v: string) => {
      const el = $('[data-testid="ma-search"]') as HTMLInputElement;
      el.value = v;
      el.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    search('4');
    expect(all('[data-testid="ma-row"]')).toHaveLength(1);
    expect(text('[data-testid="ma-row"]')).toContain('Mesa 4');
    search('104');
    expect(all('[data-testid="ma-row"]')).toHaveLength(1);
    expect(text('[data-testid="ma-row"]')).toContain('Ticket 104');
    search('#10');
    expect(all('[data-testid="ma-row"]')).toHaveLength(2);
    search('99');
    expect(all('[data-testid="ma-row"]')).toHaveLength(0);
    expect(text('[data-testid="ma-no-match"]')).toContain('99');
    search('');
    expect(all('[data-testid="ma-row"]')).toHaveLength(2);
  });

  it('keeps date, ticket and table in single-line cells and the secondary cash detail inside the methods cell', async () => {
    await create();
    const row = all('[data-testid="ma-row"]')[0];
    expect(['when', 'ticket', 'mesa', 'total', 'act'].every((c) => row.querySelector(`td.${c === 'total' ? 'num' : c}`) !== null)).toBe(true);
    expect(row.querySelector('td.lines [data-testid="ma-cash"]')).not.toBeNull();
  });

  it('with no payments it says so (today wording)', async () => {
    await create({ ...SUMMARY, payments: 0, total: 0, average: 0, methods: [] }, { ...PAGE, content: [], totalElements: 0, totalPages: 0 });
    expect(text('[data-testid="ma-empty"]')).toContain('hoy');
    expect(text('[data-testid="ma-total"]')).toMatch(/0/);
    expect($('[data-testid="ma-table"]')).toBeNull();
  });

  it('a failed load shows an error with Reintentar that loads again', async () => {
    await create(null);
    expect($('[data-testid="ma-error"]')).not.toBeNull();
    $('[data-testid="ma-retry"]')?.click();
    await answer();
    expect($('[data-testid="ma-error"]')).toBeNull();
    expect(text('[data-testid="ma-count"]')).toBe('3');
  });

  it('changing the dates sends them and goes back to page 1; an inverted range is rejected without a request', async () => {
    await create();
    const set = (id: string, v: string) => {
      const el = $(`[data-testid="${id}"]`) as HTMLInputElement;
      el.value = v;
      el.dispatchEvent(new Event('input'));
    };
    set('ma-from', '2026-12-10');
    set('ma-to', '2026-12-01');
    $('[data-testid="ma-apply"]')?.click();
    await settle();
    expect(text('[data-testid="ma-form-error"]')).toContain('no puede ser posterior');
    http.expectNone((r) => r.url.startsWith(CASHIER_ME_URL));

    set('ma-from', '2026-12-01');
    set('ma-to', '2026-12-05');
    $('[data-testid="ma-apply"]')?.click();
    const p = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/payments`);
    expect(p.request.params.get('from')).toBe('2026-12-01');
    expect(p.request.params.get('to')).toBe('2026-12-05');
    expect(p.request.params.get('page')).toBe('0');
    http.expectOne((r) => r.url === `${CASHIER_ME_URL}/summary`).flush(SUMMARY);
    p.flush(PAGE);
    await settle();
    expect(text('[data-testid="ma-empty"]')).toBe('');
  });

  it('pages on the server: Siguiente asks for page 1 and the size selector goes back to page 0', async () => {
    await create(SUMMARY, { ...PAGE, totalElements: 45, totalPages: 3 });
    $('[data-testid="pager-next"]')?.click();
    let p = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/payments`);
    expect(p.request.params.get('page')).toBe('1');
    http.expectOne((r) => r.url === `${CASHIER_ME_URL}/summary`).flush(SUMMARY);
    p.flush({ ...PAGE, page: 1, totalElements: 45, totalPages: 3 });
    await settle();
    const select = $('[data-testid="pager-size"]') as HTMLSelectElement;
    select.value = '50';
    select.dispatchEvent(new Event('change'));
    p = http.expectOne((r) => r.url === `${CASHIER_ME_URL}/payments`);
    expect(p.request.params.get('size')).toBe('50');
    expect(p.request.params.get('page')).toBe('0');
    http.expectOne((r) => r.url === `${CASHIER_ME_URL}/summary`).flush(SUMMARY);
    p.flush(PAGE);
    await settle();
  });

  it('Comprobante reads the existing receipt endpoint of that account and shows references, applied value and change', async () => {
    await create();
    all('[data-testid="ma-receipt"]')[1].click();
    http.expectOne(`${ACCOUNTS_URL}/4/payment`).flush({
      paymentId: 10, ticketNumber: 104, tableNumber: 2, total: 50_000, paidAt: '2026-12-06T19:00:00Z',
      lines: [{ method: 'NEQUI', methodName: 'Nequi', amount: 30_000, reference: 'NQ-77' }, { method: 'CASH', methodName: 'Efectivo', amount: 20_000 }],
    });
    await settle();
    const view = text('[data-testid="ma-receipt-view"]');
    expect(view).toContain('Ticket 104');
    expect(view).toContain('NQ-77');
    expect(text('[data-testid="ma-receipt-total"]')).toMatch(/50\.000/);
    $('[data-testid="ma-receipt-close"]')?.click();
    await settle();
    expect($('[data-testid="ma-receipt-view"]')).toBeNull();
  });

  it('a receipt that cannot be read says so and keeps the list', async () => {
    await create();
    all('[data-testid="ma-receipt"]')[0].click();
    http.expectOne(`${ACCOUNTS_URL}/5/payment`).flush({ detail: 'no' }, { status: 404, statusText: 'Not Found' });
    await settle();
    expect($('[data-testid="ma-receipt-error"]')).not.toBeNull();
    expect(all('[data-testid="ma-row"]')).toHaveLength(2);
  });
});
