import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { storeTestSession } from '../auth/testing';
import { STREAM_URL } from '../alerts/alerts.model';
import { RealtimeService } from './realtime.service';
import { SSE_FETCH } from './sse-transport';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const encoder = new TextEncoder();

function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
  };
}

describe('RealtimeService', () => {
  let service: RealtimeService;
  let fetchMock: ReturnType<typeof vi.fn>;

  function begin(role: 'ADMIN' | 'CASHIER', ...responses: Response[]): void {
    fetchMock = vi.fn();
    responses.forEach((r) => fetchMock.mockResolvedValueOnce(r));
    storeTestSession(role);
    TestBed.configureTestingModule({ providers: [{ provide: SSE_FETCH, useValue: fetchMock }] });
    service = TestBed.inject(RealtimeService);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    service.stop();
    vi.useRealTimers();
    localStorage.clear();
  });

  it.each(['ADMIN', 'CASHIER'] as const)('%s opens the channel with the session token and gets table.released', async (role) => {
    const first = stream();
    begin(role, first.response);
    service.start();
    await settle();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(STREAM_URL);
    expect(init.headers).toMatchObject({ Authorization: `Bearer token-${role.toLowerCase()}`, Accept: 'text/event-stream' });

    first.push('event:table.released\ndata:{"tableId":3,"table":4,"accountId":50,"waiterId":7}\n\n');
    await settle();
    expect(service.released()?.event).toEqual({ tableId: 3, table: 4, accountId: 50, waiterId: 7 });
  });

  it('ignores other events and malformed frames', async () => {
    const first = stream();
    begin('ADMIN', first.response);
    service.start();
    await settle();
    first.push('event:kds.item.updated\ndata:{"itemId":1}\n\n');
    first.push('event:table.released\ndata:not json\n\n');
    await settle();
    expect(service.released()).toBeNull();
  });

  it.each(['account.voided', 'cash.voided', 'data.reset'] as const)('%s is published as a correction event', async (name) => {
    const first = stream();
    begin('ADMIN', first.response);
    service.start();
    await settle();
    expect(service.correction()).toBeNull();
    first.push(`event:${name}\ndata:{}\n\n`);
    await settle();
    expect(service.correction()?.name).toBe(name);
    first.push(`event:${name}\ndata:{}\n\n`);
    await settle();
    expect(service.correction()?.n).toBe(2);
  });

  it('the same table released twice still produces two changes', () => {
    begin('ADMIN');
    const event = { tableId: 3, table: 4, accountId: 50, waiterId: 7 };
    service.publishTableReleased(event);
    const first = service.released()?.n;
    service.publishTableReleased(event);
    expect(service.released()?.n).toBe((first ?? 0) + 1);
  });

  it('counts reconnections but not the first connection', () => {
    begin('ADMIN');
    service.publishConnected();
    expect(service.reconnected()).toBe(0);
    service.publishConnected();
    service.publishConnected();
    expect(service.reconnected()).toBe(2);
  });

  it('reconnects after the stream ends and counts it', async () => {
    vi.useFakeTimers();
    const first = stream();
    const second = stream();
    begin('CASHIER', first.response, second.response);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(service.reconnected()).toBe(0);

    first.end();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(4000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(service.reconnected()).toBe(1);
  });

  it('does not insist when the session is rejected (401/403)', async () => {
    begin('ADMIN', new Response(null, { status: 403 }));
    service.start();
    await settle();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
