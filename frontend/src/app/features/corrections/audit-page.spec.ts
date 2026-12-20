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

const pageOf = (content: AuditEntry[], totalElements = content.length, page = 0, size = 20) => ({ content, page, size, totalElements });

describe('AuditPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AuditPage>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const $$ = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const audit = (): TestRequest => http.expectOne((r) => r.url === '/api/v1/corrections/audit');
  const USERS = [
    { id: 7, username: 'laura', fullName: 'Laura Gómez', role: 'ADMIN', active: true },
    { id: 3, username: 'ana', fullName: 'Ana Ruiz', role: 'ADMIN', active: true },
  ];
  const usersReq = () => http.expectOne((r) => r.url === '/api/v1/users');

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
    usersReq().flush(USERS);
    await settle(fixture);
  });
  afterEach(() => http.verify());

  it('loads one page of 20 and lists the entries with Colombia time', async () => {
    const req = audit();
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    for (const key of ['kind', 'from', 'to', 'actorId']) expect(req.request.params.has(key)).toBe(false);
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
    expect($('[data-testid="audit-note"]')).toBeNull();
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

  it('the user select lists the users API and sends actorId', async () => {
    await load([]);
    const options = Array.from(($('[data-testid="audit-user"]') as HTMLSelectElement).options).map((o) => [o.value, o.textContent?.trim()]);
    expect(options).toEqual([['', 'Todos'], ['3', 'Ana Ruiz'], ['7', 'Laura Gómez']]);
    await choose('audit-user', '7');
    const req = audit();
    expect(req.request.params.get('actorId')).toBe('7');
    req.flush(pageOf([auditEntry({ id: 2, actorName: 'Laura Gómez' })]));
    await settle(fixture);
    expect($('[data-testid="audit-row"]')?.textContent).toContain('Laura Gómez');
  });

  it('dates go to the server as typed, with from and to', async () => {
    await load([]);
    await choose('audit-from', '2026-12-19', 'input');
    let req = audit();
    expect(req.request.params.get('from')).toBe('2026-12-19');
    expect(req.request.params.has('to')).toBe(false);
    req.flush(pageOf([]));
    await settle(fixture);
    await choose('audit-to', '2026-12-20', 'input');
    req = audit();
    expect(req.request.params.get('from')).toBe('2026-12-19');
    expect(req.request.params.get('to')).toBe('2026-12-20');
    req.flush(pageOf([]));
    await settle(fixture);
  });

  it('from after to shows an inline error and sends no request', async () => {
    await load([]);
    await choose('audit-from', '2026-12-20', 'input');
    audit().flush(pageOf([]));
    await settle(fixture);
    await choose('audit-to', '2026-12-10', 'input');
    http.expectNone((r) => r.url === '/api/v1/corrections/audit');
    const err = $('.field-error');
    expect(err?.getAttribute('role')).toBe('alert');
    expect(err?.textContent).toContain('no puede ser posterior');
    await choose('audit-to', '2026-12-21', 'input');
    audit().flush(pageOf([]));
    await settle(fixture);
    expect($('.field-error')).toBeNull();
  });

  it('works with only "Todos" when the users request fails', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuditPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle(fixture);
    usersReq().flush('boom', { status: 500, statusText: 'Server Error' });
    await settle(fixture);
    await load([auditEntry()]);
    expect(Array.from(($('[data-testid="audit-user"]') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['']);
    expect($$('[data-testid="audit-row"]')).toHaveLength(1);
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
    await choose('audit-user', '7');
    audit().flush(pageOf([]));
    await settle(fixture);
    await choose('audit-from', '2026-12-01', 'input');
    audit().flush(pageOf([]));
    await settle(fixture);
    expect(toggle.textContent).toContain('2 activos');
    ($('[data-testid="audit-clear"]') as HTMLButtonElement).click();
    await settle(fixture);
    const cleared = audit();
    for (const key of ['kind', 'from', 'to', 'actorId']) expect(cleared.request.params.has(key)).toBe(false);
    cleared.flush(pageOf([]));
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

  it('the pager asks the server for the next page with the same filters and keeps rows while loading', async () => {
    await load([]);
    await choose('audit-kind', 'ACCOUNT_VOIDED');
    audit().flush(pageOf(Array.from({ length: 20 }, (_, i) => auditEntry({ id: i + 1 })), 25));
    await settle(fixture);
    expect($$('[data-testid="audit-row"]')).toHaveLength(20);
    expect($('[data-testid="pager-range"]')?.textContent).toContain('1–20 de 25');
    ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
    await settle(fixture);
    const next = audit();
    expect(next.request.params.get('page')).toBe('1');
    expect(next.request.params.get('kind')).toBe('ACCOUNT_VOIDED');
    expect($$('[data-testid="audit-row"]')).toHaveLength(20);
    expect($('[data-testid="audit-loading"]')).toBeNull();
    next.flush(pageOf(Array.from({ length: 5 }, (_, i) => auditEntry({ id: i + 21 })), 25, 1));
    await settle(fixture);
    expect($$('[data-testid="audit-row"]')).toHaveLength(5);
    expect($('[data-testid="pager-range"]')?.textContent).toContain('21–25 de 25');
  });

  it('changing a filter or the page size goes back to page 0 and never asks for more than 100', async () => {
    await load(Array.from({ length: 20 }, (_, i) => auditEntry({ id: i + 1 })), 80);
    ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
    await settle(fixture);
    audit().flush(pageOf([auditEntry({ id: 99 })], 80, 1));
    await settle(fixture);
    await choose('audit-kind', 'DATA_RESET');
    const filtered = audit();
    expect(filtered.request.params.get('page')).toBe('0');
    filtered.flush(pageOf(Array.from({ length: 20 }, (_, i) => auditEntry({ id: i + 1 })), 80));
    await settle(fixture);
    ($('[data-testid="pager-next"]') as HTMLButtonElement).click();
    await settle(fixture);
    audit().flush(pageOf([auditEntry({ id: 98 })], 80, 1));
    await settle(fixture);
    await choose('pager-size', '50');
    const sized = audit();
    expect(sized.request.params.get('page')).toBe('0');
    expect(sized.request.params.get('size')).toBe('50');
    expect(Number(sized.request.params.get('size'))).toBeLessThanOrEqual(100);
    sized.flush(pageOf([], 80, 0, 50));
    await settle(fixture);
  });
});
