import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { KitchenService } from './kitchen.service';
import { KitchenFilter, KitchenItem, KitchenStatus, KitchenTicket, TicketAge, formatElapsed, ticketAge } from './kitchen.model';

/** A ticket as shown: only the dishes the filter lets through, plus all of them (the timers depend on the whole command). */
interface VisibleTicket extends KitchenTicket {
  readonly all: readonly KitchenItem[];
}

/** The board is also rebuilt from the server this often while the tab is visible, in case the live channel misses an event. */
export const BOARD_REFRESH_MS = 30_000;

interface FilterOption {
  readonly value: KitchenFilter;
  readonly label: string;
}

/** Kitchen board (E5-4, E5-5, E6-5): one ticket per command, colored by age, with the alert state of ready dishes. */
@Component({
  selector: 'app-kitchen-page',
  templateUrl: './kitchen-page.html',
  styleUrl: './kitchen-page.scss',
})
export class KitchenPage implements OnInit {
  protected readonly kitchen = inject(KitchenService);

  protected readonly filters: readonly FilterOption[] = [
    { value: 'ALL', label: 'Todos' },
    { value: 'PENDING', label: 'Pendientes' },
    { value: 'IN_PREPARATION', label: 'En preparación' },
    { value: 'READY', label: 'Listos' },
  ];
  protected readonly filter = signal<KitchenFilter>('ALL');
  /** Dishes with a change in flight: a second tap on the same one does nothing. */
  protected readonly busyIds = signal<ReadonlySet<number>>(new Set());
  protected readonly error = signal('');
  readonly #now = signal(Date.now());

  /** Tickets with only the dishes the filter lets through; a ticket without any is hidden. */
  protected readonly visible = computed<readonly VisibleTicket[]>(() => {
    const f = this.filter();
    return this.kitchen
      .tickets()
      .map((t) => ({ ...t, all: t.items, items: f === 'ALL' ? t.items : t.items.filter((i) => i.status === f) }))
      .filter((t) => t.items.length > 0);
  });
  /** Dishes per filter, so the cook sees the counters move without opening each tab. */
  protected readonly counts = computed<Record<KitchenFilter, number>>(() => {
    const items = this.kitchen.tickets().flatMap((t) => t.items);
    return {
      ALL: items.length,
      PENDING: items.filter((i) => i.status === 'PENDING').length,
      IN_PREPARATION: items.filter((i) => i.status === 'IN_PREPARATION').length,
      READY: items.filter((i) => i.status === 'READY').length,
    };
  });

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

  /** Server-clock "now": the device clock corrected by the offset taken at the last refresh. */
  #serverNow(): number {
    return this.#now() + this.kitchen.serverOffsetMs();
  }

  /**
   * Time a dish has taken since its command was sent. A dish still being worked on keeps counting; a READY one is
   * frozen at its `readyAt` (the moment it was marked ready), so it never grows again.
   */
  protected itemElapsedMs(ticket: KitchenTicket, item: KitchenItem): number {
    const sent = Date.parse(ticket.sentAt);
    const end = item.status === 'READY' && item.readyAt ? Date.parse(item.readyAt) : this.#serverNow();
    return end - sent;
  }

  protected itemTimer(ticket: KitchenTicket, item: KitchenItem): string {
    return formatElapsed(this.itemElapsedMs(ticket, item));
  }

  /** A command is finished when every one of its dishes is READY: its clock stops at the last one. */
  protected finished(ticket: VisibleTicket): boolean {
    return ticket.all.length > 0 && ticket.all.every((i) => i.status === 'READY');
  }

  protected elapsedMs(ticket: VisibleTicket): number {
    if (this.finished(ticket)) {
      const last = Math.max(...ticket.all.map((i) => Date.parse(i.readyAt ?? '') || 0));
      if (last > 0) {
        return last - Date.parse(ticket.sentAt);
      }
    }
    return this.#serverNow() - Date.parse(ticket.sentAt);
  }

  protected timer(ticket: VisibleTicket): string {
    return formatElapsed(this.elapsedMs(ticket));
  }

  protected age(ticket: VisibleTicket): TicketAge | 'done' {
    return this.finished(ticket) ? 'done' : ticketAge(this.elapsedMs(ticket));
  }

  protected label(status: KitchenStatus): string {
    return status === 'PENDING' ? 'Pendiente' : status === 'IN_PREPARATION' ? 'En preparación' : 'Listo';
  }

  protected alertText(item: KitchenItem): string {
    if (!item.alert) {
      return '';
    }
    return `${item.alert.status === 'RECEIVED' ? 'Mesero avisado y enterado' : 'Mesero avisado'}: ${item.alert.recipient}`;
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

  /** `PENDING → IN_PREPARATION → READY`. The screen changes only after the server confirms; a failure leaves it as it was. */
  protected async advance(item: KitchenItem): Promise<void> {
    if (item.status === 'READY' || this.isBusy(item.id)) {
      return; // a double tap, or a dish already ready, sends nothing
    }
    this.#setBusy(item.id, true);
    this.error.set('');
    try {
      await this.kitchen.change(item.id, item.status, item.status === 'PENDING' ? 'IN_PREPARATION' : 'READY');
    } catch (e) {
      // A stale click (another cook moved it first) is a 409: show the server's message and reload the board.
      this.error.set(problemMessage(e, 'No se pudo cambiar el estado del plato.'));
      await this.kitchen.refresh();
    } finally {
      this.#setBusy(item.id, false);
    }
  }
}
