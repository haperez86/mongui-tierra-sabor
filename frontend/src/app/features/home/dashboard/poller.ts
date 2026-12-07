import { signal } from '@angular/core';

export type SourceStatus = 'loading' | 'ready' | 'error';

/** What a card shows: the last value, when it arrived, and whether the last attempt failed. */
export interface SourceState<T> {
  readonly status: SourceStatus;
  readonly data: T | null;
  readonly updatedAt: Date | null;
}

export interface PollerEnv {
  readonly visible: () => boolean;
  readonly now: () => Date;
}

/** Longest wait between attempts after repeated failures. */
export const MAX_BACKOFF_MS = 5 * 60_000;

/**
 * Polls one source on its own interval. It only runs while the tab is visible, never has two requests in flight,
 * backs off exponentially (x2 per consecutive failure, capped at 5 minutes) when the source fails, and a manual
 * `refresh()` (the Retry button) goes through at once and resets the backoff.
 */
export class Poller<T> {
  readonly #load: () => Promise<T>;
  readonly #intervalMs: number;
  readonly #env: PollerEnv;
  readonly #state = signal<SourceState<T>>({ status: 'loading', data: null, updatedAt: null });
  #timer: ReturnType<typeof setTimeout> | null = null;
  #inflight: Promise<void> | null = null;
  #failures = 0;
  #running = false;

  readonly state = this.#state.asReadonly();

  constructor(load: () => Promise<T>, intervalMs: number, env: PollerEnv) {
    this.#load = load;
    this.#intervalMs = intervalMs;
    this.#env = env;
  }

  /** Delay before the next attempt: the interval, doubled per consecutive failure. */
  get nextDelayMs(): number {
    return Math.min(this.#intervalMs * 2 ** this.#failures, MAX_BACKOFF_MS);
  }

  start(): void {
    if (this.#running) return;
    this.#running = true;
    if (this.#env.visible()) void this.refresh();
  }

  stop(): void {
    this.#running = false;
    this.#clear();
  }

  /** The tab was hidden or shown: hidden pauses the timer, shown fetches again and resumes. */
  visibilityChanged(): void {
    if (!this.#running) return;
    if (this.#env.visible()) {
      if (this.#timer === null && this.#inflight === null) void this.refresh();
    } else {
      this.#clear();
    }
  }

  /** One attempt now. A second call while one is in flight shares it instead of sending another request. */
  refresh(): Promise<void> {
    if (this.#inflight) return this.#inflight;
    this.#clear();
    if (this.#state().status === 'error') {
      this.#state.update((s) => ({ ...s, status: 'loading' }));
    }
    this.#inflight = this.#load().then(
      (data) => {
        this.#failures = 0;
        this.#state.set({ status: 'ready', data, updatedAt: this.#env.now() });
      },
      () => {
        this.#failures += 1;
        this.#state.update((s) => ({ ...s, status: 'error' }));
      },
    ).finally(() => {
      this.#inflight = null;
      this.#schedule();
    });
    return this.#inflight;
  }

  /** Retry button: forget the backoff and try right away. */
  retry(): Promise<void> {
    this.#failures = 0;
    return this.refresh();
  }

  #schedule(): void {
    if (!this.#running || !this.#env.visible()) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (this.#running && this.#env.visible()) void this.refresh();
    }, this.nextDelayMs);
  }

  #clear(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }
}
