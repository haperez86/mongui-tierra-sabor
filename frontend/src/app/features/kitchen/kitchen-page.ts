import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { OrderBoard } from '../../shared/order-board/order-board';
import { BoardItem, BoardTicket } from '../../shared/order-board/order-board.model';
import { ACTIVE_STATUSES, REVERT_SUPPORTED, nextAction, previousStatus } from '../../shared/order-board/status-meta';
import { KitchenService } from './kitchen.service';
import { KitchenItem, KitchenStatus, KitchenTicket } from './kitchen.model';

/** The board is also rebuilt from the server this often while the tab is visible, in case the live channel misses an event. */
export const BOARD_REFRESH_MS = 30_000;

export function alertText(item: KitchenItem): string {
  if (!item.alert) {
    return '';
  }
  return `${item.alert.status === 'RECEIVED' ? 'Mesero avisado y enterado' : 'Mesero avisado'}: ${item.alert.recipient}`;
}

/** Kitchen ticket as the shared board shows it (no prices, ever). */
export function toBoardTicket(t: KitchenTicket): BoardTicket {
  return {
    id: t.commandId,
    sequence: t.sequence,
    table: t.table,
    sentAt: t.sentAt,
    items: t.items.map((i) => ({
      id: i.id,
      product: i.product,
      quantity: i.quantity,
      note: i.note,
      options: i.options,
      status: i.status,
      readyAt: i.readyAt,
      alertText: alertText(i),
      alertReceived: i.alert?.status === 'RECEIVED',
    })),
  };
}

/** Kitchen board (E5-4, E5-5, E6-5): one ticket per command, colored by age, with the alert state of ready dishes. */
@Component({
  selector: 'app-kitchen-page',
  imports: [OrderBoard],
  templateUrl: './kitchen-page.html',
  styleUrl: './kitchen-page.scss',
})
export class KitchenPage implements OnInit {
  protected readonly kitchen = inject(KitchenService);

  protected readonly statuses = ACTIVE_STATUSES;
  protected readonly revertSupported = REVERT_SUPPORTED;
  /** Dishes with a change in flight: a second tap on the same one does nothing. */
  protected readonly busyIds = signal<ReadonlySet<number>>(new Set());
  protected readonly error = signal('');
  readonly #now = signal(Date.now());

  protected readonly tickets = computed<readonly BoardTicket[]>(() => this.kitchen.tickets().map(toBoardTicket));
  /** Server-clock "now": the device clock corrected by the offset taken at the last refresh. */
  protected readonly serverNow = computed(() => this.#now() + this.kitchen.serverOffsetMs());

  constructor() {
    // The timers tick on the device, anchored to the server clock taken at the last refresh.
    const timer = setInterval(() => this.#now.set(Date.now()), 1000);
    const reload = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        void this.kitchen.refresh();
      }
    }, BOARD_REFRESH_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearInterval(reload);
      this.kitchen.stop();
    });
  }

  ngOnInit(): void {
    // The live channel belongs to this screen: it opens with it and closes when it is left.
    this.kitchen.start();
    void this.kitchen.refresh();
  }

  /** Main button: `PENDING → IN_PREPARATION → READY`, the only next step of the dish. */
  protected advance(item: BoardItem): Promise<void> {
    const to = nextAction(item.status)?.to as KitchenStatus | undefined;
    return to ? this.#move(item, to) : Promise.resolve();
  }

  /** Secondary "Devolver al estado anterior" (hidden while the API has no backward transition). */
  protected revert(item: BoardItem): Promise<void> {
    const to = previousStatus(item.status) as KitchenStatus | null;
    return to ? this.#move(item, to) : Promise.resolve();
  }

  protected isBusy(itemId: number): boolean {
    return this.busyIds().has(itemId);
  }

  #setBusy(itemId: number, busy: boolean): void {
    this.busyIds.update((set) => {
      const next = new Set(set);
      if (busy) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  }

  /** The screen changes only after the server confirms; a failure leaves it as it was. */
  async #move(item: BoardItem, to: KitchenStatus): Promise<void> {
    if (this.isBusy(item.id)) {
      return; // a double tap sends nothing
    }
    this.#setBusy(item.id, true);
    this.error.set('');
    try {
      await this.kitchen.change(item.id, item.status as KitchenStatus, to);
    } catch (e) {
      // A stale click (another cook moved it first) is a 409 STALE_STATE: show the server's message and reload the board.
      this.error.set(problemMessage(e, 'No se pudo cambiar el estado del plato.'));
      await this.kitchen.refresh();
    } finally {
      this.#setBusy(item.id, false);
    }
  }
}
