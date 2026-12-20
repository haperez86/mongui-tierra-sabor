import { HttpClient } from '@angular/common/http';
import { Service, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { AlertSound } from './alert-sound';
import {
  CommandCompleteEvent,
  CommandCompleteRow,
  CommandCompleteNotification,
  Connection,
  ItemNotificationRow,
  ItemReadyEvent,
  NOTIFICATIONS_URL,
  NotificationRow,
  READY_ITEMS_URL,
  ReadyItem,
  ReadyNotification,
  STREAM_URL,
} from './alerts.model';
import { CORRECTION_EVENTS, CorrectionEventName, RealtimeService, TableReleasedEvent } from '../realtime/realtime.service';
import { SSE_FETCH, reconnectDelay } from '../realtime/sse-transport';
import { SseParser } from './sse-parser';

export { SSE_FETCH, reconnectDelay };

const DISMISSED_KEY = 'mongui.alerts.dismissed';

/**
 * Alerts of the waiter (E6-2, E6-3, E6-4). The database is the source of truth: after every (re)connection and
 * whenever asked, `refresh` rebuilds the pending notifications and the "Listos" list from `GET /notifications` and
 * `GET /waiter/ready-items`; the live channel only makes it immediate. The channel is read with `fetch` and
 * reconnects with backoff, sending `Last-Event-ID`; events already known (same `notificationId`) are ignored.
 */
@Service()
export class AlertsService {
  readonly #http = inject(HttpClient);
  readonly #auth = inject(AuthService);
  readonly #fetch = inject(SSE_FETCH);
  readonly #sound = inject(AlertSound);
  readonly #realtime = inject(RealtimeService);

  readonly #ready = signal<readonly ReadyItem[]>([]);
  readonly #pending = signal<readonly ReadyNotification[]>([]);
  readonly #completed = signal<readonly CommandCompleteNotification[]>([]);
  readonly #dismissed = signal<ReadonlySet<number>>(new Set());
  readonly #connection = signal<Connection>('offline');
  readonly #pulse = signal(0);

  /** Dishes ready to deliver ("Listos"). */
  readonly ready = this.#ready.asReadonly();
  readonly readyCount = computed(() => this.#ready().length);
  /** Notifications with a banner on screen: pending and not dismissed with "Entendido". */
  readonly alerts = computed(() => this.#pending().filter((n) => !this.#dismissed().has(n.id)));
  /** Commands whose dishes are all ready (blue banner): pending and not dismissed. Never mixed with the dish alerts. */
  readonly completions = computed(() => this.#completed().filter((n) => !this.#dismissed().has(n.id)));
  readonly connection = this.#connection.asReadonly();
  /** Grows with every new alert, so the screen can restart its pulse animation. */
  readonly pulse = this.#pulse.asReadonly();

  #running = false;
  #controller: AbortController | null = null;
  #wake: (() => void) | null = null;
  #lastEventId: number | null = null;
  #attempt = 0;
  readonly #confirming = new Set<number>();

  /** Starts the channel and the first synchronization. Safe to call twice. */
  start(): void {
    if (this.#running) {
      return;
    }
    this.#running = true;
    this.#dismissed.set(readDismissed(this.#auth.user()?.id));
    void this.#loop();
  }

  /** Stops the channel and forgets the state (logout, or a role that has no alerts). */
  stop(): void {
    this.#running = false;
    this.#controller?.abort();
    this.#controller = null;
    this.#wake?.();
    this.#lastEventId = null;
    this.#attempt = 0;
    this.#confirming.clear();
    this.#ready.set([]);
    this.#pending.set([]);
    this.#completed.set([]);
    this.#connection.set('offline');
  }

  /** "Entendido": hides the banner. Only the screen changes; the notification keeps its state on the server. */
  dismiss(notificationId: number): void {
    this.#dismissed.update((ids) => new Set(ids).add(notificationId));
    writeDismissed(this.#auth.user()?.id, this.#dismissed());
  }

  /** Rebuilds pending notifications and "Listos" from the server. A failure keeps what is on screen. */
  async refresh(): Promise<void> {
    try {
      const [rows, ready] = await Promise.all([
        firstValueFrom(this.#http.get<NotificationRow[]>(NOTIFICATIONS_URL)),
        firstValueFrom(this.#http.get<ReadyItem[]>(READY_ITEMS_URL)),
      ]);
      if (!this.#running) {
        return;
      }
      // Discriminate by kind: a summary is never treated as a dish (and a row without kind is a dish).
      const pending = rows.filter((n): n is ItemNotificationRow => n.kind !== 'COMMAND_COMPLETE');
      const completed = rows.filter((n): n is CommandCompleteRow => n.kind === 'COMMAND_COMPLETE');
      const known = new Set(this.#pending().map((n) => n.id));
      this.#pending.set(pending);
      this.#completed.set(completed);
      this.#ready.set(ready);
      const ids = new Set([...pending, ...completed].map((n) => n.id));
      const kept = new Set([...this.#dismissed()].filter((id) => ids.has(id)));
      if (kept.size !== this.#dismissed().size) {
        this.#dismissed.set(kept);
        writeDismissed(this.#auth.user()?.id, kept);
      }
      // Something that arrived while the channel was down: alert once, as if it had just come in.
      const fresh = pending.filter((n) => !known.has(n.id) && n.status === 'CREATED' && !kept.has(n.id));
      if (fresh.length > 0) {
        this.#alertNew();
      }
      [...pending, ...completed].filter((n) => n.status === 'CREATED').forEach((n) => void this.#confirm(n.id));
    } catch {
      // Offline or a transient error: the next reconnection tries again.
    }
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
    if (this.#lastEventId !== null) {
      headers['Last-Event-ID'] = String(this.#lastEventId);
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
    this.#connection.set('online');
    // Every other screen reloads its data when this channel comes back (the first connection loads them anyway).
    this.#realtime.publishConnected();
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
        this.#handle(message.event, message.id, message.data);
      }
    }
  }

  #handle(event: string, id: string | null, data: string): void {
    const seq = id === null ? NaN : Number(id);
    if (Number.isFinite(seq)) {
      this.#lastEventId = Math.max(this.#lastEventId ?? 0, seq);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (event === 'item.ready') {
      this.#onItemReady(payload as ItemReadyEvent, Number.isFinite(seq) ? seq : 0);
    } else if (event === 'command.complete') {
      this.#onCommandComplete(payload as CommandCompleteEvent, Number.isFinite(seq) ? seq : 0);
    } else if (event === 'kds.item.cancelled') {
      this.#onItemCancelled((payload as { itemId: number }).itemId);
    } else if (event === 'table.released') {
      // One channel per waiter: the table events go to the screens through the shared realtime service.
      this.#realtime.publishTableReleased(payload as TableReleasedEvent);
    } else if (CORRECTION_EVENTS.includes(event)) {
      this.#realtime.publishCorrection(event as CorrectionEventName);
    }
  }

  #onItemReady(e: ItemReadyEvent, seq: number): void {
    if (this.#pending().some((n) => n.id === e.notificationId)) {
      return; // replayed or already recovered: no second alert
    }
    const notification: ReadyNotification = {
      id: e.notificationId,
      status: 'CREATED',
      eventSeq: seq,
      itemId: e.itemId,
      commandId: e.commandId,
      accountId: e.accountId,
      table: e.table,
      product: e.product,
      quantity: e.quantity,
      note: e.note,
      readyAt: e.readyAt,
    };
    this.#pending.update((list) => [...list, notification]);
    this.#ready.update((list) =>
      list.some((r) => r.itemId === e.itemId)
        ? list
        : [
            ...list,
            {
              itemId: e.itemId,
              commandId: e.commandId,
              accountId: e.accountId,
              table: e.table,
              product: e.product,
              quantity: e.quantity,
              note: e.note,
              readyAt: e.readyAt,
              notificationId: e.notificationId,
              notificationStatus: 'CREATED',
            },
          ],
    );
    this.#alertNew();
    void this.#confirm(e.notificationId);
  }

  /** Blue banner "Comanda N de Mesa M completa". Replayed or already recovered ones are ignored; it makes no sound. */
  #onCommandComplete(e: CommandCompleteEvent, seq: number): void {
    if (this.#completed().some((n) => n.id === e.notificationId)) {
      return;
    }
    this.#completed.update((list) => [
      ...list,
      {
        id: e.notificationId,
        status: 'CREATED',
        eventSeq: seq,
        commandId: e.commandId,
        accountId: e.accountId,
        table: e.table,
        sequence: e.sequence,
      },
    ]);
    void this.#confirm(e.notificationId);
  }

  /** A cancelled dish leaves "Listos" and its banner, without reloading (docs/06 §7.3, rule 5). Unknown ids are ignored. */
  #onItemCancelled(itemId: number): void {
    this.#pending.update((list) => list.filter((n) => n.itemId !== itemId));
    this.#ready.update((list) => list.filter((r) => r.itemId !== itemId));
  }

  #alertNew(): void {
    this.#pulse.update((n) => n + 1);
    this.#sound.notify();
  }

  /** Tells the server this client has the alert (`CREATED → RECEIVED`). Failures are retried on the next refresh. */
  async #confirm(notificationId: number): Promise<void> {
    if (this.#confirming.has(notificationId)) {
      return;
    }
    this.#confirming.add(notificationId);
    try {
      await firstValueFrom(this.#http.post(`${NOTIFICATIONS_URL}/${notificationId}/received`, {}));
      this.#pending.update((list) => list.map((n) => (n.id === notificationId ? { ...n, status: 'RECEIVED' } : n)));
      this.#completed.update((list) => list.map((n) => (n.id === notificationId ? { ...n, status: 'RECEIVED' } : n)));
      this.#ready.update((list) => list.map((r) => (r.notificationId === notificationId ? { ...r, notificationStatus: 'RECEIVED' } : r)));
    } catch {
      this.#confirming.delete(notificationId);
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

function keyFor(userId: number | undefined): string {
  return `${DISMISSED_KEY}.${userId ?? 0}`;
}

function readDismissed(userId: number | undefined): ReadonlySet<number> {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(ids) ? ids.filter((n): n is number => typeof n === 'number') : []);
  } catch {
    return new Set();
  }
}

function writeDismissed(userId: number | undefined, ids: ReadonlySet<number>): void {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify([...ids]));
  } catch {
    // Not remembered: the banner may come back after a reload until the dish is delivered.
  }
}
