import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RemoveItemDialog } from './remove-item-dialog';
import { openAccount } from './test-data';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('RemoveItemDialog', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<RemoveItemDialog>;
  let root: HTMLElement;

  function create(itemIndex: number): void {
    const account = openAccount();
    fixture = TestBed.createComponent(RemoveItemDialog);
    fixture.componentRef.setInput('account', account);
    fixture.componentRef.setInput('item', account.items[itemIndex]);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const button = () => $('[data-testid="confirm-remove"]') as HTMLButtonElement;
  const restock = () => $('[data-testid="remove-restock"]') as HTMLInputElement;
  function type(text: string): void {
    const textarea = $('[data-testid="remove-reason"]') as HTMLTextAreaElement;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('"Devolver al inventario" is checked when the item was not ready and unchecked when it was', () => {
    create(0);
    expect(restock().checked).toBe(true);
    fixture.destroy();
    create(1);
    expect(restock().checked).toBe(false);
  });

  it('the reason is required before the button enables', () => {
    create(0);
    expect(button().disabled).toBe(true);
    type('   ');
    expect(button().disabled).toBe(true);
    type('Error de digitación');
    expect(button().disabled).toBe(false);
  });

  it('sends the account version, the restock choice and the trimmed reason, and emits done', async () => {
    create(0);
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    restock().click();
    fixture.detectChanges();
    type('  Error  ');
    button().click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/items/900/remove');
    expect(req.request.body).toEqual({ expectedVersion: 7, restock: false, reason: 'Error' });
    req.flush({ ok: true });
    await settle();
    expect(done).toHaveBeenCalledOnce();
  });

  it('a 409 shows the message, emits stale and keeps the dialog usable', async () => {
    create(0);
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    type('Error');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/items/900/remove').flush({ detail: 'La cuenta cambió' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="remove-error"]')?.textContent).toContain('La cuenta cambió');
    expect(stale).toHaveBeenCalledOnce();
    expect(button().disabled).toBe(false);
  });
});
