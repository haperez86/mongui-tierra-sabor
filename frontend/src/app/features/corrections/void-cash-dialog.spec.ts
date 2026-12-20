import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { VoidCashDialog } from './void-cash-dialog';
import { cashSession } from './test-data';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('VoidCashDialog', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<VoidCashDialog>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const button = () => $('[data-testid="confirm-void-cash"]') as HTMLButtonElement;
  function type(text: string): void {
    const textarea = $('[data-testid="void-cash-reason"]') as HTMLTextAreaElement;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VoidCashDialog);
    fixture.componentRef.setInput('session', cashSession());
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('requires a reason of at least 10 characters', () => {
    expect(button().disabled).toBe(true);
    type('corto');
    expect(button().disabled).toBe(true);
    type('Abierta por error');
    expect(button().disabled).toBe(false);
  });

  it('shows impact, summary and the specific confirm label; Cancelar has the focus', async () => {
    expect($('[data-testid="void-cash-impact"]')?.textContent).toContain('podrás abrir una nueva');
    const text = $('[data-testid="void-cash-summary"]')?.textContent ?? '';
    expect(text).toContain('Abierta');
    expect(text).toContain('Anulada');
    expect(text).toContain('100.000');
    expect(button().textContent?.trim()).toBe('Anular caja');
    await settle();
    fixture.detectChanges();
    await settle();
    expect(document.activeElement).toBe($('[data-testid="cancel-void-cash"]'));
  });

  it('sends version and reason, and emits done', async () => {
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    type('Abierta por error');
    button().click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/cash-sessions/3/void');
    expect(req.request.body).toEqual({ expectedVersion: 2, reason: 'Abierta por error' });
    req.flush({});
    await settle();
    expect(done).toHaveBeenCalledOnce();
  });

  it('a double click sends a single request', async () => {
    type('Abierta por error');
    button().click();
    button().click();
    await settle();
    const requests = http.match((r) => r.url === '/api/v1/corrections/cash-sessions/3/void');
    expect(requests).toHaveLength(1);
    requests[0].flush({});
    await settle();
  });

  it('a 409 shows the message inline, toasts it and emits stale', async () => {
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    type('Abierta por error');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions/3/void').flush({ detail: 'La caja tiene pagos activos' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="void-cash-error"]')?.textContent).toContain('La caja tiene pagos activos');
    expect(TestBed.inject(ToastService).toasts().some((t) => t.kind === 'error')).toBe(true);
    expect(stale).toHaveBeenCalledOnce();
  });
});
