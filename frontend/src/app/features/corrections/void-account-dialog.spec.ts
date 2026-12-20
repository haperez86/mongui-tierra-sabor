import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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

  it('"Reponer stock" starts unchecked and the reason is required', () => {
    expect(($('[data-testid="void-account-restock"]') as HTMLInputElement).checked).toBe(false);
    expect(button().disabled).toBe(true);
    type('Cobro duplicado');
    expect(button().disabled).toBe(false);
  });

  it('sends version, restock and reason, and emits done', async () => {
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    ($('[data-testid="void-account-restock"]') as HTMLInputElement).click();
    type('Cobro duplicado');
    button().click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/accounts/60/void');
    expect(req.request.body).toEqual({ expectedVersion: 4, restock: true, reason: 'Cobro duplicado' });
    req.flush({});
    await settle();
    expect(done).toHaveBeenCalledOnce();
  });

  it('a 409 shows the explanation and emits stale', async () => {
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    type('x');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/accounts/60/void').flush({ detail: 'La caja ya está cerrada' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="void-account-error"]')?.textContent).toContain('La caja ya está cerrada');
    expect(stale).toHaveBeenCalledOnce();
  });

  it('never enables for a blocked account', () => {
    fixture.componentRef.setInput('account', paidAccount({ voidable: false, blockedReason: 'Caja cerrada' }));
    fixture.detectChanges();
    type('x');
    expect(button().disabled).toBe(true);
  });
});
