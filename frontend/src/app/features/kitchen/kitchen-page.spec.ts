import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Connection } from '../../core/alerts/alerts.model';
import { KitchenPage } from './kitchen-page';
import { KitchenService } from './kitchen.service';
import { KitchenTicket } from './kitchen.model';

const NOW = Date.parse('2026-12-05T18:00:00Z');
const at = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function ticket(id: number, minutes: number, items: KitchenTicket['items']): KitchenTicket {
  return { commandId: id, sequence: 1, table: id, sentAt: at(minutes), items };
}

describe('KitchenPage', () => {
  const tickets = signal<readonly KitchenTicket[]>([]);
  const connection = signal<Connection>('online');
  const offset = signal(0);
  const loadError = signal(false);
  const loaded = signal(true);
  const change = vi.fn();
  const refresh = vi.fn();
  const start = vi.fn();
  const stop = vi.fn();
  let root: HTMLElement;

  async function create(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [{ provide: KitchenService, useValue: { tickets, connection, loadError, loaded, serverOffsetMs: offset, change, refresh, start, stop } }],
    });
    const fixture = TestBed.createComponent(KitchenPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const $ = (s: string) => root.querySelector<HTMLElement>(s);
  const $$ = (s: string) => [...root.querySelectorAll<HTMLElement>(s)];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
    tickets.set([]);
    connection.set('online');
    offset.set(0);
    loadError.set(false);
    loaded.set(true);
    vi.clearAllMocks();
    change.mockResolvedValue(undefined);
    refresh.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('opens the channel and loads the board with the screen, and closes it when left', async () => {
    await create();
    expect(start).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect(stop).toHaveBeenCalled();
  });

  it('shows an empty message when there is nothing on the board', async () => {
    await create();
    expect($('[data-testid="kitchen-empty"]')).not.toBeNull();
  });

  it('shows a loading message until the first load finishes', async () => {
    loaded.set(false);
    await create();
    expect($('[data-testid="kitchen-loading"]')?.textContent).toContain('Cargando');
    expect($('[data-testid="kitchen-empty"]')).toBeNull();
  });

  it('colors each ticket by age: normal under 10 min, warning 10 to 15, critical over 15', async () => {
    const item = [{ id: 1, product: 'Sopa', quantity: 1, note: null, status: 'PENDING' as const, readyAt: null }];
    tickets.set([ticket(1, 3, item), ticket(2, 12, [{ ...item[0], id: 2 }]), ticket(3, 16, [{ ...item[0], id: 3 }])]);
    await create();
    expect($$('[data-testid="ticket"]').map((t) => t.dataset['age'])).toEqual(['normal', 'warn', 'critical']);
    expect($$('[data-testid="ticket-timer"]')[1].textContent).toContain('12:00');
  });

  it('timers follow the server clock offset, not the device clock', async () => {
    offset.set(5 * 60_000); // the server is 5 min ahead of this device
    tickets.set([ticket(1, 6, [{ id: 1, product: 'Sopa', quantity: 1, note: null, status: 'PENDING', readyAt: null }])]);
    await create();
    expect($('[data-testid="ticket"]')?.dataset['age']).toBe('warn'); // 6 + 5 = 11 min
  });

  it('highlights the note, shows no price, and names the waiter alerted on a READY dish', async () => {
    tickets.set([
      ticket(1, 2, [
        { id: 1, product: 'Hamburguesa', quantity: 1, note: 'SIN CEBOLLA', status: 'PENDING', readyAt: null },
        { id: 2, product: 'Trucha', quantity: 2, note: null, status: 'READY', readyAt: at(1), alert: { status: 'RECEIVED', recipient: 'Laura Gómez' } },
      ]),
    ]);
    await create();
    expect($('[data-testid="ticket-note"]')?.textContent).toContain('OBS: SIN CEBOLLA');
    expect($('[data-testid="item-alert"]')?.textContent).toContain('enterado');
    expect($('[data-testid="item-alert"]')?.textContent).toContain('Laura Gómez');
    expect(root.textContent).not.toMatch(/\$|precio/i);
  });

  it('offers ONLY the next action: Iniciar preparación on pending, Marcar listo in preparation, nothing on READY', async () => {
    tickets.set([
      ticket(1, 2, [
        { id: 1, product: 'A', quantity: 1, note: null, status: 'PENDING', readyAt: null },
        { id: 2, product: 'B', quantity: 1, note: null, status: 'IN_PREPARATION', readyAt: null },
        { id: 3, product: 'C', quantity: 1, note: null, status: 'READY', readyAt: at(1) },
      ]),
    ]);
    await create();
    expect($$('[data-testid="advance"]').map((b) => b.textContent?.trim())).toEqual(['Iniciar preparación', 'Marcar listo']);
    $$('[data-testid="advance"]')[0].click();
    expect(change).toHaveBeenCalledWith(1, 'PENDING', 'IN_PREPARATION');
    $$('[data-testid="advance"]')[1].click();
    expect(change).toHaveBeenCalledWith(2, 'IN_PREPARATION', 'READY');
  });

  it('groups the dishes of a command in one column per state, with its table and command number', async () => {
    tickets.set([
      ticket(1, 2, [item(1, 'PENDING')]),
      ticket(2, 2, [item(2, 'READY', at(1))]),
    ]);
    await create();
    const inColumn = (s: string) => $$(`[data-testid="column-${s}"] [data-testid="ticket"]`).length;
    expect([inColumn('PENDING'), inColumn('IN_PREPARATION'), inColumn('READY')]).toEqual([1, 0, 1]);
    expect($('[data-testid="column-IN_PREPARATION"] [data-testid="column-empty"]')?.textContent).toContain('En preparación');
    expect($('[data-testid="column-PENDING"] .table-num')?.textContent).toBe('1');
  });

  it('on a phone one tab is active at a time and the tab picks the visible column', async () => {
    tickets.set([ticket(1, 2, [item(1, 'PENDING')]), ticket(2, 2, [item(2, 'READY', at(1))])]);
    await create();
    const active = () => $$('[role="tab"]').filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.dataset['testid']);
    expect(active()).toEqual(['tab-PENDING']);
    expect($('[data-testid="column-PENDING"]')?.classList.contains('active')).toBe(true);
    $('[data-testid="tab-READY"]')?.click();
    TestBed.tick();
    expect(active()).toEqual(['tab-READY']);
    expect($('[data-testid="column-READY"]')?.classList.contains('active')).toBe(true);
    expect($('[data-testid="column-PENDING"]')?.classList.contains('active')).toBe(false);
  });

  it('has no delivered column and no return button (the API has no backward transition)', async () => {
    tickets.set([ticket(1, 2, [item(1, 'IN_PREPARATION')])]);
    await create();
    expect($('[data-testid="column-DELIVERED"]')).toBeNull();
    expect($('[data-testid="toggle-closed"]')).toBeNull();
    expect($('[data-testid="revert"]')).toBeNull();
  });

  it('a failed change shows the message and reloads the board (stale click)', async () => {
    change.mockRejectedValue(new Error('boom'));
    tickets.set([ticket(1, 2, [{ id: 1, product: 'A', quantity: 1, note: null, status: 'PENDING', readyAt: null }])]);
    await create();
    refresh.mockClear();
    $('[data-testid="advance"]')?.click();
    await vi.waitFor(() => expect($('[data-testid="kitchen-error"]')).not.toBeNull());
    expect(refresh).toHaveBeenCalled();
  });

  const item = (id: number, status: 'PENDING' | 'IN_PREPARATION' | 'READY', readyAt: string | null = null) =>
    ({ id, product: `Plato ${id}`, quantity: 1, note: null, status, readyAt }) as const;

  it('a READY dish shows its time frozen at readyAt and never grows; the others keep counting', async () => {
    tickets.set([ticket(1, 10, [item(1, 'PENDING'), item(2, 'READY', at(4))])]); // sent 10 min ago, ready 6 min after the send
    await create();
    const timers = () => $$('[data-testid="item-timer"]').map((t) => t.textContent?.replace(/\s+/g, ' ').trim());
    expect(timers()).toEqual(['10:00', '06:00 · listo']);
    vi.advanceTimersByTime(65_000);
    TestBed.tick();
    expect(timers()).toEqual(['11:05', '06:00 · listo']); // pending +65 s, ready still 06:00
  });

  it('the command clock stops when every dish is ready (at the last one) and the ticket turns "done"', async () => {
    tickets.set([ticket(1, 20, [item(1, 'READY', at(12)), item(2, 'READY', at(9))])]);
    await create();
    expect($('[data-testid="ticket-timer"]')?.textContent).toContain('11:00'); // 20 − 9 min
    expect($('[data-testid="ticket"]')?.dataset['age']).toBe('done');
    vi.advanceTimersByTime(120_000);
    TestBed.tick();
    expect($('[data-testid="ticket-timer"]')?.textContent).toContain('11:00');
    expect($('[data-testid="ticket"]')?.dataset['age']).toBe('done');
  });

  it('while a command still has an unfinished dish its clock runs and keeps its age color', async () => {
    tickets.set([ticket(1, 12, [item(1, 'READY', at(5)), item(2, 'IN_PREPARATION')])]);
    await create();
    expect($('[data-testid="ticket"]')?.dataset['age']).toBe('warn');
    expect($('[data-testid="ticket-timer"]')?.textContent).toContain('12:00');
  });

  it('shows how many dishes each tab holds and updates them with the board', async () => {
    tickets.set([ticket(1, 2, [item(1, 'PENDING'), item(2, 'PENDING'), item(3, 'IN_PREPARATION'), item(4, 'READY', at(1))])]);
    await create();
    const counts = () => ['PENDING', 'IN_PREPARATION', 'READY'].map((f) => $(`[data-testid="count-${f}"]`)?.textContent?.trim());
    expect(counts()).toEqual(['2', '1', '1']);
    tickets.set([ticket(1, 2, [item(1, 'IN_PREPARATION'), item(2, 'PENDING'), item(3, 'IN_PREPARATION'), item(4, 'READY', at(1))])]);
    TestBed.tick();
    expect(counts()).toEqual(['1', '2', '1']);
  });

  it('a double tap sends one change, and the button waits while it is in flight', async () => {
    let finish: () => void = () => undefined;
    change.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    tickets.set([ticket(1, 2, [item(1, 'PENDING')])]);
    await create();
    const button = $('[data-testid="advance"]') as HTMLButtonElement;
    button.click();
    button.click();
    TestBed.tick();
    expect(change).toHaveBeenCalledTimes(1);
    expect(($('[data-testid="advance"]') as HTMLButtonElement).disabled).toBe(true);
    finish();
    await vi.waitFor(() => expect(($('[data-testid="advance"]') as HTMLButtonElement).disabled).toBe(false));
  });

  it('a rejected change leaves the dish as it was (nothing is simulated locally)', async () => {
    change.mockRejectedValue(new Error('boom'));
    tickets.set([ticket(1, 2, [item(1, 'PENDING')])]);
    await create();
    $('[data-testid="advance"]')?.click();
    await vi.waitFor(() => expect($('[data-testid="kitchen-error"]')).not.toBeNull());
    expect($('[data-testid="ticket-item"]')?.dataset['status']).toBe('PENDING');
  });

  it('a failed board load says so and offers Reintentar', async () => {
    loadError.set(true);
    await create();
    expect($('[data-testid="kitchen-load-error"]')).not.toBeNull();
    refresh.mockClear();
    $('[data-testid="kitchen-retry"]')?.click();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('rebuilds the board from the server every 30 s while the tab is visible', async () => {
    await create();
    refresh.mockClear();
    vi.advanceTimersByTime(30_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
