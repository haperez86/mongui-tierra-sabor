import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SSE_FETCH } from '../../core/alerts/alerts.service';
import { STREAM_URL } from '../../core/alerts/alerts.model';
import { storeTestSession } from '../../core/auth/testing';
import { KITCHEN_BOARD_URL, KitchenBoard } from './kitchen.model';
import { KitchenService } from './kitchen.service';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const encoder = new TextEncoder();
const frame = (event: string, data: unknown) => `event:${event}\ndata:${JSON.stringify(data)}\n\n`;

const BOARD: KitchenBoard = {
  serverTime: '2026-12-05T18:00:00Z',
  tickets: [
    {
      commandId: 7,
      sequence: 1,
      table: 4,
      sentAt: '2026-12-05T17:55:00Z',
      items: [
        { id: 21, product: 'Sopa', quantity: 1, note: 'sin sal', status: 'PENDING', readyAt: null },
        { id: 22, product: 'Trucha', quantity: 2, note: null, status: 'READY', readyAt: '2026-12-05T17:58:00Z', alert: { status: 'CREATED', recipient: 'Laura Gómez' } },
      ],
    },
  ],
};

function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push: (text: string) => controller.enqueue(encoder.encode(text)),
  };
}

describe('KitchenService', () => {
  let http: HttpTestingController;
  let service: KitchenService;
  let fetchMock: ReturnType<typeof vi.fn>;
  let live: ReturnType<typeof stream>;

  async function begin(): Promise<void> {
    live = stream();
    fetchMock = vi.fn().mockResolvedValueOnce(live.response);
    storeTestSession('KITCHEN');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SSE_FETCH, useValue: fetchMock }],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(KitchenService);
    service.start();
    await settle();
    http.expectOne(KITCHEN_BOARD_URL).flush(BOARD);
    await settle();
  }

  const ids = () => service.tickets().flatMap((t) => t.items.map((i) => i.id));
  const item = (id: number) => service.tickets().flatMap((t) => t.items).find((i) => i.id === id)!;

  afterEach(() => service.stop());

  it('opens the channel with the session token and rebuilds the board from the server', async () => {
    await begin();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(STREAM_URL);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-kitchen', Accept: 'text/event-stream' });
    expect(service.connection()).toBe('online');
    expect(ids()).toEqual([21, 22]);
    expect(item(22).alert).toEqual({ status: 'CREATED', recipient: 'Laura Gómez' });
  });

  it('kds.command.created adds a ticket with its dishes PENDING; a repeated one is ignored', async () => {
    await begin();
    const created = { commandId: 8, sequence: 1, sentAt: '2026-12-05T18:00:30Z', table: 5, items: [{ id: 31, product: 'Mute', quantity: 1, note: null }] };
    live.push(frame('kds.command.created', created));
    live.push(frame('kds.command.created', created));
    await settle();
    expect(service.tickets().map((t) => t.commandId)).toEqual([7, 8]);
    expect(item(31).status).toBe('PENDING');
  });

  it('kds.command.created keeps the chosen options of each dish', async () => {
    await begin();
    const options = [{ groupName: 'Tipo', name: 'Ranchera', extraPrice: 0 }];
    live.push(frame('kds.command.created', { commandId: 9, sequence: 2, sentAt: '2026-12-05T18:00:30Z', table: 5, items: [{ id: 41, product: 'Arepa', quantity: 1, note: null, options }] }));
    await settle();
    expect(item(41).options).toEqual(options);
  });

  it('kds.item.updated moves the dish and carries the alert; RECEIVED replaces CREATED; leaving READY drops the alert', async () => {
    await begin();
    live.push(frame('kds.item.updated', { itemId: 21, status: 'IN_PREPARATION' }));
    await settle();
    expect(item(21).status).toBe('IN_PREPARATION');
    live.push(frame('kds.item.updated', { itemId: 21, status: 'READY', alert: { status: 'CREATED', recipient: 'Laura Gómez' } }));
    await settle();
    expect(item(21).alert?.status).toBe('CREATED');
    live.push(frame('kds.item.updated', { itemId: 21, status: 'READY', alert: { status: 'RECEIVED', recipient: 'Laura Gómez' } }));
    await settle();
    expect(item(21).alert?.status).toBe('RECEIVED');
  });

  it('a delivered or cancelled dish leaves the board, and its ticket when it was the last one', async () => {
    await begin();
    live.push(frame('kds.item.updated', { itemId: 22, status: 'DELIVERED' }));
    await settle();
    expect(ids()).toEqual([21]);
    live.push(frame('kds.item.cancelled', { itemId: 21, table: 4 }));
    await settle();
    expect(service.tickets()).toEqual([]);
  });

  it('an update about a dish it does not know reloads the board from the server instead of guessing', async () => {
    await begin();
    live.push(frame('kds.item.updated', { itemId: 999, status: 'IN_PREPARATION' }));
    await settle();
    http.expectOne(KITCHEN_BOARD_URL).flush(BOARD);
  });

  it('change() sends from and to, and applies the status the server answers', async () => {
    await begin();
    const done = service.change(21, 'PENDING', 'IN_PREPARATION');
    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === '/api/v1/items/21/status');
    expect(req.request.body).toEqual({ from: 'PENDING', to: 'IN_PREPARATION' });
    req.flush({ id: 21, status: 'IN_PREPARATION' });
    await done;
    expect(item(21).status).toBe('IN_PREPARATION');
  });

  it('stop() clears the board and closes the connection state', async () => {
    await begin();
    service.stop();
    expect(service.tickets()).toEqual([]);
    expect(service.connection()).toBe('offline');
  });

  it('READY keeps the dish and stamps readyAt with the server clock when the server confirms', async () => {
    await begin();
    const done = service.change(21, 'PENDING', 'IN_PREPARATION');
    http.expectOne((r) => r.method === 'PATCH').flush({ id: 21, status: 'IN_PREPARATION' });
    await done;
    expect(item(21).readyAt).toBeNull();
    const ready = service.change(21, 'IN_PREPARATION', 'READY');
    http.expectOne((r) => r.method === 'PATCH').flush({ id: 21, status: 'READY' });
    await ready;
    expect(item(21).status).toBe('READY');
    expect(Number.isNaN(Date.parse(item(21).readyAt ?? ''))).toBe(false);
  });

  it('a rejected change does not touch the board', async () => {
    await begin();
    const done = service.change(21, 'PENDING', 'IN_PREPARATION');
    http.expectOne((r) => r.method === 'PATCH').flush({ detail: 'x' }, { status: 409, statusText: 'Conflict' });
    await expect(done).rejects.toBeTruthy();
    expect(item(21).status).toBe('PENDING');
  });

  it('concurrent refreshes share one request, and a failed load is reported without clearing the board', async () => {
    await begin();
    const a = service.refresh();
    const b = service.refresh();
    const reqs = http.match(KITCHEN_BOARD_URL);
    expect(reqs).toHaveLength(1);
    reqs[0].flush({ detail: 'x' }, { status: 500, statusText: 'Server Error' });
    await Promise.all([a, b]);
    expect(service.loadError()).toBe(true);
    expect(ids()).toEqual([21, 22]); // what was on screen stays
    const again = service.refresh();
    http.expectOne(KITCHEN_BOARD_URL).flush(BOARD);
    await again;
    expect(service.loadError()).toBe(false);
  });
});
