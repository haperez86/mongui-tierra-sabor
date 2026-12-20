import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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

  it('requires a reason', () => {
    expect(button().disabled).toBe(true);
    type('Abierta por error');
    expect(button().disabled).toBe(false);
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

  it('a 409 shows the message and emits stale', async () => {
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    type('x');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions/3/void').flush({ detail: 'La caja tiene pagos activos' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="void-cash-error"]')?.textContent).toContain('La caja tiene pagos activos');
    expect(stale).toHaveBeenCalledOnce();
  });
});
