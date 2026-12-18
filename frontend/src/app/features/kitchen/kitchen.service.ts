import { HttpClient } from '@angular/common/http';
import { Service, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SSE_FETCH, reconnectDelay } from '../../core/alerts/alerts.service';
import { SseParser } from '../../core/alerts/sse-parser';
import { STREAM_URL, Connection } from '../../core/alerts/alerts.model';
import {
  CommandCreatedEvent,
  ItemUpdatedEvent,
  KITCHEN_BOARD_URL,
  KITCHEN_ITEMS_URL,
  KitchenBoard,
  KitchenItem,
  KitchenStatus,
  KitchenTicket,
} from './kitchen.model';

/**
 * Kitchen board (E5-4, E5-5, E6-5). The database is the source of truth: after every (re)connection and whenever
 * asked, `refresh` rebuilds the board from `GET /kitchen/board`; the live channel (`kds.*` events) only makes it
 * immediate, and an event about a dish the board does not know triggers a refresh instead of a guess.
 */
@Service()
export class KitchenService {
  readonly #http = inject(HttpClient);
  readonly #auth = inject(AuthService);
  readonly #fetch = inject(SSE_FETCH);

  readonly #tickets = signal<readonly KitchenTicket[]>([]);
  readonly #connection = signal<Connection>('offline');
  readonly #offsetMs = signal(0);

  /** The last board load failed (the screen offers Reintentar); what was on screen stays. */
  readonly #loadError = signal(false);
  readonly loadError = this.#loadError.asReadonly();
  /** The first board load has finished (well or badly): before that the screen shows "Cargando…". */
  readonly #loaded = signal(false);
  readonly loaded = this.#loaded.asReadonly();
  #inflight: Promise<void> | null = null;

  readonly tickets = this.#tickets.asReadonly();
  readonly connection = this.#connection.asReadonly();
  /** Server clock minus device clock, taken at the last refresh. */
  readonly serverOffsetMs = this.#offsetMs.asReadonly();
  readonly itemCount = computed(() => this.#tickets().reduce((n, t) => n + t.items.length, 0));

  #running = false;
  #controller: AbortController | null = null;
  #wake: (() => void) | null = null;
  #attempt = 0;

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
    this.#tickets.set([]);
    this.#loadError.set(false);
    this.#loaded.set(false);
    this.#connection.set('offline');
  }

  /** Rebuilds the board from the server. Concurrent calls share one request; a failure keeps what is on screen and is reported by `loadError`. */
  refresh(): Promise<void> {
    this.#inflight ??= this.#load().finally(() => (this.#inflight = null));
    return this.#inflight;
  }

  async #load(): Promise<void> {
    try {
      const board = await firstValueFrom(this.#http.get<KitchenBoard>(KITCHEN_BOARD_URL));
      if (!this.#running) {
        return;
      }
      this.#offsetMs.set(Date.parse(board.serverTime) - Date.now());
      this.#tickets.set(board.tickets);
      this.#loadError.set(false);
    } catch {
      // Offline or a transient error: the screen says so and offers Reintentar; the next reconnection tries again.
      if (this.#running) {
        this.#loadError.set(true);
      }
    } finally {
      if (this.#running) {
        this.#loaded.set(true);
      }
    }
  }

  /** `PENDING → IN_PREPARATION` or `IN_PREPARATION → READY`. `from` makes a stale click a `409 STALE_STATE`. */
  async change(itemId: number, from: KitchenStatus, to: KitchenStatus): Promise<void> {
    const result = await firstValueFrom(
      this.#http.patch<{ id: number; status: string }>(`${KITCHEN_ITEMS_URL}/${itemId}/status`, { from, to }),
    );
    this.#applyStatus(result.id, result.status);
  }

  async #loop(): Promise<void> {
    while (this.#running) {
      this.#connection.set('connecting');
      try {
        await this.#connectOnce();
      } catch {
        // A refused or broken connection: wait and retry below.
      }
      this.#connection.set('offline');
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
      this.#running = false;
      return;
    }
    if (!response.ok || !response.body) {
      throw new Error(`stream ${response.status}`);
    }
    this.#attempt = 0;
    this.#connection.set('online');
    void this.refresh();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      for (const message of parser.feed(decoder.decode(value, { stream: true }))) {
        this.#handle(message.event, message.data);
      }
    }
  }

  #handle(event: string, data: string): void {
    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (event === 'kds.command.created') {
      this.#onCommandCreated(payload as CommandCreatedEvent);
    } else if (event === 'kds.item.updated') {
      this.#onItemUpdated(payload as ItemUpdatedEvent);
    } else if (event === 'kds.item.cancelled') {
      this.#remove((payload as { itemId: number }).itemId);
    }
  }

  #onCommandCreated(e: CommandCreatedEvent): void {
    if (this.#tickets().some((t) => t.commandId === e.commandId)) {
      return;
    }
    const ticket: KitchenTicket = {
      commandId: e.commandId,
      sequence: e.sequence,
      table: e.table,
      sentAt: e.sentAt,
      items: e.items.map((i) => ({ id: i.id, product: i.product, quantity: i.quantity, note: i.note, options: i.options, status: 'PENDING', readyAt: null })),
    };
    this.#tickets.update((list) => [...list, ticket]);
  }

  #onItemUpdated(e: ItemUpdatedEvent): void {
    if (!this.#has(e.itemId)) {
      void this.refresh(); // a dish the board does not know: the server decides, not a guess
      return;
    }
    this.#applyStatus(e.itemId, e.status, e.alert);
  }

  #has(itemId: number): boolean {
    return this.#tickets().some((t) => t.items.some((i) => i.id === itemId));
  }

  /** READY keeps the dish (with its alert, if the event carries one); delivered or cancelled leaves the board. */
  #applyStatus(itemId: number, status: string, alert?: KitchenItem['alert']): void {
    if (status !== 'PENDING' && status !== 'IN_PREPARATION' && status !== 'READY') {
      this.#remove(itemId);
      return;
    }
    this.#tickets.update((list) =>
      list.map((t) => ({
        ...t,
        items: t.items.map((i) => {
          if (i.id !== itemId) {
            return i;
          }
          const { alert: previous, ...rest } = i;
          const next = status === 'READY' ? (alert ?? previous) : undefined;
          return {
            ...rest,
            status,
            readyAt: status === 'READY' ? (i.readyAt ?? new Date(Date.now() + this.#offsetMs()).toISOString()) : null,
            ...(next ? { alert: next } : {}),
          };
        }),
      })),
    );
  }

  #remove(itemId: number): void {
    this.#tickets.update((list) =>
      list.map((t) => ({ ...t, items: t.items.filter((i) => i.id !== itemId) })).filter((t) => t.items.length > 0),
    );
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
