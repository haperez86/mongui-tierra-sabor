import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuditPage } from './audit-page';
import { auditEntry } from './test-data';

const settle = async (fixture: ComponentFixture<unknown>) => {
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }
};

describe('AuditPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AuditPage>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const $$ = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const audit = () => http.expectOne((r) => r.url === '/api/v1/corrections/audit');

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuditPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle(fixture);
  });
  afterEach(() => http.verify());

  it('lists the entries and expands before/after as a comparison table', async () => {
    const req = audit();
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.has('kind')).toBe(false);
    req.flush({ content: [auditEntry()], page: 0, size: 20, totalElements: 1 });
    await settle(fixture);
    expect($$('[data-testid="audit-row"]')).toHaveLength(1);
    expect($('[data-testid="audit-row"]')?.textContent).toContain('Admin');
    expect($('[data-testid="audit-row"]')?.textContent).toContain('Producto quitado');
    expect($('[data-testid="audit-row"]')?.textContent).toContain('Error de digitación');
    expect($('[data-testid="audit-detail"]')).toBeNull();
    ($('[data-testid="audit-toggle"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const row = $('[data-testid="audit-detail-row"]');
    expect(row?.textContent).toContain('Estado');
    expect(row?.textContent).toContain('Pendiente');
    expect(row?.textContent).toContain('Cancelado');
    expect(row?.classList.contains('changed')).toBe(true);
    expect($('[data-testid="audit-detail"]')?.textContent).not.toContain('{');
    expect($('[data-testid="audit-row"]')?.textContent).toContain('Plato #900');
  });

  it('the kind filter reloads from the first page with that kind', async () => {
    audit().flush({ content: [], page: 0, size: 20, totalElements: 0 });
    await settle(fixture);
    const select = $('[data-testid="audit-kind"]') as HTMLSelectElement;
    select.value = 'DATA_RESET';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
    const req = audit();
    expect(req.request.params.get('kind')).toBe('DATA_RESET');
    expect(req.request.params.get('page')).toBe('0');
    req.flush({ content: [], page: 0, size: 20, totalElements: 0 });
    await settle(fixture);
    expect($('[data-testid="audit-empty"]')).not.toBeNull();
  });

  it('paginates with the total count', async () => {
    audit().flush({ content: [auditEntry()], page: 0, size: 20, totalElements: 45 });
    await settle(fixture);
    expect($('[data-testid="audit-page"]')?.textContent).toContain('Página 1 de 3');
    expect(($('[data-testid="audit-prev"]') as HTMLButtonElement).disabled).toBe(true);
    ($('[data-testid="audit-next"]') as HTMLButtonElement).click();
    await settle(fixture);
    const req = audit();
    expect(req.request.params.get('page')).toBe('1');
    req.flush({ content: [auditEntry({ id: 2 })], page: 1, size: 20, totalElements: 45 });
    await settle(fixture);
    expect($('[data-testid="audit-page"]')?.textContent).toContain('Página 2 de 3');
  });
});
