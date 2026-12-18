import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatCop } from '../../features/accounts/accounts.model';
import { Icon } from '../icons/icon';
import { BoardItem, BoardTicket, formatElapsed, itemElapsedMs, ticketElapsedMs, ticketFinished, ticketSeverity } from './order-board.model';
import { SEVERITY_META, nextAction, previousStatus } from './status-meta';
import { StatusChip } from './status-chip';

/**
 * One command in one column: table (big), command number, elapsed time (icon + text + color when late), its dishes
 * of this state with quantities and highlighted notes, and ONLY the next action as the main button.
 */
@Component({
  selector: 'app-ticket-card',
  imports: [Icon, RouterLink, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-card.html',
  styleUrl: './ticket-card.scss',
})
export class TicketCard {
  readonly ticket = input.required<BoardTicket>();
  /** Dishes of the whole ticket that belong to this column. */
  readonly items = input.required<readonly BoardItem[]>();
  /** Server-clock "now" in ms. */
  readonly nowMs = input.required<number>();
  readonly busyIds = input<ReadonlySet<number>>(new Set());
  /** Show the next-action button (the kitchen can move dishes; the admin only supervises). */
  readonly allowAdvance = input(false);
  readonly allowRevert = input(false);
  readonly canCancel = input<(item: BoardItem, ticket: BoardTicket) => boolean>(() => false);

  readonly advance = output<BoardItem>();
  readonly revert = output<BoardItem>();
  readonly cancelItem = output<{ ticket: BoardTicket; item: BoardItem }>();

  protected readonly severity = computed(() => ticketSeverity(this.ticket(), this.nowMs()));
  protected readonly severityMeta = computed(() => {
    const s = this.severity();
    return s === 'done' ? null : SEVERITY_META[s];
  });
  protected readonly finished = computed(() => ticketFinished(this.ticket()));
  protected readonly timer = computed(() => {
    const ms = ticketElapsedMs(this.ticket(), this.nowMs());
    return ms === null ? null : formatElapsed(ms);
  });

  protected readonly money = formatCop;

  protected itemTimer(item: BoardItem): string {
    return formatElapsed(itemElapsedMs(this.ticket(), item, this.nowMs()));
  }
  protected next(item: BoardItem) {
    return this.allowAdvance() ? nextAction(item.status) : null;
  }
  protected canRevert(item: BoardItem): boolean {
    return this.allowRevert() && previousStatus(item.status) !== null;
  }
  protected isBusy(item: BoardItem): boolean {
    return this.busyIds().has(item.id);
  }
  protected showItemTimer(item: BoardItem): boolean {
    return item.status !== 'DELIVERED' && item.status !== 'CANCELLED';
  }
}
