import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { storeTestSession } from '../auth/testing';
import { AlertSound } from './alert-sound';
import { CommandCompleteNotification, NOTIFICATIONS_URL, NotificationRow, READY_ITEMS_URL, ReadyItem, ReadyNotification, STREAM_URL } from './alerts.model';
import { RealtimeService } from '../realtime/realtime.service';
import { AlertsService, SSE_FETCH, reconnectDelay } from './alerts.service';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const encoder = new TextEncoder();

const NOTIFICATION: ReadyNotification = {
  id: 77,
  status: 'CREATED',
  eventSeq: 214,
  itemId: 22,
  commandId: 7,
  accountId: 1041,
  table: 4,
  product: 'Papas fritas',
  quantity: 1,
  note: 'sin sal',
  readyAt: '2026-12-02T18:09:40Z',
};
const READY: ReadyItem = {
  itemId: 22,
  commandId: 7,
  accountId: 1041,
  table: 4,
  product: 'Papas fritas',
  quantity: 1,
  note: 'sin sal',
  readyAt: '2026-12-02T18:09:40Z',
  notificationId: 77,
  notificationStatus: 'CREATED',
};

const COMPLETE: CommandCompleteNotification & { kind: 'COMMAND_COMPLETE' } = {
  kind: 'COMMAND_COMPLETE', id: 90, status: 'CREATED', eventSeq: 300, commandId: 7, accountId: 1041, table: 4, sequence: 2,
};
const completeEvent = (notificationId = 90) =>
  frame('command.complete', 300, { notificationId, commandId: 7, accountId: 1041, table: 4, sequence: 2 });

const frame = (event: string, id: number | null, data: unknown) =>
  `${id === null ? '' : `id:${id}\n`}event:${event}\ndata:${JSON.stringify(data)}\n\n`;
const readyEvent = (notificationId = 77, itemId = 22) =>
  frame('item.ready', 200 + notificationId, { notificationId, itemId, table: 4, product: 'Papas fritas', quantity: 1, note: 'sin sal', commandId: 7, accountId: 1041, readyAt: '2026-12-02T18:09:40Z' });

/** A controllable event stream: `push` delivers a chunk, `end` closes it. */
function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
  };
}

describe('reconnectDelay', () => {
  it('doubles from 3 s up to a 30 s ceiling, with ±20 % jitter', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => reconnectDelay(n, () => 0.5))).toEqual([3000, 6000, 12_000, 24_000, 30_000, 30_000]);
    expect(reconnectDelay(0, () => 0)).toBe(2400);
    expect(reconnectDelay(0, () => 1)).toBe(3600);
    expect(reconnectDelay(9, () => 1)).toBe(36_000);
  });
});

describe('AlertsService', () => {
  let http: HttpTestingController;
  let service: AlertsService;
  let fetchMock: ReturnType<typeof vi.fn>;
  let notify: ReturnType<typeof vi.fn>;

  async function flushSync(pending: NotificationRow[] = [], ready: ReadyItem[] = []): Promise<void> {
    await settle();
    http.expectOne((r) => r.method === 'GET' && r.url === NOTIFICATIONS_URL).flush(pending);
    http.expectOne((r) => r.method === 'GET' && r.url === READY_ITEMS_URL).flush(ready);
    await settle();
  }

  function begin(streams: ReturnType<typeof stream>[]): void {
    fetchMock = vi.fn();
    streams.forEach((s) => fetchMock.mockResolvedValueOnce(s.response));
    notify = vi.fn();
    storeTestSession('WAITER');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SSE_FETCH, useValue: fetchMock },
        { provide: AlertSound, useValue: { notify, state: () => 'off' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AlertsService);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    service.stop();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('opens the channel with the session token and rebuilds its state from the server', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }], [{ ...READY, notificationStatus: 'RECEIVED' }]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(STREAM_URL);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-waiter', Accept: 'text/event-stream' });
    expect(init.headers['Last-Event-ID']).toBeUndefined();
    expect(service.connection()).toBe('online');
    expect(service.alerts().map((a) => a.id)).toEqual([77]);
    expect(service.readyCount()).toBe(1);
    expect(notify).not.toHaveBeenCalled(); // already received before: shown, but no new sound
  });

  it('GET /notifications is discriminated by kind: the summary feeds the blue banner, never the dish alerts or "Listos"', async () => {
    begin([stream()]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }, { ...COMPLETE, status: 'RECEIVED' }], [READY]);
    expect(service.alerts().map((a) => a.id)).toEqual([77]);
    expect(service.completions().map((c) => c.id)).toEqual([90]);
    expect(service.completions()[0]).toMatchObject({ table: 4, sequence: 2, accountId: 1041 });
    expect(service.readyCount()).toBe(1);
  });

  it('command.complete shows the summary silently, confirms reception and is ignored when replayed', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync();
    first.push(completeEvent());
    await settle();
    http.expectOne((r) => r.method === 'POST' && r.url === `${NOTIFICATIONS_URL}/90/received`).flush({});
    await settle();
    expect(service.completions()).toHaveLength(1);
    expect(service.completions()[0].status).toBe('RECEIVED');
    expect(service.alerts()).toHaveLength(0);
    expect(notify).not.toHaveBeenCalled();
    first.push(completeEvent());
    await settle();
    http.expectNone((r) => r.method === 'POST');
    expect(service.completions()).toHaveLength(1);
  });

  it('dismissing a summary hides it without touching the dish alerts', async () => {
    begin([stream()]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }, { ...COMPLETE, status: 'RECEIVED' }], [READY]);
    service.dismiss(90);
    expect(service.completions()).toHaveLength(0);
    expect(service.alerts()).toHaveLength(1);
  });

  it('item.ready adds the alert and the dish, sounds once and confirms reception', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync();
    first.push(readyEvent());
    await settle();

    const received = http.expectOne((r) => r.method === 'POST' && r.url === `${NOTIFICATIONS_URL}/77/received`);
    received.flush({});
    await settle();
    expect(service.alerts()).toHaveLength(1);
    expect(service.alerts()[0]).toMatchObject({ table: 4, product: 'Papas fritas', note: 'sin sal', status: 'RECEIVED' });
    expect(service.ready()).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(service.pulse()).toBe(1);
  });

  it('ignores an event it already has (replay after reconnecting): no second alert, sound or confirmation', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync();
    first.push(readyEvent());
    await settle();
    http.expectOne((r) => r.url === `${NOTIFICATIONS_URL}/77/received`).flush({});
    first.push(readyEvent());
    await settle();

    http.expectNone((r) => r.url === `${NOTIFICATIONS_URL}/77/received`);
    expect(service.alerts()).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('kds.item.cancelled removes the alert and the dish; an unknown id changes nothing', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }], [{ ...READY, notificationStatus: 'RECEIVED' }]);

    first.push(frame('kds.item.cancelled', null, { itemId: 999, table: 4 }));
    await settle();
    expect(service.alerts()).toHaveLength(1);
    expect(service.readyCount()).toBe(1);

    first.push(frame('kds.item.cancelled', null, { itemId: 22, table: 4 }));
    await settle();
    expect(service.alerts()).toHaveLength(0);
    expect(service.readyCount()).toBe(0);
  });

  it('ignores events that are not for the waiter and malformed data', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync();
    first.push(frame('kds.item.updated', null, { itemId: 5, status: 'READY' }));
    first.push('event:item.ready\ndata:not json\n\n');
    await settle();
    expect(service.alerts()).toHaveLength(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('"Entendido" hides the banner but keeps the dish in "Listos", and is remembered after a reload', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }], [{ ...READY, notificationStatus: 'RECEIVED' }]);
    service.dismiss(77);
    expect(service.alerts()).toHaveLength(0);
    expect(service.readyCount()).toBe(1);

    service.stop();
    TestBed.resetTestingModule();
    const again = stream();
    begin([again]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }], [{ ...READY, notificationStatus: 'RECEIVED' }]);
    expect(service.alerts()).toHaveLength(0);
    expect(service.readyCount()).toBe(1);
  });

  it('an alert recovered after being offline (still CREATED) sounds once and is confirmed', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync([NOTIFICATION], [READY]);
    http.expectOne((r) => r.url === `${NOTIFICATIONS_URL}/77/received`).flush({});
    expect(notify).toHaveBeenCalledTimes(1);
    expect(service.alerts()).toHaveLength(1);
  });

  it('forwards the correction events (account.voided, cash.voided, data.reset) to the realtime service', async () => {
    const first = stream();
    begin([first]);
    const realtime = TestBed.inject(RealtimeService);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne((r) => r.url === NOTIFICATIONS_URL).flush([]);
    http.expectOne((r) => r.url === READY_ITEMS_URL).flush([]);

    first.push(frame('account.voided', null, { accountId: 5, tableId: 2 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(realtime.correction()).toEqual({ name: 'account.voided', n: 1 });
    first.push(frame('data.reset', null, {}));
    await vi.advanceTimersByTimeAsync(0);
    expect(realtime.correction()).toEqual({ name: 'data.reset', n: 2 });
  });

  it('forwards table.released and each reconnection to the realtime service (one channel per waiter)', async () => {
    const first = stream();
    const second = stream();
    begin([first, second]);
    const realtime = TestBed.inject(RealtimeService);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne((r) => r.url === NOTIFICATIONS_URL).flush([]);
    http.expectOne((r) => r.url === READY_ITEMS_URL).flush([]);
    expect(realtime.reconnected()).toBe(0);

    first.push(frame('table.released', null, { tableId: 3, table: 4, accountId: 50, waiterId: 7 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(realtime.released()?.event).toEqual({ tableId: 3, table: 4, accountId: 50, waiterId: 7 });

    first.end();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(4000);
    http.expectOne((r) => r.url === NOTIFICATIONS_URL).flush([]);
    http.expectOne((r) => r.url === READY_ITEMS_URL).flush([]);
    expect(realtime.reconnected()).toBe(1);
  });

  it('reconnects after the stream ends, sending Last-Event-ID, and synchronizes again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const first = stream();
    const second = stream();
    begin([first, second]);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne((r) => r.url === NOTIFICATIONS_URL).flush([]);
    http.expectOne((r) => r.url === READY_ITEMS_URL).flush([]);
    first.push(readyEvent());
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne((r) => r.url === `${NOTIFICATIONS_URL}/77/received`).flush({});
    first.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(service.connection()).toBe('offline');

    await vi.advanceTimersByTimeAsync(4000); // first backoff: 3 s ± 20 %
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers['Last-Event-ID']).toBe('277');
    http.expectOne((r) => r.url === NOTIFICATIONS_URL).flush([]);
    http.expectOne((r) => r.url === READY_ITEMS_URL).flush([]);
    expect(service.connection()).toBe('online');
  });

  it('does not keep trying when the server refuses the session (401)', async () => {
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    notify = vi.fn();
    storeTestSession('WAITER');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SSE_FETCH, useValue: fetchMock }, { provide: AlertSound, useValue: { notify } }],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AlertsService);
    service.start();
    await settle();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.connection()).toBe('offline');
  });

  it('refresh keeps what is on screen when the server cannot be reached', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }], [{ ...READY, notificationStatus: 'RECEIVED' }]);
    const again = service.refresh();
    http.expectOne((r) => r.url === NOTIFICATIONS_URL).error(new ProgressEvent('error'));
    http.expectOne((r) => r.url === READY_ITEMS_URL).error(new ProgressEvent('error'));
    await again;
    expect(service.readyCount()).toBe(1);
    expect(service.alerts()).toHaveLength(1);
  });

  it('stop clears the state and closes the channel', async () => {
    const first = stream();
    begin([first]);
    service.start();
    await flushSync([{ ...NOTIFICATION, status: 'RECEIVED' }], [{ ...READY, notificationStatus: 'RECEIVED' }]);
    service.stop();
    expect(service.alerts()).toHaveLength(0);
    expect(service.readyCount()).toBe(0);
    expect(service.connection()).toBe('offline');
  });
});
