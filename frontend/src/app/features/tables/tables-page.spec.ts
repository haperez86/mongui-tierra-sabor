import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ACCOUNTS_URL } from '../accounts/accounts.service';
import { Role } from '../../core/auth/role';
import { storeTestSession } from '../../core/auth/testing';
import { CAPACITY_INVALID, NUMBER_INVALID } from './table-form';
import { DiningTable, Resolved, TableAccess } from './tables.model';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { TABLES_URL } from './tables.service';
import { TablesPage } from './tables-page';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const T2: DiningTable = { id: 2, number: 2, capacity: 4, active: true, status: 'FREE' };
const T1: DiningTable = { id: 1, number: 1, capacity: 2, active: true, status: 'FREE' };
const OFF: DiningTable = { id: 3, number: 3, capacity: 6, active: false, status: 'INACTIVE' };

const ACCESS: TableAccess = {
  id: 2,
  number: 2,
  capacity: 4,
  active: true,
  qr: 'MONGUI:MESA:2:abcdefghijklmnopqrstuv',
  pin: '4821',
  pinLocked: false,
  pinLockedUntil: null,
};

describe('TablesPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<TablesPage>;
  let root: HTMLElement;

  async function create(role: Role, tables: DiningTable[] = [T2, T1, OFF]): Promise<void> {
    storeTestSession(role);
    fixture = TestBed.createComponent(TablesPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === TABLES_URL).flush(tables);
    await settle();
    await fixture.whenStable();
  }

  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function type(selector: string, value: string): Promise<void> {
    const input = $(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  /** `httpResource.reload()` issues its request from an effect: flush it before expecting the GET. */
  async function reloaded(tables: DiningTable[]): Promise<void> {
    fixture.detectChanges();
    await settle(); // whenStable() would wait for the very request we are about to flush
    http.expectOne((r) => r.method === 'GET' && r.url === TABLES_URL).flush(tables);
    await settle();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function click(selector: string): Promise<void> {
    ($(selector) as HTMLElement).click();
    await settle();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('by profile', () => {
    it('the administrator sees every table sorted by number, with management controls and no identify panel', async () => {
      await create('ADMIN');

      expect(all('[data-testid="table-number"]').map((e) => e.textContent?.trim())).toEqual(['Mesa 1', 'Mesa 2', 'Mesa 3']);
      expect(all('[data-testid="table-status"]').map((e) => e.textContent?.trim())).toEqual(['Libre', 'Libre', 'Inactiva']);
      expect($('[data-testid="new-table"]')).not.toBeNull();
      expect($('[data-testid="open-qr-sheet"]')).not.toBeNull();
      expect(all('[data-testid="table-access"]').length).toBe(2); // inactive tables have no QR to show
      expect($('[data-testid="identify-submit"]')).toBeNull();
    });

    it('the waiter identifies tables and cannot manage them', async () => {
      await create('WAITER', [T1, T2]);

      expect($('[data-testid="identify-submit"]')).not.toBeNull();
      expect($('[data-testid="new-table"]')).toBeNull();
      expect($('[data-testid="edit-table"]')).toBeNull();
      expect($('[data-testid="toggle-table"]')).toBeNull();
    });

    it('the cashier only reads the tables', async () => {
      await create('CASHIER', [T1, T2]);

      expect(all('[data-testid="table-row"]').length).toBe(2);
      expect($('[data-testid="identify-submit"]')).toBeNull();
      expect($('[data-testid="new-table"]')).toBeNull();
    });
  });

  describe('create and edit (administrator)', () => {
    it('validates number and capacity before sending anything', async () => {
      await create('ADMIN');
      await click('[data-testid="new-table"]');
      await type('#tf-number', '0');
      await type('#tf-capacity', '');
      await click('[data-testid="save-table"]');

      expect(text('[data-testid="error-number"]')).toBe(NUMBER_INVALID);
      expect(text('[data-testid="error-capacity"]')).toBe(CAPACITY_INVALID);
      http.expectNone((r) => r.method === 'POST');
    });

    it('creates a table and reloads the list', async () => {
      await create('ADMIN');
      await click('[data-testid="new-table"]');
      await type('#tf-number', '7');
      await type('#tf-capacity', '5');
      await click('[data-testid="save-table"]');

      const post = http.expectOne((r) => r.method === 'POST' && r.url === TABLES_URL);
      expect(post.request.body).toEqual({ number: 7, capacity: 5 });
      post.flush({ id: 9, number: 7, capacity: 5, active: true, status: 'FREE' }, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded([T1, T2]);
      expect($('[role="dialog"]')).toBeNull();
    });

    it('shows a taken number on the number field', async () => {
      await create('ADMIN');
      await click('[data-testid="new-table"]');
      await type('#tf-number', '2');
      await type('#tf-capacity', '4');
      await click('[data-testid="save-table"]');

      http
        .expectOne((r) => r.method === 'POST' && r.url === TABLES_URL)
        .flush({ status: 409, detail: 'Ya existe una mesa activa con ese número.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="error-number"]')).toBe('Ya existe una mesa activa con ese número.');
    });

    it('editing only changes the capacity: the number is read-only', async () => {
      await create('ADMIN');
      await click('[data-testid="edit-table"]');
      expect(($('#tf-number') as HTMLInputElement).readOnly).toBe(true);
      await type('#tf-capacity', '8');
      await click('[data-testid="save-table"]');

      const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === `${TABLES_URL}/1`);
      expect(patch.request.body).toEqual({ capacity: 8 });
      patch.flush({ ...T1, capacity: 8 });
      await settle();
      await reloaded([{ ...T1, capacity: 8 }]);
    });

    it('deactivating asks first, warning that the printed QR stops working, and sends nothing until confirmed', async () => {
      await create('ADMIN');
      await click('[data-testid="toggle-table"]');
      http.expectNone((r) => r.method === 'PATCH');
      expect(text('[data-testid="toggle-warning"]')).toContain('QR impreso dejará de funcionar');
      expect(text('[data-testid="toggle-warning"]')).toContain('El PIN no cambia');

      await click('[data-testid="cancel-toggle"]');
      http.expectNone((r) => r.method === 'PATCH');
      expect($('app-table-toggle-dialog')).toBeNull();

      await click('[data-testid="toggle-table"]');
      await click('[data-testid="confirm-toggle"]');
      const off = http.expectOne((r) => r.method === 'PATCH' && r.url === `${TABLES_URL}/1/active`);
      expect(off.request.body).toEqual({ active: false });
      off.flush({ ...T1, active: false, status: 'INACTIVE' });
      await settle();
      await reloaded([{ ...T1, active: false, status: 'INACTIVE' }, T2, OFF]);
      expect($('app-table-toggle-dialog')).toBeNull();
      expect($('app-table-access-dialog')).toBeNull();
    });

    it('activating warns about the new QR, sends the flag once and opens the current QR with a reprint notice', async () => {
      await create('ADMIN');
      all('[data-testid="toggle-table"]')[2].click();
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="toggle-warning"]')).toContain('QR nuevo');
      expect(text('[data-testid="toggle-warning"]')).toContain('reemplazar el anterior');

      await click('[data-testid="confirm-toggle"]');
      const on = http.expectOne((r) => r.method === 'PATCH' && r.url === `${TABLES_URL}/3/active`);
      expect(on.request.body).toEqual({ active: true });
      on.flush({ ...OFF, active: true, status: 'FREE' });
      await settle();
      await reloaded([T2, T1, { ...OFF, active: true, status: 'FREE' }]);
      fixture.detectChanges();

      http.expectOne((r) => r.method === 'GET' && r.url === `${TABLES_URL}/3/qr`).flush({ ...ACCESS, id: 3, number: 3 });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="reprint-notice"]')).toContain('QR nuevo');
      expect($('[data-testid="reprint-sheet"]')?.getAttribute('href')).toBe('/mesas/hoja-qr');
      expect(text('[data-testid="qr-content"]')).toContain('MONGUI:MESA:');
    });

    it('a 409 on reactivation stays inside the dialog with the server message', async () => {
      await create('ADMIN');
      all('[data-testid="toggle-table"]')[2].click();
      await settle();
      fixture.detectChanges();
      await click('[data-testid="confirm-toggle"]');
      http
        .expectOne((r) => r.method === 'PATCH' && r.url === `${TABLES_URL}/3/active`)
        .flush({ status: 409, detail: 'Ya existe una mesa activa con ese número.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="toggle-error"]')).toBe('Ya existe una mesa activa con ese número.');
      expect($('app-table-access-dialog')).toBeNull();
    });

    it('a table the list shows as occupied cannot be deactivated: the reason is visible and confirm is disabled', async () => {
      const busy: DiningTable = { ...T1, status: 'OCCUPIED' };
      await create('ADMIN', [T2, busy, OFF]);
      await click('[data-testid="toggle-table"]');
      expect(text('[data-testid="toggle-blocked"]')).toContain('cuenta activa (abierta o en proceso de cobro)');
      expect(($('[data-testid="confirm-toggle"]') as HTMLButtonElement).disabled).toBe(true);
      http.expectNone((r) => r.method === 'PATCH');
    });

    it('if the list is stale and the server rejects the deactivation, its reason is shown and nothing is reloaded as changed', async () => {
      await create('ADMIN');
      await click('[data-testid="toggle-table"]');
      await click('[data-testid="confirm-toggle"]');
      http
        .expectOne((r) => r.method === 'PATCH' && r.url === `${TABLES_URL}/1/active`)
        .flush(
          { status: 409, code: 'TABLE_HAS_OPEN_ACCOUNT', detail: 'No se puede desactivar la mesa: tiene una cuenta activa (abierta o en proceso de cobro). Cobra o cierra la cuenta primero.' },
          { status: 409, statusText: 'Conflict' },
        );
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="toggle-error"]')).toContain('cuenta activa (abierta o en proceso de cobro)');
      expect($('app-table-toggle-dialog')).not.toBeNull();
      expect(($('[data-testid="confirm-toggle"]') as HTMLButtonElement).disabled).toBe(false);
    });
  });

  describe('QR and PIN dialog (administrator)', () => {
    async function openAccess(): Promise<void> {
      await create('ADMIN');
      ($('[data-testid="table-access"]:not([aria-label*="mesa 1"])') as HTMLElement).click();
      await settle();
      fixture.detectChanges();
      http.expectOne((r) => r.method === 'GET' && r.url === `${TABLES_URL}/2/qr`).flush(ACCESS);
      await settle();
      fixture.detectChanges();
    }

    it('shows the QR content, the PIN and an SVG QR', async () => {
      await openAccess();

      expect(text('[data-testid="qr-content"]')).toBe(ACCESS.qr);
      expect(text('[data-testid="table-pin"]')).toBe('4821');
      expect($('app-table-access-dialog svg[role="img"]')?.getAttribute('aria-label')).toBe('QR de la mesa 2');
      expect($('[data-testid="pin-locked"]')).toBeNull();
    });

    it('regenerating the QR asks first, then posts, and the new content replaces the old one', async () => {
      await openAccess();
      await click('[data-testid="regenerate-qr"]');
      http.expectNone((r) => r.method === 'POST');
      expect(text('[data-testid="confirm-box"]')).toContain('El PIN no cambia');

      await click('[data-testid="confirm-regenerate"]');
      http
        .expectOne((r) => r.method === 'POST' && r.url === `${TABLES_URL}/2/qr/regenerate`)
        .flush({ ...ACCESS, qr: 'MONGUI:MESA:2:zzzzzzzzzzzzzzzzzzzzzz' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="qr-content"]')).toBe('MONGUI:MESA:2:zzzzzzzzzzzzzzzzzzzzzz');
      expect(text('[data-testid="table-pin"]')).toBe('4821');
    });

    it('regenerating the PIN keeps the QR; cancelling sends nothing', async () => {
      await openAccess();
      await click('[data-testid="regenerate-pin"]');
      expect(text('[data-testid="confirm-box"]')).toContain('El QR no cambia');
      await click('[data-testid="confirm-box"] .btn:not(.danger)');
      http.expectNone((r) => r.method === 'POST');

      await click('[data-testid="regenerate-pin"]');
      await click('[data-testid="confirm-regenerate"]');
      http
        .expectOne((r) => r.method === 'POST' && r.url === `${TABLES_URL}/2/pin/regenerate`)
        .flush({ ...ACCESS, pin: '1357' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="table-pin"]')).toBe('1357');
      expect(text('[data-testid="qr-content"]')).toBe(ACCESS.qr);
    });

    it('says when the PIN is locked', async () => {
      await create('ADMIN');
      ($('[data-testid="table-access"]:not([aria-label*="mesa 1"])') as HTMLElement).click();
      await settle();
      fixture.detectChanges();
      http
        .expectOne((r) => r.url === `${TABLES_URL}/2/qr`)
        .flush({ ...ACCESS, pinLocked: true, pinLockedUntil: new Date(Date.now() + 600_000).toISOString() });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="pin-locked"]')).toContain('bloqueado');
    });
  });

  describe('identify a table (waiter)', () => {
    const RESOLVED: Resolved = {
      table: T2,
      pass: { token: 'MP1.2.5.9999999999.sig', expiresAt: new Date(Date.now() + 4 * 3_600_000).toISOString() },
    };

    it('keeps the button disabled until the number and a 4-digit PIN are valid', async () => {
      await create('WAITER', [T1, T2]);
      const submit = () => ($('[data-testid="identify-submit"]') as HTMLButtonElement).disabled;

      expect(submit()).toBe(true);
      await type('[data-testid="identify-number"]', '2');
      await type('[data-testid="identify-pin"]', '48');
      fixture.detectChanges();
      expect(submit()).toBe(true);
      await type('[data-testid="identify-pin"]', '4821');
      fixture.detectChanges();
      expect(submit()).toBe(false);
    });

    it('identifies by number and PIN and shows the table with its pass expiry', async () => {
      await create('WAITER', [T1, T2]);
      await type('[data-testid="identify-number"]', '2');
      await type('[data-testid="identify-pin"]', '4821');
      await click('[data-testid="identify-submit"]');

      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${TABLES_URL}/resolve`);
      expect(post.request.body).toEqual({ number: 2, pin: '4821' });
      post.flush(RESOLVED);
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="current-table"]')).toContain('Mesa 2');
      expect(text('[data-testid="current-table"]')).toContain('Pase vigente hasta');

      await click('[data-testid="forget-table"]');
      expect($('[data-testid="current-table"]')).toBeNull();
    });

    it('identifies by QR content', async () => {
      await create('WAITER', [T1, T2]);
      await click('[data-testid="mode-qr"]');
      await type('[data-testid="identify-qr"]', ' MONGUI:MESA:2:abcdefghijklmnopqrstuv ');
      await click('[data-testid="identify-submit"]');

      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${TABLES_URL}/resolve`);
      expect(post.request.body).toEqual({ qr: 'MONGUI:MESA:2:abcdefghijklmnopqrstuv' });
      post.flush(RESOLVED);
    });

    it.each([
      [422, 'Número de mesa o PIN incorrectos.'],
      [429, 'Demasiados intentos. Intenta de nuevo en 15 minutos.'],
      [409, 'La mesa está inactiva.'],
    ])('shows the server message for a %i and clears the PIN, never keeping it on screen', async (status, detail) => {
      await create('WAITER', [T1, T2]);
      await type('[data-testid="identify-number"]', '2');
      await type('[data-testid="identify-pin"]', '0000');
      await click('[data-testid="identify-submit"]');

      http
        .expectOne((r) => r.method === 'POST' && r.url === `${TABLES_URL}/resolve`)
        .flush({ status, detail }, { status, statusText: 'x' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="identify-error"]')).toBe(detail);
      expect(($('[data-testid="identify-pin"]') as HTMLInputElement).value).toBe('');
      expect($('[data-testid="current-table"]')).toBeNull();
    });

    it('the PIN field is a password field, so it is not shown over the shoulder', async () => {
      await create('WAITER', [T1]);
      expect(($('[data-testid="identify-pin"]') as HTMLInputElement).type).toBe('password');
    });

    describe('open account', () => {
      let navigate: ReturnType<typeof vi.spyOn>;

      async function identified(): Promise<void> {
        navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        await create('WAITER', [T1, T2]);
        await type('[data-testid="identify-number"]', '2');
        await type('[data-testid="identify-pin"]', '4821');
        await click('[data-testid="identify-submit"]');
        http.expectOne((r) => r.method === 'POST' && r.url === `${TABLES_URL}/resolve`).flush(RESOLVED);
        await settle();
        fixture.detectChanges();
      }

      it('opens the account of the identified table and goes to it', async () => {
        await identified();
        await click('[data-testid="open-account"]');
        const post = http.expectOne((r) => r.method === 'POST' && r.url === ACCOUNTS_URL);
        expect(post.request.body).toEqual({ tableId: 2 });
        post.flush({ id: 5, tableId: 2 }, { status: 201, statusText: 'Created' });
        await settle();
        expect(navigate).toHaveBeenCalledWith(['/cuentas', 5]);
      });

      it('if the table already has an account of mine, goes to it instead of failing', async () => {
        await identified();
        await click('[data-testid="open-account"]');
        http.expectOne((r) => r.method === 'POST' && r.url === ACCOUNTS_URL)
          .flush({ detail: 'La mesa ya está ocupada.', code: 'TABLE_OCCUPIED' }, { status: 409, statusText: 'Conflict' });
        await settle();
        http.expectOne((r) => r.method === 'GET' && r.url === ACCOUNTS_URL).flush([{ id: 8, tableId: 2 }]);
        await settle();
        expect(navigate).toHaveBeenCalledWith(['/cuentas', 8]);
      });

      it('if the account belongs to another waiter, shows the server message', async () => {
        await identified();
        await click('[data-testid="open-account"]');
        http.expectOne((r) => r.method === 'POST' && r.url === ACCOUNTS_URL)
          .flush({ detail: 'La mesa ya está ocupada.', code: 'TABLE_OCCUPIED' }, { status: 409, statusText: 'Conflict' });
        await settle();
        http.expectOne((r) => r.method === 'GET' && r.url === ACCOUNTS_URL).flush([]);
        await settle();
        fixture.detectChanges();
        expect(text('[data-testid="open-account-error"]')).toBe('La mesa ya está ocupada.');
        expect(navigate).not.toHaveBeenCalled();
      });

      it('shows the message of an inactive table', async () => {
        await identified();
        await click('[data-testid="open-account"]');
        http.expectOne((r) => r.method === 'POST' && r.url === ACCOUNTS_URL)
          .flush({ detail: 'La mesa está inactiva.', code: 'TABLE_INACTIVE' }, { status: 409, statusText: 'Conflict' });
        await settle();
        fixture.detectChanges();
        expect(text('[data-testid="open-account-error"]')).toBe('La mesa está inactiva.');
      });
    });
  });

  describe('release table (administrator and cashier)', () => {
    const account = (hasOrders: boolean, version = 3) => ({
      waiter: { id: 4, name: 'Laura Gómez' },
      id: 50,
      version,
      ticketNumber: 17,
      hasOrders,
    });
    const busy = (hasOrders: boolean, version = 3): DiningTable => ({ ...T1, status: 'OCCUPIED', account: account(hasOrders, version) });
    const RELEASE = `${TABLES_URL}/1/release`;
    const RELEASED = {
      accountId: 50,
      ticketNumber: 17,
      tableId: 1,
      tableNumber: 1,
      status: 'CANCELLED',
      forced: false,
      cancelledItems: 0,
      deliveredUnpaidItems: 0,
      deliveredUnpaidTotal: 0,
    };

    it.each(['ADMIN', 'CASHIER'] as const)('%s sees the button only on occupied tables', async (role) => {
      await create(role, [busy(false), T2]);
      expect(all('[data-testid="release-table"]').length).toBe(1);
    });

    it('the waiter never sees the button', async () => {
      await create('WAITER', [busy(false), T2]);
      expect($('[data-testid="release-table"]')).toBeNull();
    });

    it('shows the waiter, the ticket and that there are no orders, and frees the table with the account version', async () => {
      await create('CASHIER', [busy(false, 5), T2]);
      await click('[data-testid="release-table"]');

      expect(text('[data-testid="release-waiter"]')).toBe('Laura Gómez');
      expect(text('[data-testid="release-ticket"]')).toBe('#17');
      expect(text('[data-testid="release-orders"]')).toBe('Sin pedidos');

      await click('[data-testid="confirm-release"]');
      const req = http.expectOne((r) => r.method === 'POST' && r.url === RELEASE);
      expect(req.request.body).toEqual({ expectedVersion: 5, force: false });
      req.flush(RELEASED);
      await settle();
      await reloaded([T1, T2]);

      expect($('app-release-table-dialog')).toBeNull();
      expect(all('[data-testid="table-status"]').map((e) => e.textContent?.trim())).toEqual(['Libre', 'Libre']);
    });

    it('a table with orders: the cashier cannot force it (confirm disabled, nothing sent)', async () => {
      await create('CASHIER', [busy(true), T2]);
      await click('[data-testid="release-table"]');

      expect(text('[data-testid="release-orders"]')).toBe('Tiene pedidos sin cobrar');
      expect(text('[data-testid="release-blocked"]')).toContain('Solo un administrador');
      expect($('[data-testid="release-force"]')).toBeNull();
      expect(($('[data-testid="confirm-release"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('a table with orders: the administrator must choose to force it and give a reason', async () => {
      await create('ADMIN', [busy(true), T2]);
      await click('[data-testid="release-table"]');

      expect(($('[data-testid="confirm-release"]') as HTMLButtonElement).disabled).toBe(true);
      expect($('[data-testid="release-reason"]')).toBeNull();

      await click('[data-testid="release-force"]');
      expect(text('[data-testid="release-warning"]')).toContain('no cobrados');
      expect(($('[data-testid="confirm-release"]') as HTMLButtonElement).disabled).toBe(true); // reason is mandatory
      expect(text('[data-testid="release-reason-error"]')).toContain('motivo');

      await type('[data-testid="release-reason"]', '   ');
      expect(($('[data-testid="confirm-release"]') as HTMLButtonElement).disabled).toBe(true);
      await type('[data-testid="release-reason"]', 'Se fueron sin pagar');
      expect(($('[data-testid="confirm-release"]') as HTMLButtonElement).disabled).toBe(false);

      await click('[data-testid="confirm-release"]');
      const req = http.expectOne((r) => r.method === 'POST' && r.url === RELEASE);
      expect(req.request.body).toEqual({ expectedVersion: 3, force: true, reason: 'Se fueron sin pagar' });
      req.flush({ ...RELEASED, forced: true, cancelledItems: 2, deliveredUnpaidItems: 1, deliveredUnpaidTotal: 12000 });
      await settle();
      await reloaded([T1, T2]);
      expect($('app-release-table-dialog')).toBeNull();
    });

    it('a 409 (the account changed) stays in the dialog with the server message and reloads the list', async () => {
      await create('ADMIN', [busy(false), T2]);
      await click('[data-testid="release-table"]');
      await click('[data-testid="confirm-release"]');
      http
        .expectOne((r) => r.method === 'POST' && r.url === RELEASE)
        .flush({ detail: 'La cuenta cambió mientras la revisabas. Actualiza e inténtalo de nuevo.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      await reloaded([busy(true, 4), T2]);

      expect(text('[data-testid="release-error"]')).toContain('La cuenta cambió');
      // The dialog follows the refreshed list: now it shows the orders that arrived.
      expect(text('[data-testid="release-orders"]')).toBe('Tiene pedidos sin cobrar');
    });

    it('the dialog closes by itself when the list shows the table free (released from another screen)', async () => {
      await create('ADMIN', [busy(false), T2]);
      await click('[data-testid="release-table"]');
      expect($('app-release-table-dialog')).not.toBeNull();

      TestBed.inject(RealtimeService).publishTableReleased({ tableId: 1, table: 1, accountId: 50, waiterId: 4 });
      await reloaded([T1, T2]);
      expect($('app-release-table-dialog')).toBeNull();
    });
  });

  describe('live updates', () => {
    it('reloads the list when a table is released and when the channel reconnects, not on creation', async () => {
      await create('CASHIER', [T1, T2]);
      const realtime = TestBed.inject(RealtimeService);

      realtime.publishTableReleased({ tableId: 9, table: 9, accountId: 1, waiterId: 2 });
      await reloaded([T1, T2]);

      realtime.publishConnected(); // first connection: nothing to reload
      fixture.detectChanges();
      await settle();
      http.expectNone((r) => r.url === TABLES_URL);
      realtime.publishConnected(); // a reconnection
      await reloaded([T1, T2]);
    });
  });

  describe('occupied tables', () => {
    it('shows "Ocupada" with the waiter name', async () => {
      const busy: DiningTable = { ...T1, status: 'OCCUPIED', account: { waiter: { id: 4, name: 'Laura Gómez' } } };
      await create('WAITER', [busy, T2]);
      expect(all('[data-testid="table-status"]').map((e) => e.textContent?.trim())).toEqual(['Ocupada', 'Libre']);
      expect(text('[data-testid="table-waiter"]')).toBe('Laura Gómez');
    });
  });
});

