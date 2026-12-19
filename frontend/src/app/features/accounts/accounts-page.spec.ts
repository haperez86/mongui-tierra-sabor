import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { storeTestSession } from '../../core/auth/testing';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { Account } from './accounts.model';
import { ACCOUNTS_URL } from './accounts.service';
import { AccountsPage } from './accounts-page';

let current: () => void = () => undefined;
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  current();
};
const ACCOUNT: Account = {
  id: 5, ticketNumber: 12, tableId: 3, tableNumber: 4, status: 'OPEN', waiterId: 1, waiterName: 'Laura Gómez',
  openedAt: '2026-12-02T18:00:00Z', version: 2, total: 25000,
};

describe('AccountsPage', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());
  let root: HTMLElement;
  let fixture: ComponentFixture<AccountsPage>;
  let http: HttpTestingController;

  async function create(): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountsPage);
    root = fixture.nativeElement;
    current = () => fixture.detectChanges();
    fixture.detectChanges();
    await settle();
  }
  const $ = (s: string) => root.querySelector<HTMLElement>(s);

  it('lists the accounts with table, ticket, state and total, linking to the detail', async () => {
    await create();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT, { ...ACCOUNT, id: 6, tableNumber: 7, status: 'PAYMENT_REQUESTED' }]);
    await settle();
    const rows = root.querySelectorAll('[data-testid="account-row"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Mesa 4');
    expect(rows[0].textContent).toContain('Ticket 12');
    expect(rows[0].textContent).toContain('Abierta');
    expect(rows[0].textContent).toMatch(/25\.000/);
    expect(rows[0].getAttribute('href')).toBe('/cuentas/5');
    expect(rows[1].textContent).toContain('Cierre solicitado');
  });

  it('drops a released table without a manual reload, and reloads when the channel reconnects', async () => {
    await create();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT]);
    await settle();
    const realtime = TestBed.inject(RealtimeService);

    realtime.publishTableReleased({ tableId: 3, table: 4, accountId: 5, waiterId: 1 });
    await settle();
    http.expectOne(ACCOUNTS_URL).flush([]);
    await settle();
    expect($('[data-testid="accounts-empty"]')).not.toBeNull();

    realtime.publishConnected(); // first connection: no reload
    realtime.publishConnected();
    await settle();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT]);
    await settle();
    expect(root.querySelectorAll('[data-testid="account-row"]')).toHaveLength(1);
  });

  it('says so when the waiter has no open accounts', async () => {
    await create();
    http.expectOne(ACCOUNTS_URL).flush([]);
    await settle();
    expect($('[data-testid="accounts-empty"]')).not.toBeNull();
  });

  it('shows an error and can retry', async () => {
    await create();
    http.expectOne(ACCOUNTS_URL).flush({ detail: 'Fallo' }, { status: 500, statusText: 'Server Error' });
    await settle();
    expect($('[data-testid="accounts-error"]')?.textContent).toContain('Fallo');
    $('[data-testid="refresh"]')?.click();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT]);
    await settle();
    expect(root.querySelectorAll('[data-testid="account-row"]')).toHaveLength(1);
  });

  it('for the administrator: supervision wording, the responsible waiter and no waiter-only empty message', async () => {
    storeTestSession('ADMIN');
    await create();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT]);
    await settle();
    expect($('.eyebrow')?.textContent).toContain('Supervisión');
    expect($('[data-testid="account-waiter"]')?.textContent).toContain('Laura Gómez');
  });

  it('for the administrator an empty list is not "abre una desde Mesas"', async () => {
    storeTestSession('ADMIN');
    await create();
    http.expectOne(ACCOUNTS_URL).flush([]);
    await settle();
    expect($('[data-testid="accounts-empty"]')?.textContent).not.toContain('Abre una desde Mesas');
  });

  it('for the waiter the responsible waiter is not repeated on every row', async () => {
    storeTestSession('WAITER');
    await create();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT]);
    await settle();
    expect($('[data-testid="account-waiter"]')).toBeNull();
  });

  it('paginates a long list (20 per page by default, 10/20/50), showing "Mostrando X–Y de N"', async () => {
    await create();
    http.expectOne(ACCOUNTS_URL).flush(Array.from({ length: 45 }, (_, i) => ({ ...ACCOUNT, id: 100 + i, tableNumber: i + 1 })));
    await settle();
    expect(root.querySelectorAll('[data-testid="account-row"]')).toHaveLength(20);
    expect($('[data-testid="pager-range"]')?.textContent?.trim()).toBe('Mostrando 1–20 de 45');
    $('[data-testid="pager-next"]')!.click();
    fixture.detectChanges();
    $('[data-testid="pager-next"]')!.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('[data-testid="account-row"]')).toHaveLength(5);
    expect($('[data-testid="pager-range"]')?.textContent?.trim()).toBe('Mostrando 41–45 de 45');
    expect(($('[data-testid="pager-next"]') as HTMLButtonElement).disabled).toBe(true);
    const select = $('[data-testid="pager-size"]') as HTMLSelectElement;
    select.value = '10';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(root.querySelectorAll('[data-testid="account-row"]')).toHaveLength(10);
    expect($('[data-testid="pager-range"]')?.textContent?.trim()).toBe('Mostrando 1–10 de 45');
  });

  it('a short list shows no pager', async () => {
    await create();
    http.expectOne(ACCOUNTS_URL).flush([ACCOUNT]);
    await settle();
    expect($('[data-testid="pager"]')).toBeNull();
  });
});
