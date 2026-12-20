import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../core/notifications/toast.service';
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

  it('the confirm button stays disabled until the trimmed reason has at least 10 characters', () => {
    create(0);
    expect(button().disabled).toBe(true);
    type('   ');
    expect(button().disabled).toBe(true);
    type('  corto   ');
    expect(button().disabled).toBe(true);
    type('123456789');
    expect(button().disabled).toBe(true);
    type('1234567890');
    expect(button().disabled).toBe(false);
  });

  it('shows the live counter and the inline error once touched and too short', () => {
    create(0);
    expect($('[data-testid="remove-reason-counter"]')?.textContent).toContain('0/200');
    expect($('[data-testid="remove-reason-field-error"]')).toBeNull();
    type('abc');
    expect($('[data-testid="remove-reason-counter"]')?.textContent).toContain('3/200');
    const error = $('[data-testid="remove-reason-field-error"]');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(($('[data-testid="remove-reason"]') as HTMLTextAreaElement).getAttribute('aria-invalid')).toBe('true');
    expect(($('[data-testid="remove-reason"]') as HTMLTextAreaElement).getAttribute('aria-describedby')).toContain(error?.id ?? 'x');
    type('una razón suficiente');
    expect($('[data-testid="remove-reason-field-error"]')).toBeNull();
  });

  it('puts the initial focus on Cancelar', async () => {
    create(0);
    await settle();
    fixture.detectChanges();
    await settle();
    const cancel = $('[data-testid="cancel-remove"]') as HTMLButtonElement;
    expect(cancel.textContent?.trim()).toBe('Cancelar');
    expect(document.activeElement).toBe(cancel);
  });

  it('shows the before/after summary built from the row data', () => {
    create(0);
    const text = $('[data-testid="remove-summary"]')?.textContent ?? '';
    expect(text).toContain('Antes');
    expect(text).toContain('Después');
    expect(text).toContain('Bandeja paisa');
    expect(text).toContain('Cancelado');
    expect(text).toContain('Pendiente');
    // total before $30.000, after $0 (the account only had this line worth 30000)
    expect(text).toContain('30.000');
    expect($('[data-testid="remove-impact"]')?.textContent).toContain('El plato queda cancelado');
    expect(button().textContent?.trim()).toBe('Quitar producto');
  });

  it('sends the account version, the restock choice and the trimmed reason, and emits done', async () => {
    create(0);
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    restock().click();
    fixture.detectChanges();
    type('  Error de digitación  ');
    button().click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/items/900/remove');
    expect(req.request.body).toEqual({ expectedVersion: 7, restock: false, reason: 'Error de digitación' });
    req.flush({ ok: true });
    await settle();
    expect(done).toHaveBeenCalledOnce();
  });

  it('is busy while processing: loading label, aria-busy and a double click sends one request', async () => {
    create(0);
    type('Error de digitación');
    const el = button();
    el.click();
    el.click();
    fixture.detectChanges();
    expect(el.disabled).toBe(true);
    expect(el.getAttribute('aria-busy')).toBe('true');
    expect(el.textContent).toContain('Quitando');
    await settle();
    const requests = http.match((r) => r.url === '/api/v1/corrections/items/900/remove');
    expect(requests).toHaveLength(1);
    requests[0].flush({});
    await settle();
  });

  it('a 409 shows the message inline, toasts it, emits stale and keeps the dialog usable', async () => {
    create(0);
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    type('Error de digitación');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/items/900/remove').flush({ detail: 'La cuenta cambió' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="remove-error"]')?.textContent).toContain('La cuenta cambió');
    expect(TestBed.inject(ToastService).toasts().some((t) => t.kind === 'error' && t.message === 'La cuenta cambió')).toBe(true);
    expect(stale).toHaveBeenCalledOnce();
    expect(button().disabled).toBe(false);
  });
});
