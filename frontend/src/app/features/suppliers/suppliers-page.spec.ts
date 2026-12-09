import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Page } from '../../shared/http/page';
import { Supplier } from './supplier.model';
import { SUPPLIERS_URL } from './supplier.service';
import { SuppliersPage } from './suppliers-page';

const settle = async () => new Promise((r) => setTimeout(r));

const mk = (id: number, name: string, extra: Partial<Supplier> = {}): Supplier => ({
  id, name, taxId: null, contactName: null, phone: null, email: null, address: null, active: true,
  createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z', ...extra,
});
const page = (content: Supplier[], p = 0, total = content.length, size = 10): Page<Supplier> => ({
  content, page: p, size, totalElements: total, totalPages: Math.max(1, Math.ceil(total / size)),
});

describe('SuppliersPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<SuppliersPage>;
  let root: HTMLElement;
  const $ = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const text = (id: string) => $(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const refresh = async () => {
    await settle();
    fixture.detectChanges();
  };
  const answer = async (body: Page<Supplier>) => {
    http.expectOne((r) => r.url === SUPPLIERS_URL && r.method === 'GET').flush(body);
    await refresh();
  };
  const type = async (id: string, value: string) => {
    const el = $(id) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  async function create(first: Page<Supplier> = page([mk(1, 'Plaza Mayorista', { taxId: '900123456-1', phone: '3001234567' }), mk(2, 'Lácteos del Valle', { active: false })])): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SuppliersPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    await answer(first);
  }

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('loads page 0 sorted by the server, with identification, contact and status', async () => {
    await create();
    const rows = all('supplier-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Plaza Mayorista');
    expect(rows[0].textContent).toContain('900123456-1');
    expect(rows[0].textContent).toContain('3001234567');
    expect(all('supplier-status').map((e) => e.textContent?.trim())).toEqual(['Activo', 'Inactivo']);
    expect(all('toggle-supplier').map((e) => e.textContent?.trim())).toEqual(['Desactivar', 'Activar']);
  });

  it('the first request asks for page 0 of 10', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SuppliersPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('10');
    expect(req.request.params.has('q')).toBe(false);
    expect(req.request.params.has('active')).toBe(false);
    req.flush(page([]));
    await refresh();
    expect(text('sp-empty')).toContain('Aún no hay proveedores');
  });

  it('searching sends q and goes back to page 0; the empty result says nothing matches', async () => {
    await create(page(Array.from({ length: 10 }, (_, i) => mk(i + 1, `Proveedor ${i + 1}`)), 0, 25));
    $('pager-next')?.click();
    let req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.get('page')).toBe('1');
    req.flush(page([mk(11, 'Proveedor 11')], 1, 25));
    await refresh();

    await type('sp-search', ' plaza ');
    ($('sp-apply') as HTMLButtonElement).click();
    req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.get('q')).toBe('plaza');
    expect(req.request.params.get('page')).toBe('0');
    req.flush(page([]));
    await refresh();
    expect(text('sp-empty')).toContain('Ningún proveedor coincide');

    $('sp-clear')?.click();
    req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.has('q')).toBe(false);
    req.flush(page([mk(1, 'Plaza Mayorista')]));
    await refresh();
  });

  it('the status filter sends active=true or false and restarts at page 0', async () => {
    await create();
    const select = $('sp-status') as HTMLSelectElement;
    select.value = 'ACTIVE';
    select.dispatchEvent(new Event('change'));
    let req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.get('active')).toBe('true');
    req.flush(page([mk(1, 'Plaza Mayorista')]));
    await refresh();
    select.value = 'INACTIVE';
    select.dispatchEvent(new Event('change'));
    req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.get('active')).toBe('false');
    req.flush(page([]));
    await refresh();
  });

  it('paginates on the server: "Mostrando 11–20 de 45" and the next page is requested', async () => {
    await create(page(Array.from({ length: 10 }, (_, i) => mk(i + 1, `Proveedor ${i + 1}`)), 0, 45));
    expect(text('pager-range')).toContain('Mostrando 1–10 de 45');
    $('pager-next')?.click();
    const req = http.expectOne((r) => r.url === SUPPLIERS_URL);
    expect(req.request.params.get('page')).toBe('1');
    req.flush(page(Array.from({ length: 10 }, (_, i) => mk(i + 11, `Proveedor ${i + 11}`)), 1, 45));
    await refresh();
    expect(text('pager-range')).toContain('Mostrando 11–20 de 45');
  });

  it('a failed load shows the error and Reintentar loads again', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SuppliersPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush({ detail: 'x' }, { status: 500, statusText: 'Error' });
    await refresh();
    expect($('sp-error')).not.toBeNull();
    $('sp-retry')?.click();
    await answer(page([mk(1, 'Plaza Mayorista')]));
    expect($('sp-error')).toBeNull();
    expect(all('supplier-row')).toHaveLength(1);
  });

  it('deactivating sends PATCH active=false (never DELETE) and reloads', async () => {
    await create();
    all('toggle-supplier')[0].click();
    const req = http.expectOne(`${SUPPLIERS_URL}/1/active`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ active: false });
    req.flush(mk(1, 'Plaza Mayorista', { active: false }));
    await settle();
    await answer(page([mk(1, 'Plaza Mayorista', { active: false })]));
    expect(all('supplier-status')[0].textContent?.trim()).toBe('Inactivo');
  });

  describe('form', () => {
    it('creating validates the name, then sends POST with trimmed text and reloads the list', async () => {
      await create();
      $('new-supplier')?.click();
      fixture.detectChanges();
      ($('sf-save') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(text('sf-name-error')).toContain('obligatorio');
      http.expectNone(SUPPLIERS_URL);

      await type('sf-name', '  Verduras del Sol ');
      await type('sf-tax', '800.111.222-3');
      await type('sf-phone', '300 111 2222');
      ($('sf-save') as HTMLButtonElement).click();
      const req = http.expectOne((r) => r.url === SUPPLIERS_URL && r.method === 'POST');
      expect(req.request.body).toEqual({ name: 'Verduras del Sol', taxId: '800.111.222-3', contactName: '', phone: '300 111 2222', email: '', address: '' });
      req.flush(mk(9, 'Verduras del Sol'), { status: 201, statusText: 'Created' });
      await settle();
      await answer(page([mk(9, 'Verduras del Sol')]));
      expect($('sf-name')).toBeNull(); // dialog closed
      expect(all('supplier-row')).toHaveLength(1);
    });

    it('validates phone and e-mail locally', async () => {
      await create();
      $('new-supplier')?.click();
      fixture.detectChanges();
      await type('sf-name', 'X');
      await type('sf-phone', 'llámanos');
      await type('sf-email', 'sin-arroba');
      ($('sf-save') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(text('sf-phone-error')).toContain('solo admite');
      expect(text('sf-email-error')).toContain('formato');
      http.expectNone((r) => r.method === 'POST');
    });

    it('a duplicate name or tax id (409) shows under its own field and keeps what was typed', async () => {
      await create();
      $('new-supplier')?.click();
      fixture.detectChanges();
      await type('sf-name', 'Plaza Mayorista');
      await type('sf-tax', '900123456-1');
      ($('sf-save') as HTMLButtonElement).click();
      http.expectOne((r) => r.method === 'POST').flush(
        { status: 409, code: 'DUPLICATE_TAX_ID', detail: 'Ya existe un proveedor con esa identificación tributaria.' },
        { status: 409, statusText: 'Conflict' },
      );
      await refresh();
      expect(text('sf-tax-error')).toContain('identificación tributaria');
      expect(($('sf-name') as HTMLInputElement).value).toBe('Plaza Mayorista');
      expect(($('sf-tax') as HTMLInputElement).value).toBe('900123456-1');

      await type('sf-tax', '900123456-2'); // typing clears the stale message
      expect($('sf-tax-error')).toBeNull();
      ($('sf-save') as HTMLButtonElement).click();
      http.expectOne((r) => r.method === 'POST').flush(
        { status: 409, code: 'DUPLICATE', detail: 'Ya existe un proveedor con ese nombre.' }, { status: 409, statusText: 'Conflict' });
      await refresh();
      expect(text('sf-name-error')).toContain('con ese nombre');
    });

    it('a server error with no field keeps the form and says why', async () => {
      await create();
      $('new-supplier')?.click();
      fixture.detectChanges();
      await type('sf-name', 'Nuevo');
      ($('sf-save') as HTMLButtonElement).click();
      http.expectOne((r) => r.method === 'POST').flush({ detail: 'Falla temporal.' }, { status: 500, statusText: 'Error' });
      await refresh();
      expect(text('sf-error')).toContain('Falla temporal');
      expect(($('sf-name') as HTMLInputElement).value).toBe('Nuevo');
    });

    it('editing starts from the saved values and sends PUT', async () => {
      await create();
      all('edit-supplier')[0].click();
      fixture.detectChanges();
      await settle();
      expect(($('sf-name') as HTMLInputElement).value).toBe('Plaza Mayorista');
      expect(($('sf-tax') as HTMLInputElement).value).toBe('900123456-1');
      await type('sf-name', 'Plaza Central');
      ($('sf-save') as HTMLButtonElement).click();
      const req = http.expectOne(`${SUPPLIERS_URL}/1`);
      expect(req.request.method).toBe('PUT');
      expect((req.request.body as { name: string }).name).toBe('Plaza Central');
      req.flush(mk(1, 'Plaza Central'));
      await settle();
      await answer(page([mk(1, 'Plaza Central')]));
    });
  });
});
