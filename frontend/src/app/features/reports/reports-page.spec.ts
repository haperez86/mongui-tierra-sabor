import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SalesReport } from './report.model';
import { SALES_REPORT_URL } from './reports.service';
import { RANGE_INCOMPLETE, RANGE_ORDER, ReportsPage, currentMonth } from './reports-page';

const REPORT: SalesReport = {
  period: { month: '2026-12', from: '2026-12-01', to: '2026-12-31' },
  accounts: 3,
  collected: 100000,
  averageTicket: 33333,
  paymentMethods: [
    { code: 'CASH', name: 'Efectivo', payments: 2, total: 60000 },
    { code: 'NEQUI', name: 'Nequi', payments: 1, total: 40000 },
    { code: 'CARD', name: 'Tarjeta', payments: 0, total: 0 },
  ],
  topProducts: [{ productId: 9, name: 'Bandeja paisa', units: 5, value: 75000 }],
  kitchen: { dishes: 4, averageMinutes: 12.3, maxMinutes: 30 },
};

describe('ReportsPage', () => {
  let fixture: ComponentFixture<ReportsPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const text = (s: string) => $(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function type(selector: string, value: string): Promise<void> {
    const el = $(selector) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await settle();
  }

  async function create(report: SalesReport | { status: number } = REPORT): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReportsPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    answer(report);
    await settle();
  }

  function answer(report: SalesReport | { status: number }) {
    const req = http.expectOne((r) => r.url === SALES_REPORT_URL);
    if ('status' in report) {
      req.flush({ detail: 'Error' }, { status: report.status, statusText: 'Error' });
    } else {
      req.flush(report);
    }
    return req;
  }

  afterEach(() => http.verify());

  it('loads the current month on open and shows the figures', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReportsPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const req = http.expectOne((r) => r.url === SALES_REPORT_URL);
    expect(req.request.params.get('month')).toBe(currentMonth());
    expect(req.request.params.has('from')).toBe(false);
    req.flush(REPORT);
    await settle();

    expect(text('[data-testid="rp-accounts"]')).toBe('3');
    expect(text('[data-testid="rp-average"]')).toContain('33.333');
    expect(text('[data-testid="rp-collected"]')).toContain('100.000');
    expect(text('[data-testid="rp-period"]')).toBe('Del 2026-12-01 al 2026-12-31');
  });

  it('lists every payment method, including the unused ones, with their totals', async () => {
    await create();
    const rows = all('[data-testid="rp-method"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Efectivo');
    expect(rows[0].textContent).toContain('2 pagos');
    expect(rows[0].textContent).toContain('60.000');
    expect(rows[1].textContent).toContain('1 pago');
    expect(rows[2].textContent).toContain('0 pagos');
  });

  it('shows the top products and the kitchen times', async () => {
    await create();
    expect(text('[data-testid="rp-product"]')).toContain('Bandeja paisa');
    expect(text('[data-testid="rp-product"]')).toContain('5 unidades');
    expect(text('[data-testid="rp-kitchen-dishes"]')).toBe('4');
    expect(text('[data-testid="rp-kitchen-avg"]')).toBe('12.3 min');
    expect(text('[data-testid="rp-kitchen-max"]')).toBe('30 min');
  });

  it('shows empty states when the period has no sales or kitchen dishes', async () => {
    await create({ ...REPORT, accounts: 0, collected: 0, averageTicket: 0, topProducts: [], kitchen: { dishes: 0, averageMinutes: 0, maxMinutes: 0 } });
    expect($('[data-testid="rp-top-empty"]')).not.toBeNull();
    expect($('[data-testid="rp-kitchen-empty"]')).not.toBeNull();
    expect($('[data-testid="rp-kitchen"]')).toBeNull();
  });

  it('a range replaces the month and disables the month field', async () => {
    await create();
    await type('[data-testid="rp-from"]', '2026-11-01');
    await type('[data-testid="rp-to"]', '2026-11-15');
    expect(($('[data-testid="rp-month"]') as HTMLInputElement).disabled).toBe(true);
    ($('[data-testid="rp-apply"]') as HTMLButtonElement).click();
    const req = http.expectOne((r) => r.url === SALES_REPORT_URL);
    expect(req.request.params.get('from')).toBe('2026-11-01');
    expect(req.request.params.get('to')).toBe('2026-11-15');
    expect(req.request.params.has('month')).toBe(false);
    req.flush(REPORT);
    await settle();
  });

  it('an incomplete or inverted range is rejected without calling the server', async () => {
    await create();
    await type('[data-testid="rp-from"]', '2026-11-01');
    ($('[data-testid="rp-apply"]') as HTMLButtonElement).click();
    await settle();
    expect(text('[data-testid="rp-form-error"]')).toBe(RANGE_INCOMPLETE);

    await type('[data-testid="rp-to"]', '2026-10-01');
    ($('[data-testid="rp-apply"]') as HTMLButtonElement).click();
    await settle();
    expect(text('[data-testid="rp-form-error"]')).toBe(RANGE_ORDER);
  });

  it('"Usar el mes" clears the range and reloads the month', async () => {
    await create();
    await type('[data-testid="rp-from"]', '2026-11-01');
    await type('[data-testid="rp-to"]', '2026-11-15');
    ($('[data-testid="rp-clear"]') as HTMLButtonElement).click();
    const req = http.expectOne((r) => r.url === SALES_REPORT_URL);
    expect(req.request.params.get('month')).toBe(currentMonth());
    req.flush(REPORT);
    await settle();
    expect($('[data-testid="rp-clear"]')).toBeNull();
  });

  it('shows the error when the report cannot be loaded', async () => {
    await create({ status: 500 });
    expect($('[data-testid="rp-error"]')).not.toBeNull();
    expect($('[data-testid="rp-accounts"]')).toBeNull();
  });
});
