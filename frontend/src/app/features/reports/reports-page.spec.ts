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

  it('shows the methods that collected, with proportional bars, and one muted line for those without payments', async () => {
    await create();
    const rows = all('[data-testid="rp-method"]');
    expect(rows).toHaveLength(2); // the card, with 0 payments, is not a row of zeros
    expect(rows[0].textContent).toContain('Efectivo');
    expect(rows[0].textContent).toContain('2 pagos');
    expect(rows[0].textContent).toContain('60.000');
    expect(rows[1].textContent).toContain('1 pago');
    const widths = rows.map((r) => (r.querySelector('.fill') as HTMLElement).style.width);
    expect(widths).toEqual(['100%', '67%']); // 40.000 / 60.000, relative to the largest
    expect(text('[data-testid="rp-methods-unused"]')).toBe('Sin pagos: Tarjeta.');
    expect(text('[data-testid="rp-methods"]')).not.toContain('Tarjeta');
  });

  it('with no payments at all it says so instead of listing zeros', async () => {
    await create({ ...REPORT, accounts: 0, collected: 0, averageTicket: 0, paymentMethods: REPORT.paymentMethods.map((m) => ({ ...m, payments: 0, total: 0 })) });
    expect($('[data-testid="rp-methods"]')).toBeNull();
    expect(text('[data-testid="rp-methods-empty"]')).toBe('Sin pagos en este periodo.');
  });

  it('shows the top products and the kitchen times', async () => {
    await create();
    expect(text('[data-testid="rp-product"]')).toContain('Bandeja paisa');
    expect(text('[data-testid="rp-product"]')).toMatch(/Bandeja paisa\s*5\s*\$\s*75\.000/);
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

  describe('downloads', () => {
    let saved: { name: string; text: Promise<string> }[];
    beforeEach(() => {
      saved = [];
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        saved.push({ name: '', text: (blob as Blob).arrayBuffer().then((b) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b)) });
        return 'blob:test';
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        saved[saved.length - 1].name = this.download;
      });
    });
    afterEach(() => vi.restoreAllMocks());

    it('offers the five reports and downloads the sales one with the data on screen, headers and totals', async () => {
      await create();
      expect(all('[data-testid="rp-downloads"] button')).toHaveLength(5);
      $('[data-testid="rp-dl-sales"]')?.click();
      await settle();
      expect(saved[0].name).toBe('ventas_2026-12-01_a_2026-12-31.csv');
      const csv = await saved[0].text;
      expect(csv.charCodeAt(0)).toBe(0xfeff); // UTF-8 BOM for Excel
      expect(csv).toContain('Cuentas cobradas;Total recaudado (COP);Ticket promedio (COP)');
      expect(csv).toContain('3;100000;33333');
      expect(csv).toContain('Efectivo;2;60000');
      expect(csv).toContain('Total;3;100000'); // payments and collected add up
      expect(csv).toContain('Bandeja paisa;5;75000');
      expect(csv).toContain('4;12,3;30');
    });

    it('the inventory download reads the real articles and totals them', async () => {
      await create();
      $('[data-testid="rp-dl-inventory"]')?.click();
      await settle();
      http.expectOne((r) => r.url === '/api/v1/inventory/items').flush([
        { id: 1, name: 'Papa', itemType: 'INGREDIENT', unitType: 'GRAM', unit: 'g', active: true, quantityOnHand: 5000, linkedProductCount: 2, minStock: 1000, lowLevel: null },
        { id: 2, name: 'Gaseosa', itemType: 'BEVERAGE', unitType: 'UNIT', unit: 'botella', active: true, quantityOnHand: 0, linkedProductCount: 1, minStock: 6, lowLevel: 'OUT' },
      ]);
      await settle();
      const csv = await saved[0].text;
      expect(saved[0].name).toMatch(/^inventario_\d{4}-\d{2}-\d{2}\.csv$/);
      expect(csv).toContain('Artículo;Tipo;Unidad base;Existencias;Mínimo;Estado;Activo;Productos vinculados');
      expect(csv).toContain('Papa;Ingrediente;g;5000;1000;Normal;Sí;2');
      expect(csv).toContain('Gaseosa;Bebida;botella;0;6;Agotado;Sí;1');
      expect(csv).toContain('Total de artículos;2');
    });

    it('inventory movements respect the period of the screen and walk every page', async () => {
      await create();
      $('[data-testid="rp-dl-inventory-movements"]')?.click();
      await settle();
      const move = (id: number) => ({ id, itemId: 1, itemName: 'Papa', type: 'ENTRY', quantityChange: 100, quantityAfter: 100 + id, reason: null, reasonCode: 'PURCHASE', userId: 1, userName: 'Ana', createdAt: '2026-12-02T15:00:00Z' });
      const first = http.expectOne((r) => r.url === '/api/v1/inventory/movements');
      expect(first.request.params.get('from')).toBe('2026-12-01');
      expect(first.request.params.get('to')).toBe('2026-12-31');
      expect(first.request.params.get('page')).toBe('0');
      first.flush({ content: [move(1)], page: 0, size: 50, totalElements: 2, totalPages: 2 });
      await settle();
      http.expectOne((r) => r.url === '/api/v1/inventory/movements' && r.params.get('page') === '1').flush({ content: [move(2)], page: 1, size: 50, totalElements: 2, totalPages: 2 });
      await settle();
      const csv = await saved[0].text;
      expect(saved[0].name).toBe('movimientos-inventario_2026-12-01_a_2026-12-31.csv');
      expect(csv.match(/Papa;Entrada;Compra/g)).toHaveLength(2);
      expect(csv).toContain('Total de movimientos;2');
    });

    it('a range too large is refused with a message, never cut silently', async () => {
      await create();
      $('[data-testid="rp-dl-inventory-movements"]')?.click();
      await settle();
      http.expectOne((r) => r.url === '/api/v1/inventory/movements').flush({ content: [], page: 0, size: 50, totalElements: 10_001, totalPages: 201 });
      await settle();
      expect(saved).toHaveLength(0);
      expect(text('[data-testid="rp-dl-error"]')).toContain('Acorta las fechas');
    });

    it('cash history and cash movements use the closed sessions of the period, with totals', async () => {
      await create();
      const row = { id: 7, openedAt: '2026-12-02T13:00:00Z', openedBy: 'Ana', closedAt: '2026-12-02T23:00:00Z', closedBy: 'Ana', openingAmount: 50000, cashSales: 100000, cashIn: 0, cashOut: 20000, expectedCash: 130000, countedCash: 130000, difference: 0, result: 'EXACT', observations: null };
      $('[data-testid="rp-dl-cash-history"]')?.click();
      await settle();
      const req = http.expectOne((r) => r.url === '/api/v1/cash-sessions');
      expect(req.request.params.get('from')).toBe('2026-12-01');
      req.flush({ sessions: [row], page: 0, size: 50, totalElements: 1, totalPages: 1 });
      await settle();
      let csv = await saved[0].text;
      expect(csv).toContain('7;02/12/2026 08:00;Ana;02/12/2026 18:00;Ana;50000;100000;0;20000;130000;130000;0;Exacto');
      expect(csv).toContain('Total;;;;;50000;100000;0;20000;130000;130000;0');

      $('[data-testid="rp-dl-cash-movements"]')?.click();
      await settle();
      http.expectOne((r) => r.url === '/api/v1/cash-sessions').flush({ sessions: [row], page: 0, size: 50, totalElements: 1, totalPages: 1 });
      await settle();
      http.expectOne('/api/v1/cash-sessions/7').flush({ ...row, status: 'CLOSED', counts: [], countStale: false, countSavedAt: null, movements: [
        { id: 1, type: 'OUT', amount: 20000, reason: 'Compra de hielo', userName: 'Ana', createdAt: '2026-12-02T16:00:00Z' },
        { id: 2, type: 'IN', amount: 5000, reason: 'Ajuste', userName: 'Ana', createdAt: '2026-12-02T17:00:00Z' },
      ] });
      await settle();
      csv = await saved[1].text;
      expect(saved[1].name).toBe('movimientos-caja_2026-12-01_a_2026-12-31.csv');
      expect(csv).toContain('7;02/12/2026 11:00;Egreso;Compra de hielo;Ana;-20000');
      expect(csv).toContain('Total neto;;;;;-15000');
    });
  });
});
