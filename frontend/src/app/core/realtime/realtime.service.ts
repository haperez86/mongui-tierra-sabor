import { Service, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { STREAM_URL } from '../alerts/alerts.model';
import { SseParser } from '../alerts/sse-parser';
import { SSE_FETCH, reconnectDelay } from './sse-transport';

/** Data of the `table.released` event: the table is free and its account was cancelled. */
export interface TableReleasedEvent {
  readonly tableId: number;
  /** Table number, as the screens show it. */
  readonly table: number;
  readonly accountId: number;
  /** The waiter the account was linked to. */
  readonly waiterId: number;
}

/** Administrator corrections announced live: a paid account or a cash session was voided, or the data was reset. */
export type CorrectionEventName = 'account.voided' | 'cash.voided' | 'data.reset';
export const CORRECTION_EVENTS: readonly string[] = ['account.voided', 'cash.voided', 'data.reset'];

/**
 * Live events that every screen reacts to, for administrator, cashier and waiter (the kitchen has its own board
 * channel). The database stays the source of truth: a screen reloads its data on `table.released` and after every
 * reconnection of the channel, so nothing missed while offline stays stale.
 *
 * The waiter already has a channel for the "order ready" alerts, which feeds this service through `publish*` instead of
 * opening a second one; administrator and cashier get their own, opened with `start()`.
 */
@Service()
export class RealtimeService {
  readonly #auth = inject(AuthService);
  readonly #fetch = inject(SSE_FETCH);

  readonly #released = signal<{ readonly event: TableReleasedEvent; readonly n: number } | null>(null);
  readonly #reconnected = signal(0);
  readonly #correction = signal<{ readonly name: CorrectionEventName; readonly n: number } | null>(null);

  /** The last table released; `n` grows with each one, so an effect re-runs even for the same table twice. */
  readonly released = this.#released.asReadonly();
  /** The last correction event (voided account or cash session, data reset); `n` grows with each one. */
  readonly correction = this.#correction.asReadonly();
  /** Grows every time the channel connects again after having been connected (not on the first connection). */
  readonly reconnected = this.#reconnected.asReadonly();

  #running = false;
  #controller: AbortController | null = null;
  #wake: (() => void) | null = null;
  #attempt = 0;
  #connectedBefore = false;

  /** Opens the channel (administrator and cashier). Safe to call twice. */
  start(): void {
    if (this.#running) {
      return;
    }
    this.#running = true;
    void this.#loop();
  }

  stop(): void {
    this.#running = false;
    this.#controller?.abort();
    this.#controller = null;
    this.#wake?.();
    this.#attempt = 0;
    this.#connectedBefore = false;
    this.#released.set(null);
    this.#correction.set(null);
  }

  /** Fed by the waiter's alerts channel. */
  publishTableReleased(event: TableReleasedEvent): void {
    this.#released.update((last) => ({ event, n: (last?.n ?? 0) + 1 }));
  }

  publishCorrection(name: CorrectionEventName): void {
    this.#correction.update((last) => ({ name, n: (last?.n ?? 0) + 1 }));
  }

  /** The channel connected: from the second time on, screens reload. */
  publishConnected(): void {
    if (this.#connectedBefore) {
      this.#reconnected.update((n) => n + 1);
    }
    this.#connectedBefore = true;
  }

  async #loop(): Promise<void> {
    while (this.#running) {
      try {
        await this.#connectOnce();
      } catch {
        // A refused or broken connection: wait and retry below.
      }
      if (!this.#running) {
        return;
      }
      await this.#sleep(reconnectDelay(this.#attempt));
      this.#attempt++;
    }
  }

  async #connectOnce(): Promise<void> {
    const controller = new AbortController();
    this.#controller = controller;
    const headers: Record<string, string> = { Accept: 'text/event-stream' };
    const token = this.#auth.token();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await this.#fetch(STREAM_URL, { headers, signal: controller.signal });
    if (response.status === 401 || response.status === 403) {
      // The session is not valid for the channel: the next API call sends the user to the login. Do not insist.
      this.#running = false;
      return;
    }
    if (!response.ok || !response.body) {
      throw new Error(`stream ${response.status}`);
    }
    this.#attempt = 0;
    this.publishConnected();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      for (const message of parser.feed(decoder.decode(value, { stream: true }))) {
        if (message.event === 'table.released') {
          this.#onData(message.data);
        } else if (CORRECTION_EVENTS.includes(message.event)) {
          this.publishCorrection(message.event as CorrectionEventName);
        }
      }
    }
  }

  #onData(data: string): void {
    try {
      this.publishTableReleased(JSON.parse(data) as TableReleasedEvent);
    } catch {
      // A malformed frame is ignored: the next reload brings the truth.
    }
  }

  #sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(done, ms);
      const self = this;
      function done(): void {
        clearTimeout(timer);
        self.#wake = null;
        resolve();
      }
      this.#wake = done;
    });
  }
}
