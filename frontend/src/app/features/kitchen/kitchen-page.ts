import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { KitchenService } from './kitchen.service';
import { KitchenFilter, KitchenItem, KitchenStatus, KitchenTicket, TicketAge, formatElapsed, ticketAge } from './kitchen.model';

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
  protected readonly busyId = signal<number | null>(null);
  protected readonly error = signal('');
  readonly #now = signal(Date.now());

  /** Tickets with only the dishes the filter lets through; a ticket without any is hidden. */
  protected readonly visible = computed<readonly KitchenTicket[]>(() => {
    const f = this.filter();
    return this.kitchen
      .tickets()
      .map((t) => ({ ...t, items: f === 'ALL' ? t.items : t.items.filter((i) => i.status === f) }))
      .filter((t) => t.items.length > 0);
  });

  constructor() {
    // The timers tick on the device, anchored to the server clock taken at the last refresh.
    const timer = setInterval(() => this.#now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.kitchen.stop();
    });
  }

  ngOnInit(): void {
    // The live channel belongs to this screen: it opens with it and closes when it is left.
    this.kitchen.start();
    void this.kitchen.refresh();
  }

  protected elapsedMs(ticket: KitchenTicket): number {
    return this.#now() + this.kitchen.serverOffsetMs() - Date.parse(ticket.sentAt);
  }

  protected timer(ticket: KitchenTicket): string {
    return formatElapsed(this.elapsedMs(ticket));
  }

  protected age(ticket: KitchenTicket): TicketAge {
    return ticketAge(this.elapsedMs(ticket));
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

  protected async advance(item: KitchenItem): Promise<void> {
    if (item.status === 'READY') {
      return;
    }
    this.busyId.set(item.id);
    this.error.set('');
    try {
      await this.kitchen.change(item.id, item.status, item.status === 'PENDING' ? 'IN_PREPARATION' : 'READY');
    } catch (e) {
      // A stale click (another cook moved it first) is a 409: show the server's message and reload the board.
      this.error.set(problemMessage(e, 'No se pudo cambiar el estado del plato.'));
      await this.kitchen.refresh();
    } finally {
      this.busyId.set(null);
    }
  }
}
