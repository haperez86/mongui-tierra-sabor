import { Component, computed, input } from '@angular/core';
import { AccountCommand } from './accounts.model';

const WHEN = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Bogota' });

/**
 * Kitchen ticket for one command, laid out for an 80 mm thermal printer. It is always in the DOM but hidden on screen:
 * only the one marked `active` is shown when printing, and the rest of the page is hidden (`.no-print`).
 */
@Component({
  selector: 'app-command-ticket',
  host: { '[class.active]': 'active()', 'aria-hidden': 'true' },
  templateUrl: './command-ticket.html',
  styleUrl: './command-ticket.scss',
})
export class CommandTicket {
  readonly command = input.required<AccountCommand>();
  readonly tableNumber = input.required<number>();
  readonly ticketNumber = input.required<number>();
  readonly active = input(false);

  /** Cancelled dishes are not cooked, so they are not printed. */
  protected readonly items = computed(() => this.command().items.filter((i) => i.status !== 'CANCELLED'));
  protected readonly sentAt = computed(() => WHEN.format(new Date(this.command().sentAt)));
}
