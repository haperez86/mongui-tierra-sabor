import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { vi } from 'vitest';
import { AlertsService } from '../../core/alerts/alerts.service';
import { storeTestSession } from '../../core/auth/testing';
import { AccountDetail } from './accounts.model';
import { ACCOUNTS_URL, ITEMS_URL } from './accounts.service';
import { AccountPage } from './account-page';

const DETAIL: AccountDetail = {
  id: 5, ticketNumber: 12, table: { id: 3, number: 4 }, status: 'OPEN', waiterId: 1, waiterName: 'Laura Gómez',
  openedAt: '2026-12-02T18:00:00Z', version: 2, total: 25000,
  commands: [{
    id: 9, sequence: 1, sentAt: '2026-12-02T18:05:00Z',
    items: [
      { id: 22, product: 'Papas fritas', quantity: 1, unitPrice: 7000, note: 'sin sal', status: 'READY' },
      { id: 23, product: 'Trucha', quantity: 2, unitPrice: 9000, note: null, status: 'IN_PREPARATION' },
    ],
  }],
};
const URL = `${ACCOUNTS_URL}/5`;

describe('AccountPage', () => {
  const refresh = vi.fn(() => Promise.resolve());
  let fixture: ComponentFixture<AccountPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  /** The kitchen ticket asks for the business name once the account renders; answer it with the default. */
  const answerIdentity = () => {
    for (const r of http.match((q) => q.url === '/api/v1/restaurant-profile/identity')) r.flush({ name: 'Monguí Tierra y Sabor', hasLogo: false });
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    answerIdentity();
  };
  const $ = (s: string) => root.querySelector<HTMLElement>(s);

  async function create(detail: AccountDetail = DETAIL): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AlertsService, useValue: { refresh, readyCount: signal(0) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountPage);
    fixture.componentRef.setInput('id', '5');
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(URL).flush(detail);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => localStorage.clear());

  it('leaves the account for the list when its table is released, and ignores other tables', async () => {
    await create();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const realtime = TestBed.inject(RealtimeService);

    realtime.publishTableReleased({ tableId: 9, table: 8, accountId: 77, waiterId: 1 });
    await settle();
    http.expectOne(URL).flush(DETAIL); // another account: the page just reloads
    await settle();
    expect(navigate).not.toHaveBeenCalled();

    realtime.publishTableReleased({ tableId: 3, table: 4, accountId: 5, waiterId: 1 });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/cuentas']);
    http.match(URL).forEach((r) => r.flush(DETAIL));
  });

  it('shows the account, its commands, dishes with state, observation and total', async () => {
    await create();
    expect(root.textContent).toContain('Mesa 4');
    expect(root.textContent).toContain('Comanda 1');
    const items = root.querySelectorAll('[data-testid="account-item"]');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Papas fritas ×1');
    expect(items[0].textContent).toContain('Observación: sin sal');
    expect(items[0].textContent).toContain('Listo');
    expect(items[1].textContent).toContain('En preparación');
    expect($('[data-testid="account-total"]')?.textContent).toMatch(/25\.000/);
  });

  it('offers "Entregado" only on READY dishes and patches READY → DELIVERED', async () => {
    await create();
    expect(root.querySelectorAll('[data-testid="deliver"]')).toHaveLength(1);
    $('[data-testid="deliver"]')?.click();
    const req = http.expectOne(`${ITEMS_URL}/22/status`);
    expect(req.request.body).toEqual({ from: 'READY', to: 'DELIVERED' });
    req.flush({ id: 22, status: 'DELIVERED' });
    await settle();
    http.expectOne(URL).flush({ ...DETAIL, commands: [{ ...DETAIL.commands[0], items: [{ ...DETAIL.commands[0].items[0], status: 'DELIVERED' }, DETAIL.commands[0].items[1]] }] });
    await settle();
    expect(refresh).toHaveBeenCalled();
    expect(root.querySelectorAll('[data-testid="deliver"]')).toHaveLength(0);
  });

  it('asks for confirmation before requesting the close, then posts request-close', async () => {
    await create();
    $('[data-testid="request-close"]')?.click();
    await settle();
    http.expectNone(`${URL}/request-close`);
    $('[data-testid="confirm-close"]')?.click();
    const req = http.expectOne(`${URL}/request-close`);
    expect(req.request.method).toBe('POST');
    req.flush({});
    await settle();
    http.expectOne(URL).flush({ ...DETAIL, status: 'PAYMENT_REQUESTED' });
    await settle();
    expect($('[data-testid="account-status"]')?.textContent).toContain('Cierre solicitado');
    expect($('[data-testid="add-items"]')).toBeNull();
    expect($('[data-testid="reopen"]')).not.toBeNull();
  });

  it('reopens an account with a requested close', async () => {
    await create({ ...DETAIL, status: 'PAYMENT_REQUESTED' });
    $('[data-testid="reopen"]')?.click();
    http.expectOne(`${URL}/reopen`).flush({});
    await settle();
    http.expectOne(URL).flush(DETAIL);
    await settle();
    expect($('[data-testid="add-items"]')).not.toBeNull();
  });

  it('shows the server message when an action is refused', async () => {
    await create();
    $('[data-testid="deliver"]')?.click();
    http.expectOne(`${ITEMS_URL}/22/status`).flush({ detail: 'Solo el mesero responsable.', code: 'NOT_RESPONSIBLE' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect($('[data-testid="action-error"]')?.textContent).toContain('Solo el mesero responsable');
  });

  it('opens the order dialog from "Agregar platos"', async () => {
    await create();
    expect($('app-order-dialog')).toBeNull();
    $('[data-testid="add-items"]')?.click();
    await settle();
    expect($('app-order-dialog')).not.toBeNull();
    // The dialog loads the menu on its own.
    http.expectOne('/api/v1/products').flush([]);
  });

  it('says there are no commands yet', async () => {
    await create({ ...DETAIL, commands: [], total: 0 });
    expect($('[data-testid="no-commands"]')).not.toBeNull();
  });

  describe('kitchen ticket (E9-2)', () => {
    const ticket = () => $('app-command-ticket') as HTMLElement;
    const inTicket = (s: string) => ticket().querySelector(s);

    it('renders one hidden ticket per command with number, table, ticket, time, dishes, quantities and notes', async () => {
      await create();
      expect(inTicket('[data-testid="ticket-title"]')?.textContent).toContain('COMANDA 1');
      expect(inTicket('[data-testid="ticket-table"]')?.textContent).toContain('MESA 4');
      expect(inTicket('[data-testid="ticket-ticket"]')?.textContent).toContain('Ticket 12');
      // 18:05 UTC is 13:05 in Bogota
      expect(inTicket('[data-testid="ticket-when"]')?.textContent).toMatch(/13:05/);
      const items = ticket().querySelectorAll('[data-testid="ticket-item"]');
      expect(items).toHaveLength(2);
      expect(items[0].textContent).toContain('1 x');
      expect(items[0].textContent).toContain('Papas fritas');
      expect(items[0].querySelector('[data-testid="ticket-note"]')?.textContent).toContain('OBS: sin sal');
      expect(items[1].textContent).toContain('2 x');
      expect(items[1].textContent).toContain('Trucha');
      expect(items[1].querySelector('[data-testid="ticket-note"]')).toBeNull();
      expect(ticket().classList.contains('active')).toBe(false);
    });

    it('prints the business name and no price, amount or payment data', async () => {
      await create();
      expect(inTicket('[data-testid="ticket-brand"]')?.textContent).toBe('MONGUÍ TIERRA Y SABOR');
      const content = ticket().textContent ?? '';
      expect(content).not.toMatch(/\$|COP|TOTAL|Valor|Efectivo|Cambio|Referencia|\d\.\d{3}/i);
    });

    it('does not print cancelled dishes', async () => {
      const items = [...DETAIL.commands[0].items, { id: 24, product: 'Sopa', quantity: 1, unitPrice: 5000, note: null, status: 'CANCELLED' as const }];
      await create({ ...DETAIL, commands: [{ ...DETAIL.commands[0], items }] });
      expect(ticket().textContent).not.toContain('Sopa');
      expect(ticket().querySelectorAll('[data-testid="ticket-item"]')).toHaveLength(2);
    });

    it('"Imprimir comanda" activates that ticket and opens the print dialog; afterprint clears it', async () => {
      await create();
      let activeWhenPrinting = false;
      const print = vi.spyOn(window, 'print').mockImplementation(() => {
        activeWhenPrinting = ticket().classList.contains('active');
      });
      $('[data-testid="print-command"]')?.click();
      expect(print).toHaveBeenCalledTimes(1);
      expect(activeWhenPrinting).toBe(true);
      window.dispatchEvent(new Event('afterprint'));
      await settle();
      expect(ticket().classList.contains('active')).toBe(false);
      print.mockRestore();
    });

    it('prints from a closed account too, and the screen content is marked no-print', async () => {
      await create({ ...DETAIL, status: 'CLOSED' });
      expect($('.no-print [data-testid="print-command"]')).not.toBeNull();
    });
  });

  describe('cancel a dish (H-01)', () => {
    const ALL: AccountDetail = {
      ...DETAIL,
      commands: [{
        ...DETAIL.commands[0],
        items: [
          { id: 21, product: 'Sopa', quantity: 1, unitPrice: 5000, note: null, status: 'PENDING' },
          { id: 23, product: 'Trucha', quantity: 2, unitPrice: 9000, note: null, status: 'IN_PREPARATION' },
          { id: 22, product: 'Papas fritas', quantity: 1, unitPrice: 7000, note: null, status: 'READY' },
          { id: 24, product: 'Jugo', quantity: 1, unitPrice: 3000, note: null, status: 'DELIVERED' },
          { id: 25, product: 'Arroz', quantity: 1, unitPrice: 2000, note: null, status: 'CANCELLED' },
        ],
      }],
    };
    const cancelFor = (name: string) =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-testid="account-item"]'))
        .find((li) => li.textContent?.includes(name))?.querySelector('[data-testid="cancel-item"]') ?? null;
    const visibleFor = () =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-testid="account-item"]'))
        .filter((li) => li.querySelector('[data-testid="cancel-item"]')).map((li) => li.querySelector('b')?.textContent);

    it('the responsible waiter can cancel only PENDING dishes', async () => {
      storeTestSession('WAITER');
      await create(ALL);
      expect(visibleFor()).toEqual(['Sopa ×1']);
    });

    it('the waiter does not see it on an account that is not theirs', async () => {
      storeTestSession('WAITER');
      await create({ ...ALL, waiterId: 99 });
      expect(visibleFor()).toEqual([]);
    });

    it('the administrator can cancel PENDING, IN_PREPARATION and READY dishes', async () => {
      storeTestSession('ADMIN');
      await create(ALL);
      expect(visibleFor()).toEqual(['Sopa ×1', 'Trucha ×2', 'Papas fritas ×1']);
    });

    it.each(['PAYMENT_REQUESTED', 'CLOSED'] as const)('is not offered when the account is %s', async (status) => {
      storeTestSession('ADMIN');
      await create({ ...ALL, status });
      expect(visibleFor()).toEqual([]);
    });

    it.each(['CASHIER', 'KITCHEN'] as const)('is not offered to the %s', async (role) => {
      storeTestSession(role);
      await create(ALL);
      expect(visibleFor()).toEqual([]);
    });

    it('names the dish and table, and sends nothing until confirmed; "Volver" does nothing', async () => {
      storeTestSession('WAITER');
      await create(ALL);
      (cancelFor('Sopa') as HTMLElement).click();
      await settle();
      expect($('[data-testid="cancel-item-summary"]')?.textContent).toContain('Sopa ×1');
      expect($('[data-testid="cancel-item-summary"]')?.textContent).toContain('Mesa 4');
      http.expectNone(`${ITEMS_URL}/21/cancel`);
      $('[data-testid="dismiss-cancel-item"]')?.click();
      await settle();
      expect($('[data-testid="confirm-cancel-item"]')).toBeNull();
      http.expectNone(`${ITEMS_URL}/21/cancel`);
    });

    it('confirms with one POST even on a double click, then refreshes the dish state and total', async () => {
      storeTestSession('WAITER');
      await create(ALL);
      (cancelFor('Sopa') as HTMLElement).click();
      await settle();
      const confirm = $('[data-testid="confirm-cancel-item"]') as HTMLButtonElement;
      confirm.click();
      confirm.click();
      const req = http.expectOne(`${ITEMS_URL}/21/cancel`);
      expect(req.request.method).toBe('POST');
      req.flush({ id: 21, status: 'CANCELLED', accountVersion: 3 });
      await settle();
      const cancelled = { ...ALL.commands[0].items[0], status: 'CANCELLED' as const };
      http.expectOne(URL).flush({ ...ALL, total: 20000, version: 3, commands: [{ ...ALL.commands[0], items: [cancelled, ...ALL.commands[0].items.slice(1)] }] });
      await settle();
      expect(refresh).toHaveBeenCalled();
      expect($('[data-testid="confirm-cancel-item"]')).toBeNull();
      expect(root.querySelectorAll('[data-testid="item-status"]')[0].textContent).toContain('Cancelado');
      expect($('[data-testid="account-total"]')?.textContent).toMatch(/20\.000/);
      expect(visibleFor()).toEqual([]);
    });

    it('explains REQUIRES_APPROVAL and keeps the dialog open', async () => {
      storeTestSession('WAITER');
      await create(ALL);
      (cancelFor('Sopa') as HTMLElement).click();
      await settle();
      $('[data-testid="confirm-cancel-item"]')?.click();
      http.expectOne(`${ITEMS_URL}/21/cancel`).flush({ detail: 'x', code: 'REQUIRES_APPROVAL' }, { status: 409, statusText: 'Conflict' });
      await settle();
      expect($('[data-testid="cancel-item-error"]')?.textContent).toContain('solo un administrador');
      expect($('[data-testid="confirm-cancel-item"]')).not.toBeNull();
      expect(($('[data-testid="confirm-cancel-item"]') as HTMLButtonElement).disabled).toBe(false);
    });

    it('shows the server message on another refusal and keeps the dialog open', async () => {
      storeTestSession('ADMIN');
      await create(ALL);
      (cancelFor('Trucha') as HTMLElement).click();
      await settle();
      $('[data-testid="confirm-cancel-item"]')?.click();
      http.expectOne(`${ITEMS_URL}/23/cancel`).flush({ detail: 'La cuenta no está abierta.', code: 'ACCOUNT_NOT_OPEN' }, { status: 409, statusText: 'Conflict' });
      await settle();
      expect($('[data-testid="cancel-item-error"]')?.textContent).toContain('La cuenta no está abierta.');
      expect($('[data-testid="confirm-cancel-item"]')).not.toBeNull();
    });

    it('shows a network error and keeps the dialog open', async () => {
      storeTestSession('WAITER');
      await create(ALL);
      (cancelFor('Sopa') as HTMLElement).click();
      await settle();
      $('[data-testid="confirm-cancel-item"]')?.click();
      http.expectOne(`${ITEMS_URL}/21/cancel`).error(new ProgressEvent('error'));
      await settle();
      expect($('[data-testid="cancel-item-error"]')?.textContent).toContain('No se pudo conectar');
      expect($('[data-testid="confirm-cancel-item"]')).not.toBeNull();
    });
  });

  describe('as the administrator (supervision only)', () => {
    const readyAndOpen: AccountDetail = DETAIL;

    it('shows the responsible waiter and the state, but offers no waiter action', async () => {
      storeTestSession('ADMIN');
      await create(readyAndOpen);
      expect($('[data-testid="account-waiter"]')?.textContent).toContain('Laura Gómez');
      expect($('[data-testid="account-status"]')?.textContent).toContain('Abierta');
      expect(root.querySelectorAll('[data-testid="account-item"]')).toHaveLength(2);
      for (const id of ['add-items', 'deliver', 'request-close', 'reopen']) {
        expect(root.querySelector('[data-testid="' + id + '"]'), id + ' is not offered').toBeNull();
      }
    });

    it('does not offer reopen on an account with the close requested', async () => {
      storeTestSession('ADMIN');
      await create({ ...DETAIL, status: 'PAYMENT_REQUESTED' });
      expect($('[data-testid="account-status"]')?.textContent).toContain('Cierre solicitado');
      expect($('[data-testid="reopen"]')).toBeNull();
    });
  });
});
