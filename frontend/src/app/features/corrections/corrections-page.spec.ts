import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { DiningTable } from '../tables/tables.model';
import { CorrectionsPage } from './corrections-page';
import { cashSession, openAccount, paidAccount } from './test-data';

const settle = async (fixture: ComponentFixture<unknown>) => {
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }
};

const table: DiningTable = {
  id: 1, number: 4, capacity: 4, active: true, status: 'OCCUPIED',
  account: { waiter: { id: 4, name: 'Laura Gómez' }, id: 50, version: 7, ticketNumber: 17, hasOrders: false },
};

describe('CorrectionsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CorrectionsPage>;
  let root: HTMLElement;
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const $$ = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));

  async function flushLists(): Promise<void> {
    http.expectOne('/api/v1/tables').flush([table, { ...table, id: 2, number: 5, status: 'FREE', account: undefined }]);
    http.expectOne((r) => r.url === '/api/v1/corrections/open-accounts').flush([openAccount()]);
    http.expectOne((r) => r.url === '/api/v1/corrections/paid-accounts').flush([paidAccount(), paidAccount({ accountId: 61, ticketNumber: 22, voidable: false, blockedReason: 'La caja ya está cerrada' })]);
    http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions').flush([cashSession(), cashSession({ id: 4, voidable: false, blockedReason: 'Tiene pagos activos' })]);
    await settle(fixture);
  }

  async function flushEmptyReload(): Promise<void> {
    http.expectOne('/api/v1/tables').flush([]);
    http.expectOne((r) => r.url === '/api/v1/corrections/open-accounts').flush([]);
    http.expectOne((r) => r.url === '/api/v1/corrections/paid-accounts').flush([]);
    http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions').flush([]);
    await settle(fixture);
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CorrectionsPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle(fixture);
    await flushLists();
  });
  afterEach(() => http.verify());

  it('shows the five sections with their rows; only occupied tables are offered', () => {
    expect($$('[data-testid="occupied-table"]')).toHaveLength(1);
    expect($$('[data-testid="open-item"]')).toHaveLength(2);
    expect($$('[data-testid="paid-account"]')).toHaveLength(2);
    expect($$('[data-testid="cash-session"]')).toHaveLength(2);
    expect($('[data-testid="open-reset"]')).not.toBeNull();
    expect($('[data-testid="open-audit"]')).not.toBeNull();
  });

  it('shows blockedReason and disables the action when voidable is false', () => {
    const paid = $$('[data-testid="paid-account"]');
    expect((paid[0].querySelector('[data-testid="void-account"]') as HTMLButtonElement).disabled).toBe(false);
    expect((paid[1].querySelector('[data-testid="void-account"]') as HTMLButtonElement).disabled).toBe(true);
    expect(paid[1].textContent).toContain('La caja ya está cerrada');
    const cash = $$('[data-testid="cash-session"]');
    expect((cash[1].querySelector('[data-testid="void-cash"]') as HTMLButtonElement).disabled).toBe(true);
    expect(cash[1].textContent).toContain('Tiene pagos activos');
  });

  it('opens the existing release dialog for an occupied table', () => {
    ($('[data-testid="release-table"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect($('app-release-table-dialog')).not.toBeNull();
  });

  it('a successful item removal closes the dialog and reloads the lists', async () => {
    ($$('[data-testid="remove-item"]')[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect($('app-remove-item-dialog')).not.toBeNull();
    const textarea = $('[data-testid="remove-reason"]') as HTMLTextAreaElement;
    textarea.value = 'Error';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    ($('[data-testid="confirm-remove"]') as HTMLButtonElement).click();
    await settle(fixture);
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/items/900/remove').flush({});
    await settle(fixture);
    await flushEmptyReload();
    expect($('app-remove-item-dialog')).toBeNull();
  });

  it('a correction event from the live channel reloads every list', async () => {
    TestBed.inject(RealtimeService).publishCorrection('account.voided');
    await settle(fixture);
    await flushEmptyReload();
    expect($('[data-testid="no-open"]')).not.toBeNull();
  });

  it('opens the void and reset dialogs', () => {
    ($$('[data-testid="void-account"]')[0] as HTMLButtonElement).click();
    ($$('[data-testid="void-cash"]')[0] as HTMLButtonElement).click();
    ($('[data-testid="open-reset"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect($('app-void-account-dialog')).not.toBeNull();
    expect($('app-void-cash-dialog')).not.toBeNull();
    expect($('app-reset-data-dialog')).not.toBeNull();
  });
});
