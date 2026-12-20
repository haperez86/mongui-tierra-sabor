import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { VoidAccountDialog } from './void-account-dialog';
import { paidAccount } from './test-data';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('VoidAccountDialog', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<VoidAccountDialog>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const button = () => $('[data-testid="confirm-void-account"]') as HTMLButtonElement;
  function type(text: string): void {
    const textarea = $('[data-testid="void-account-reason"]') as HTMLTextAreaElement;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VoidAccountDialog);
    fixture.componentRef.setInput('account', paidAccount());
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('"Reponer stock" starts unchecked and the reason needs at least 10 characters', () => {
    expect(($('[data-testid="void-account-restock"]') as HTMLInputElement).checked).toBe(false);
    expect(button().disabled).toBe(true);
    type('corto');
    expect(button().disabled).toBe(true);
    expect($('[data-testid="void-account-reason-field-error"]')).not.toBeNull();
    expect($('[data-testid="void-account-reason-counter"]')?.textContent).toContain('5/200');
    type('Cobro duplicado');
    expect(button().disabled).toBe(false);
  });

  it('describes the impact, labels the confirm button and focuses Cancelar', async () => {
    expect($('[data-testid="void-account-impact"]')?.textContent).toContain('El pago dejará de contar en caja e informes');
    expect(button().textContent?.trim()).toBe('Anular cuenta cobrada');
    await settle();
    fixture.detectChanges();
    await settle();
    expect(document.activeElement).toBe($('[data-testid="cancel-void-account"]'));
  });

  it('shows the before/after summary', () => {
    const text = $('[data-testid="void-account-summary"]')?.textContent ?? '';
    expect(text).toContain('Antes');
    expect(text).toContain('Después');
    expect(text).toContain('Ticket');
    expect(text).toContain('45.000');
    expect(text).toContain('Anulada');
    expect(text).toContain('Anulado');
    expect(text).toContain('Efectivo');
  });

  it('sends version, restock and trimmed reason, and emits done', async () => {
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    ($('[data-testid="void-account-restock"]') as HTMLInputElement).click();
    type('  Cobro duplicado  ');
    button().click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/accounts/60/void');
    expect(req.request.body).toEqual({ expectedVersion: 4, restock: true, reason: 'Cobro duplicado' });
    req.flush({});
    await settle();
    expect(done).toHaveBeenCalledOnce();
  });

  it('a double click sends a single request and shows the loading state', async () => {
    type('Cobro duplicado');
    const el = button();
    el.click();
    el.click();
    fixture.detectChanges();
    expect(el.disabled).toBe(true);
    expect(el.getAttribute('aria-busy')).toBe('true');
    await settle();
    const requests = http.match((r) => r.url === '/api/v1/corrections/accounts/60/void');
    expect(requests).toHaveLength(1);
    requests[0].flush({});
    await settle();
  });

  it('a 409 shows the explanation inline, toasts it and emits stale', async () => {
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    type('Cobro duplicado');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/accounts/60/void').flush({ detail: 'La caja ya está cerrada' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="void-account-error"]')?.textContent).toContain('La caja ya está cerrada');
    expect(TestBed.inject(ToastService).toasts().some((t) => t.kind === 'error')).toBe(true);
    expect(stale).toHaveBeenCalledOnce();
  });

  it('never enables for a blocked account', () => {
    fixture.componentRef.setInput('account', paidAccount({ voidable: false, blockedReason: 'Caja cerrada' }));
    fixture.detectChanges();
    type('Cobro duplicado');
    expect(button().disabled).toBe(true);
  });
});
