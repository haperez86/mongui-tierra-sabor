import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuditPage } from './audit-page';
import { AuditEntry } from './corrections.model';
import { auditEntry } from './test-data';

const settle = async (fixture: ComponentFixture<unknown>) => {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }
};

const pageOf = (content: AuditEntry[], totalElements = content.length, page = 0) => ({ content, page, size: 100, totalElements });

describe('AuditPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AuditPage>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const $$ = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const audit = (): TestRequest => http.expectOne((r) => r.url === '/api/v1/corrections/audit');

  const load = async (content: AuditEntry[], total = content.length) => {
    audit().flush(pageOf(content, total));
    await settle(fixture);
  };
  const choose = async (testId: string, value: string, type = 'change') => {
    const el = $(`[data-testid="${testId}"]`) as HTMLSelectElement | HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event(type));
    await settle(fixture);
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuditPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle(fixture);
  });
  afterEach(() => http.verify());

  it('loads with size 100 and lists the entries with Colombia time', async () => {
    const req = audit();
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('100');
    expect(req.request.params.has('kind')).toBe(false);
    expect($('[data-testid="audit-loading"]')?.textContent).toContain('Cargando');
    expect($('section[aria-busy="true"]')).not.toBeNull();
    req.flush(pageOf([auditEntry({ at: '2026-12-20T03:30:00Z' })]));
    await settle(fixture);
    const row = $('[data-testid="audit-row"]')!;
    expect(row.textContent).toContain('19/12/2026 22:30');
    expect(row.textContent).toContain('Admin');
    expect(row.textContent).toContain('Producto quitado');
    expect(row.textContent).toContain('Plato #900');
    expect(row.textContent).toContain('Error de digitación');
  });

  it('toggles the detail with aria-expanded, shows the reason and the Cambió marker', async () => {
    await load([auditEntry({ before: { status: 'PENDING', ticket: 4, total: 2000 }, after: { status: 'CANCELLED', total: 2000 } })]);
    const toggle = $('[data-testid="audit-toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect($('[data-testid="audit-detail"]')).toBeNull();
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const region = $(`#${toggle.getAttribute('aria-controls')}`);
    expect(region).not.toBeNull();
    expect(region?.textContent).toContain('Motivo');
    expect(region?.textContent).toContain('Error de digitación');
    const rows = $$('[data-testid="audit-detail-row"]');
    const state = rows.find((r) => r.textContent?.includes('Estado'))!;
    expect(state.textContent).toContain('Pendiente');
    expect(state.textContent).toContain('Cancelado');
    expect(state.classList.contains('changed')).toBe(true);
    expect(state.textContent).toContain('Cambió');
    const same = rows.find((r) => r.textContent?.includes('Total'))!;
    expect(same.textContent).not.toContain('Cambió');
    expect(same.textContent).toContain('$ 2.000');
    expect(rows.find((r) => r.textContent?.includes('Ticket'))?.textContent).toContain('Sin cambio');
    expect($('[data-testid="audit-detail"]')?.textContent).not.toContain('{');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect($('[data-testid="audit-detail"]')).toBeNull();
  });

  it('the kind filter hits the server with the kind param', async () => {
    await load([]);
    await choose('audit-kind', 'DATA_RESET');
    const req = audit();
    expect(req.request.params.get('kind')).toBe('DATA_RESET');
    expect(req.request.params.get('page')).toBe('0');
    req.flush(pageOf([]));
    await settle(fixture);
    expect($('[data-testid="audit-empty"]')?.textContent).toContain('No hay correcciones con estos filtros');
  });

  it('filters by user on the client without another request', async () => {
    await load([auditEntry({ id: 1, actorName: 'Admin' }), auditEntry({ id: 2, actorName: 'Laura' }), auditEntry({ id: 3, actorName: 'Admin' })]);
    const options = Array.from(($('[data-testid="audit-user"]') as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(['', 'Admin', 'Laura']);
    await choose('audit-user', 'Laura');
    expect($$('[data-testid="audit-row"]')).toHaveLength(1);
    expect($('[data-testid="audit-row"]')?.textContent).toContain('Laura');
  });

  it('filters by Bogota business days, inclusive on both ends', async () => {
    await load([
      auditEntry({ id: 1, at: '2026-12-20T03:30:00Z' }), // 19/12 22:30 in Colombia
      auditEntry({ id: 2, at: '2026-12-20T05:00:00Z' }), // 20/12 00:00 in Colombia
      auditEntry({ id: 3, at: '2026-12-21T04:59:00Z' }), // 20/12 23:59 in Colombia
      auditEntry({ id: 4, at: '2026-12-21T05:00:00Z' }), // 21/12 00:00 in Colombia
    ]);
    await choose('audit-from', '2026-12-19', 'input');
    await choose('audit-to', '2026-12-19', 'input');
    expect($$('[data-testid="audit-row"]')).toHaveLength(1);
    expect($('[data-testid="audit-row"]')?.textContent).toContain('19/12/2026 22:30');
    await choose('audit-from', '2026-12-20', 'input');
    await choose('audit-to', '2026-12-20', 'input');
    const times = $$('[data-testid="audit-at"]').map((c) => c.textContent?.trim());
    expect(times).toEqual(['20/12/2026 00:00', '20/12/2026 23:59']);
  });

  it('counts active filters, clears them and toggles the filters panel', async () => {
    await load([auditEntry()]);
    const toggle = $('[data-testid="audit-filters-toggle"]') as HTMLButtonElement;
    expect(toggle.textContent).toContain('0 activos');
    const before = toggle.getAttribute('aria-expanded');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe(before === 'true' ? 'false' : 'true');
    expect(root.querySelector(`#${toggle.getAttribute('aria-controls')}`)).not.toBeNull();
    await choose('audit-user', 'Admin');
    await choose('audit-from', '2026-12-01', 'input');
    expect(toggle.textContent).toContain('2 activos');
    ($('[data-testid="audit-clear"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(toggle.textContent).toContain('0 activos');
    expect(($('[data-testid="audit-user"]') as HTMLSelectElement).value).toBe('');
  });

  it('shows an error with a retry that reloads', async () => {
    audit().flush('boom', { status: 500, statusText: 'Server Error' });
    await settle(fixture);
    expect($('[data-testid="audit-error"]')?.getAttribute('role')).toBe('alert');
    ($('[data-testid="audit-retry"]') as HTMLButtonElement).click();
    await settle(fixture);
    await load([auditEntry()]);
    expect($('[data-testid="audit-error"]')).toBeNull();
    expect($$('[data-testid="audit-row"]')).toHaveLength(1);
  });

  it('shows a different empty text when there are no filters', async () => {
    await load([]);
    expect($('[data-testid="audit-empty"]')?.textContent).toContain('No hay correcciones registradas');
  });

  it('pages in memory with the shared pager', async () => {
    const many = Array.from({ length: 25 }, (_, i) => auditEntry({ id: i + 1 }));
    await load(many);
    expect($$('[data-testid="audit-row"]')).toHaveLength(20);
    ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect($$('[data-testid="audit-row"]')).toHaveLength(5);
    expect($('[data-testid="pager-range"]')?.textContent).toContain('21–25 de 25');
  });

  it('loads further pages of 100 until everything is loaded', async () => {
    audit().flush(pageOf(Array.from({ length: 100 }, (_, i) => auditEntry({ id: i + 1 })), 250));
    await settle(fixture);
    const second = audit();
    expect(second.request.params.get('page')).toBe('1');
    second.flush(pageOf(Array.from({ length: 100 }, (_, i) => auditEntry({ id: i + 101 })), 250, 1));
    await settle(fixture);
    const third = audit();
    expect(third.request.params.get('page')).toBe('2');
    third.flush(pageOf(Array.from({ length: 50 }, (_, i) => auditEntry({ id: i + 201 })), 250, 2));
    await settle(fixture);
    expect($('[data-testid="audit-note"]')).toBeNull();
    expect($('[data-testid="pager-range"]')?.textContent).toContain('de 250');
  });

  it('stops at 1000 entries and says how many are shown', async () => {
    for (let p = 0; p < 10; p++) {
      audit().flush(pageOf(Array.from({ length: 100 }, (_, i) => auditEntry({ id: p * 100 + i + 1 })), 1200, p));
      await settle(fixture);
    }
    expect($('[data-testid="audit-note"]')?.textContent).toContain('Mostrando las 1000 correcciones más recientes');
  });
});
