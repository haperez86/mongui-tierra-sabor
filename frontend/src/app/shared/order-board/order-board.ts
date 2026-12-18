import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { ItemStatus } from '../../features/accounts/accounts.model';
import { Icon } from '../icons/icon';
import { BoardItem, BoardTicket, buildColumns } from './order-board.model';
import { ACTIVE_STATUSES, CLOSED_STATUSES, STATUS_META } from './status-meta';
import { TicketCard } from './ticket-card';

/**
 * Kanban board by dish state, shared by the kitchen and the admin screens. From 1024px the columns sit side by side;
 * below that a tab bar (with a count badge per state) shows one column at a time, so there is no horizontal scroll.
 * Closed states (delivered, cancelled) stay collapsed behind a toggle when `closedStatuses` is given.
 */
@Component({
  selector: 'app-order-board',
  imports: [Icon, TicketCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-board.html',
  styleUrl: './order-board.scss',
})
export class OrderBoard {
  readonly tickets = input.required<readonly BoardTicket[]>();
  readonly nowMs = input.required<number>();
  readonly statuses = input<readonly ItemStatus[]>(ACTIVE_STATUSES);
  /** Columns hidden until the user asks for them; empty means no toggle. */
  readonly closedStatuses = input<readonly ItemStatus[]>([]);
  readonly loading = input(false);
  readonly busyIds = input<ReadonlySet<number>>(new Set());
  readonly allowAdvance = input(false);
  readonly allowRevert = input(false);
  readonly canCancel = input<(item: BoardItem, ticket: BoardTicket) => boolean>(() => false);

  readonly advance = output<BoardItem>();
  readonly revert = output<BoardItem>();
  readonly cancelItem = output<{ ticket: BoardTicket; item: BoardItem }>();

  protected readonly selected = signal<ItemStatus | null>(null);
  protected readonly showClosed = signal(false);
  protected readonly meta = STATUS_META;

  protected readonly columns = computed(() => {
    const statuses = this.showClosed() ? [...this.statuses(), ...this.closedStatuses()] : this.statuses();
    return buildColumns(this.tickets(), statuses);
  });
  /** Dishes sitting in the collapsed states, shown on the toggle. */
  protected readonly closedCount = computed(() =>
    buildColumns(this.tickets(), this.closedStatuses()).reduce((n, c) => n + c.count, 0),
  );
  /** The tab on screen: the user's choice while it exists, otherwise the first column. */
  protected readonly active = computed<ItemStatus>(() => {
    const cols = this.columns();
    const chosen = this.selected();
    return chosen && cols.some((c) => c.status === chosen) ? chosen : (cols[0]?.status ?? 'PENDING');
  });

  protected select(status: ItemStatus): void {
    this.selected.set(status);
  }

  protected toggleClosed(): void {
    this.showClosed.update((v) => !v);
  }

  protected emptyText(status: ItemStatus): string {
    return `No hay platos en estado «${STATUS_META[status].label}».`;
  }
}
