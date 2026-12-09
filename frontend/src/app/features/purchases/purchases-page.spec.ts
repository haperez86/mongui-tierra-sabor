import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Page } from '../../shared/http/page';
import { Supplier } from '../suppliers/supplier.model';
import { SUPPLIERS_URL } from '../suppliers/supplier.service';
import { PurchaseSummary } from './purchase.model';
import { PURCHASES_URL } from './purchase.service';
import { PurchasesPage } from './purchases-page';

const settle = async () => new Promise((r) => setTimeout(r));
const supplier = (id: number, name: string, active = true): Supplier => ({ id, name, active, createdAt: '', updatedAt: '' });
const row = (id: number, extra: Partial<PurchaseSummary> = {}): PurchaseSummary => ({
  id, supplierId: 3, supplierName: 'Plaza Mayorista', date: '2026-12-05', documentNumber: `FAC-${id}`, status: 'DRAFT', total: 33000, lineCount: 2, ...extra,
});
const page = (content: PurchaseSummary[], p = 0, total = content.length, size = 10): Page<PurchaseSummary> => ({
  content, page: p, size, totalElements: total, totalPages: Math.max(1, Math.ceil(total / size)),
});

describe('PurchasesPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PurchasesPage>;
  let root: HTMLElement;
  const $ = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const text = (id: string) => $(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const refresh = async () => {
    await settle();
    fixture.detectChanges();
  };
  const list = () => http.expectOne((r) => r.url === PURCHASES_URL);

  async function create(first: Page<PurchaseSummary> = page([row(9), row(8, { status: 'RECEIVED', total: 120000, lineCount: 1 }), row(7, { status: 'CANCELLED', documentNumber: null })])): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PurchasesPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    list().flush(first);
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush({ content: [supplier(3, 'Plaza Mayorista'), supplier(4, 'Lácteos', false)], page: 0, size: 100, totalElements: 2, totalPages: 1 });
    await refresh();
  }

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('lists purchases with supplier, date, status, lines and total in pesos', async () => {
    await create();
    const rows = all('purchase-row');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('#9');
    expect(rows[0].textContent).toContain('FAC-9');
    expect(rows[0].textContent).toContain('05/12/2026');
    expect(rows[0].textContent).toContain('2 líneas');
    expect(all('purchase-total')[0].textContent).toMatch(/33\.000/);
    expect(all('purchase-status').map((e) => e.textContent?.trim())).toEqual(['Borrador', 'Recibida', 'Cancelada']);
    expect(all('purchase-document')[2].textContent).toContain('Sin documento');
    expect(all('open-purchase')[0].getAttribute('href')).toBe('/compras/9');
    expect(rows[1].textContent).toContain('1 línea');
  });

  it('the first request is page 0 of 10 with no filters', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PurchasesPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const req = list();
    expect(req.request.params.keys().sort()).toEqual(['page', 'size']);
    req.flush(page([]));
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 1 });
    await refresh();
    expect(text('pc-empty')).toContain('Aún no hay compras');
  });

  it('every filter is sent to the server and the page restarts at 0', async () => {
    await create(page(Array.from({ length: 10 }, (_, i) => row(i + 1)), 0, 45));
    $('pager-next')?.click();
    let req = list();
    expect(req.request.params.get('page')).toBe('1');
    req.flush(page([row(11)], 1, 45));
    await refresh();

    const search = $('pc-search') as HTMLInputElement;
    search.value = 'fac-1';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    ($('pc-apply') as HTMLButtonElement).click();
    req = list();
    expect(req.request.params.get('q')).toBe('fac-1');
    expect(req.request.params.get('page')).toBe('0');
    req.flush(page([row(1)]));
    await refresh();

    const status = $('pc-status') as HTMLSelectElement;
    status.value = 'RECEIVED';
    status.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('status')).toBe('RECEIVED');
    req.flush(page([]));
    await refresh();

    const supplierSelect = $('pc-supplier') as HTMLSelectElement;
    supplierSelect.value = '3';
    supplierSelect.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('supplierId')).toBe('3');
    req.flush(page([]));
    await refresh();

    const from = $('pc-from') as HTMLInputElement;
    from.value = '2026-12-01';
    from.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('from')).toBe('2026-12-01');
    req.flush(page([]));
    await refresh();
    const to = $('pc-to') as HTMLInputElement;
    to.value = '2026-12-07';
    to.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('to')).toBe('2026-12-07');
    expect(req.request.params.get('status')).toBe('RECEIVED'); // filters accumulate
    req.flush(page([]));
    await refresh();
    expect(text('pc-empty')).toContain('Ninguna compra coincide');

    $('pc-clear')?.click();
    req = list();
    expect(req.request.params.keys().sort()).toEqual(['page', 'size']);
    req.flush(page([row(1)]));
    await refresh();
  });

  it('the supplier filter offers inactive suppliers too, marked', async () => {
    await create();
    const labels = Array.from(($('pc-supplier') as HTMLSelectElement).options).map((o) => o.textContent?.trim());
    expect(labels).toEqual(['Todos', 'Plaza Mayorista', 'Lácteos (inactivo)']);
  });

  it('paginates on the server and shows the range', async () => {
    await create(page(Array.from({ length: 10 }, (_, i) => row(i + 1)), 0, 45));
    expect(text('pager-range')).toContain('Mostrando 1–10 de 45');
    $('pager-next')?.click();
    const req = list();
    expect(req.request.params.get('page')).toBe('1');
    req.flush(page(Array.from({ length: 10 }, (_, i) => row(i + 11)), 1, 45));
    await refresh();
    expect(text('pager-range')).toContain('Mostrando 11–20 de 45');
  });

  it('a failed load shows the error and Reintentar loads again', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PurchasesPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    list().flush({ detail: 'x' }, { status: 500, statusText: 'Error' });
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 1 });
    await refresh();
    expect($('pc-error')).not.toBeNull();
    $('pc-retry')?.click();
    list().flush(page([row(1)]));
    await refresh();
    expect($('pc-error')).toBeNull();
    expect(all('purchase-row')).toHaveLength(1);
  });
});
