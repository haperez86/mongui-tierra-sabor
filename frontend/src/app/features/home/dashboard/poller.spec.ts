import { MAX_BACKOFF_MS, Poller, PollerEnv } from './poller';

describe('Poller', () => {
  let visible: boolean;
  let env: PollerEnv;
  let load: ReturnType<typeof vi.fn<() => Promise<string>>>;

  beforeEach(() => {
    vi.useFakeTimers();
    visible = true;
    env = { visible: () => visible, now: () => new Date('2026-12-06T15:00:00Z') };
    load = vi.fn<() => Promise<string>>().mockResolvedValue('ok');
  });
  afterEach(() => vi.useRealTimers());

  it('loads on start, publishes the value with its time and repeats on its own interval', async () => {
    const poller = new Poller(() => load(), 30_000, env);
    expect(poller.state().status).toBe('loading');
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.state()).toEqual({ status: 'ready', data: 'ok', updatedAt: new Date('2026-12-06T15:00:00Z') });
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('each poller keeps its own interval', async () => {
    const fast = vi.fn<() => Promise<number>>().mockResolvedValue(1);
    const slow = vi.fn<() => Promise<number>>().mockResolvedValue(2);
    const a = new Poller(() => fast(), 30_000, env);
    const b = new Poller(() => slow(), 300_000, env);
    a.start();
    b.start();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fast).toHaveBeenCalledTimes(11);
    expect(slow).toHaveBeenCalledTimes(2);
    a.stop();
    b.stop();
  });

  it('pauses while the tab is hidden and fetches again as soon as it is visible', async () => {
    const poller = new Poller(() => load(), 30_000, env);
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    visible = false;
    poller.visibilityChanged();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(load).toHaveBeenCalledTimes(1);
    visible = true;
    poller.visibilityChanged();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(3);
    poller.stop();
  });

  it('does not start requesting when it starts hidden', async () => {
    visible = false;
    const poller = new Poller(() => load(), 30_000, env);
    poller.start();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(load).not.toHaveBeenCalled();
    poller.stop();
  });

  it('never has two requests in flight: a refresh while one is pending shares it', async () => {
    let finish!: (v: string) => void;
    load.mockImplementation(() => new Promise<string>((r) => (finish = r)));
    const poller = new Poller(() => load(), 30_000, env);
    poller.start();
    void poller.refresh();
    void poller.retry();
    expect(load).toHaveBeenCalledTimes(1);
    finish('ok');
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.state().status).toBe('ready');
    poller.stop();
  });

  it('a failure shows the error, backs off (x2 per failure, capped) and a success restores the interval', async () => {
    load.mockRejectedValue(new Error('down'));
    const poller = new Poller(() => load(), 60_000, env);
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.state().status).toBe('error');
    expect(poller.nextDelayMs).toBe(120_000);
    await vi.advanceTimersByTimeAsync(119_999);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    expect(poller.nextDelayMs).toBe(240_000);
    await vi.advanceTimersByTimeAsync(240_000);
    expect(poller.nextDelayMs).toBe(MAX_BACKOFF_MS);
    load.mockResolvedValue('back');
    await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS);
    expect(poller.state().status).toBe('ready');
    expect(poller.nextDelayMs).toBe(60_000);
    poller.stop();
  });

  it('Retry goes through at once and forgets the backoff', async () => {
    load.mockRejectedValueOnce(new Error('down')).mockResolvedValue('ok');
    const poller = new Poller(() => load(), 60_000, env);
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.state().status).toBe('error');
    await poller.retry();
    expect(poller.state().status).toBe('ready');
    expect(poller.nextDelayMs).toBe(60_000);
    poller.stop();
  });

  it('stop cancels the pending timer and ignores later visibility changes', async () => {
    const poller = new Poller(() => load(), 30_000, env);
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    poller.stop();
    poller.visibilityChanged();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
