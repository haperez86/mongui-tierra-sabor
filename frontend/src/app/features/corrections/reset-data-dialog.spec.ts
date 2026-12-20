import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { ResetDataDialog } from './reset-data-dialog';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ResetDataDialog', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ResetDataDialog>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const button = () => $('[data-testid="confirm-reset"]') as HTMLButtonElement;
  function fill(testId: string, text: string): void {
    const el = $(`[data-testid="${testId}"]`) as HTMLInputElement | HTMLTextAreaElement;
    el.value = text;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ResetDataDialog);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('explains what is deleted and what is kept as two lists', () => {
    expect($('[data-testid="reset-warning"]')?.textContent).toContain('Se borran');
    expect($('[data-testid="reset-deleted"] li')).not.toBeNull();
    expect($('[data-testid="reset-kept"]')?.textContent).toContain('Usuarios');
    expect($('[data-testid="reset-kept"]')?.textContent).toContain('Mesas');
  });

  it('stays disabled until the exact word REINICIAR and a reason of 10+ characters are given', () => {
    expect(button().disabled).toBe(true);
    fill('reset-reason', 'Cierre de pruebas');
    expect(button().disabled).toBe(true);
    fill('reset-confirmation', 'reiniciar');
    expect(button().disabled).toBe(true);
    fill('reset-confirmation', 'REINICIAR ');
    expect(button().disabled).toBe(true);
    fill('reset-confirmation', 'REINICIAR');
    expect(button().disabled).toBe(false);
    expect($('[data-testid="reset-confirmation-help"]')?.textContent).toContain('coincide');
    fill('reset-reason', 'corto');
    expect(button().disabled).toBe(true);
    fill('reset-reason', '          ');
    expect(button().disabled).toBe(true);
  });

  it('labels the confirmation input, links its help text and focuses Cancelar', async () => {
    const input = $('[data-testid="reset-confirmation"]') as HTMLInputElement;
    expect(root.querySelector(`label[for="${input.id}"]`)?.textContent).toContain('REINICIAR');
    expect(input.getAttribute('aria-describedby')).toBe('reset-confirmation-help');
    expect(button().textContent?.trim()).toBe('Reiniciar datos');
    await settle();
    fixture.detectChanges();
    await settle();
    expect(document.activeElement).toBe($('[data-testid="cancel-reset"]'));
  });

  it('posts the confirmation and reason once (double click) and shows the backup file', async () => {
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    fill('reset-reason', 'Cierre de pruebas');
    fill('reset-confirmation', 'REINICIAR');
    button().click();
    button().click();
    fixture.detectChanges();
    expect(button().getAttribute('aria-busy')).toBe('true');
    await settle();
    const requests = http.match((r) => r.method === 'POST' && r.url === '/api/v1/corrections/reset');
    expect(requests).toHaveLength(1);
    expect(requests[0].request.body).toEqual({ confirmation: 'REINICIAR', reason: 'Cierre de pruebas' });
    requests[0].flush({ backupFile: '/var/backups/mongui/mongui-20261220.dump', deleted: { account: 3 } });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="reset-backup"]')?.textContent).toContain('mongui-20261220.dump');
    expect(done).toHaveBeenCalledOnce();
  });

  it('shows the server error (open accounts exist) inline and as a toast, and stays open', async () => {
    fill('reset-reason', 'Cierre de pruebas');
    fill('reset-confirmation', 'REINICIAR');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/reset').flush({ detail: 'Hay cuentas abiertas' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="reset-error"]')?.textContent).toContain('Hay cuentas abiertas');
    expect(TestBed.inject(ToastService).toasts().some((t) => t.kind === 'error' && t.message === 'Hay cuentas abiertas')).toBe(true);
    expect($('[data-testid="reset-backup"]')).toBeNull();
  });
});
