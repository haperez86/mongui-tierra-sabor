import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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

  it('explains what is deleted and kept', () => {
    expect($('[data-testid="reset-warning"]')?.textContent).toContain('Se borran');
    expect($('[data-testid="reset-warning"]')?.textContent).toContain('Se conservan');
  });

  it('stays disabled until the exact word REINICIAR and a reason are given', () => {
    expect(button().disabled).toBe(true);
    fill('reset-reason', 'Cierre de pruebas');
    expect(button().disabled).toBe(true);
    fill('reset-confirmation', 'reiniciar');
    expect(button().disabled).toBe(true);
    fill('reset-confirmation', 'REINICIAR ');
    expect(button().disabled).toBe(true);
    fill('reset-confirmation', 'REINICIAR');
    expect(button().disabled).toBe(false);
    fill('reset-reason', '  ');
    expect(button().disabled).toBe(true);
  });

  it('posts the confirmation and reason and shows the backup file', async () => {
    const done = vi.fn();
    fixture.componentInstance.done.subscribe(done);
    fill('reset-reason', 'Cierre de pruebas');
    fill('reset-confirmation', 'REINICIAR');
    button().click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/reset');
    expect(req.request.body).toEqual({ confirmation: 'REINICIAR', reason: 'Cierre de pruebas' });
    req.flush({ backupFile: '/var/backups/mongui/mongui-20261220.dump', deleted: { account: 3 } });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="reset-backup"]')?.textContent).toContain('mongui-20261220.dump');
    expect(done).toHaveBeenCalledOnce();
  });

  it('shows the server error (open accounts exist) and stays open', async () => {
    fill('reset-reason', 'x');
    fill('reset-confirmation', 'REINICIAR');
    button().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/corrections/reset').flush({ detail: 'Hay cuentas abiertas' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="reset-error"]')?.textContent).toContain('Hay cuentas abiertas');
    expect($('[data-testid="reset-backup"]')).toBeNull();
  });
});
