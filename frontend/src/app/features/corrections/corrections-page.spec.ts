import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '../../core/notifications/toast.service';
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
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => `${t.kind}:${t.message}`);

  function create(): void {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CorrectionsPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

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

  function typeReason(testId: string, text: string): void {
    const textarea = $(`[data-testid="${testId}"]`) as HTMLTextAreaElement;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  describe('loaded', () => {
    beforeEach(async () => {
      create();
      await settle(fixture);
      await flushLists();
    });

    it('shows the four corrections with their rows; only occupied tables are offered; there is no data reset', () => {
      expect($$('[data-testid="occupied-table"]')).toHaveLength(1);
      expect($$('[data-testid="open-item"]')).toHaveLength(2);
      expect($$('[data-testid="paid-account"]')).toHaveLength(2);
      expect($$('[data-testid="cash-session"]')).toHaveLength(2);
      expect($('[data-testid="open-reset"]')).toBeNull();
      expect($('[data-testid="danger-zone"]')).toBeNull();
      expect($$('section.card')).toHaveLength(4);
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

    it('each correction has a description and an explicit impact', () => {
      expect($('[data-testid="impact-void-account"]')?.textContent).toContain('El pago dejará de contar en caja e informes');
      expect($('[data-testid="impact-remove"]')?.textContent).toContain('El plato queda cancelado y el total de la cuenta baja');
      expect($('[data-testid="impact-void-cash"]')?.textContent).toContain('podrás abrir una nueva');
      expect($('[data-testid="desc-release"]')).not.toBeNull();
    });

    it('lists use the responsive data-table with data-labels', () => {
      expect($$('table.data-table').length).toBeGreaterThanOrEqual(4);
      expect($$('[data-testid="paid-account"] td[data-label]').length).toBeGreaterThan(0);
    });

    it('opens the existing release dialog for an occupied table', () => {
      ($('[data-testid="release-table"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect($('app-release-table-dialog')).not.toBeNull();
    });

    it('a successful item removal closes the dialog, toasts and reloads the lists', async () => {
      ($$('[data-testid="remove-item"]')[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect($('app-remove-item-dialog')).not.toBeNull();
      typeReason('remove-reason', 'Error de digitación');
      ($('[data-testid="confirm-remove"]') as HTMLButtonElement).click();
      await settle(fixture);
      http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/corrections/items/900/remove').flush({});
      await settle(fixture);
      await flushEmptyReload();
      expect($('app-remove-item-dialog')).toBeNull();
      expect(toasts()).toContain('success:Producto quitado de la cuenta. El total se actualizó.');
    });

    it('a correction event from the live channel reloads every list', async () => {
      TestBed.inject(RealtimeService).publishCorrection('account.voided');
      await settle(fixture);
      await flushEmptyReload();
      expect($('[data-testid="no-open"]')).not.toBeNull();
    });

    it('opens the void dialogs', () => {
      ($$('[data-testid="void-account"]')[0] as HTMLButtonElement).click();
      ($$('[data-testid="void-cash"]')[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect($('app-void-account-dialog')).not.toBeNull();
      expect($('app-void-cash-dialog')).not.toBeNull();
    });
  });

  describe('long lists', () => {
    it('shows 10 paid accounts and 10 cash sessions per page and moves through them', async () => {
      create();
      await settle(fixture);
      http.expectOne('/api/v1/tables').flush([]);
      http.expectOne((r) => r.url === '/api/v1/corrections/open-accounts').flush([]);
      const paid = http.expectOne((r) => r.url === '/api/v1/corrections/paid-accounts');
      const cash = http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions');
      // The server's maximum, so that pagination reaches older records.
      expect(paid.request.params.get('limit')).toBe('200');
      expect(cash.request.params.get('limit')).toBe('200');
      paid.flush(Array.from({ length: 23 }, (_, i) => paidAccount({ accountId: 100 + i, ticketNumber: 100 + i })));
      cash.flush(Array.from({ length: 12 }, (_, i) => cashSession({ id: i + 1 })));
      await settle(fixture);
      expect($$('[data-testid="paid-account"]')).toHaveLength(10);
      expect($$('[data-testid="cash-session"]')).toHaveLength(10);
      const section = $('[data-testid="paid-section"]')!;
      expect(section.querySelector('[data-testid="pager-range"]')?.textContent?.trim()).toBe('Mostrando 1–10 de 23');
      (section.querySelector('[data-testid="pager-next"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect($$('[data-testid="paid-account"]')[0].textContent).toContain('Ticket #110');
      // Paging one list does not move another.
      expect($$('[data-testid="cash-session"]')[0].textContent).toContain('Caja #1');
    });
  });

  describe('states', () => {
    it('shows "Cargando…" with aria-busy before the first answer', () => {
      create();
      expect($('[data-testid="open-loading"]')?.textContent).toContain('Cargando');
      expect($('[data-testid="open-loading"]')?.getAttribute('aria-busy')).toBe('true');
      expect($('[data-testid="no-open"]')).toBeNull();
      http.expectOne('/api/v1/tables');
      http.expectOne((r) => r.url === '/api/v1/corrections/open-accounts');
      http.expectOne((r) => r.url === '/api/v1/corrections/paid-accounts');
      http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions');
    });

    it('a failed load shows an alert with Reintentar (not an empty list) and retry reloads', async () => {
      create();
      await settle(fixture);
      http.expectOne('/api/v1/tables').flush([]);
      http.expectOne((r) => r.url === '/api/v1/corrections/open-accounts').flush({}, { status: 500, statusText: 'Server Error' });
      http.expectOne((r) => r.url === '/api/v1/corrections/paid-accounts').flush([]);
      http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions').flush([]);
      await settle(fixture);
      expect($('[data-testid="open-error"]')?.getAttribute('role')).toBe('alert');
      expect($('[data-testid="no-open"]')).toBeNull();
      ($('[data-testid="open-retry"]') as HTMLButtonElement).click();
      await settle(fixture);
      http.expectOne((r) => r.url === '/api/v1/corrections/open-accounts').flush([openAccount()]);
      await settle(fixture);
      expect($('[data-testid="open-error"]')).toBeNull();
      expect($$('[data-testid="open-item"]')).toHaveLength(2);
      expect($('[data-testid="no-occupied"]')).not.toBeNull();
    });
  });
});
