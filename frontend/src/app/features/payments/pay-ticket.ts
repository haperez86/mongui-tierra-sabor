import { Component, computed, input, output } from '@angular/core';
import { AccountDetail, formatCop } from '../accounts/accounts.model';
import { dateTimeOf } from './accounts-view';

/**
 * Compact on-screen ticket of one account to collect: table, order, date and waiter on top; one line per product
 * ("2 × Ajiaco") with its options below; and a sticky footer with the TOTAL and the "Cobrar" button, always visible.
 * It never shows kitchen status: a cancelled product is left out of the list and noted quietly (it is not charged).
 */
@Component({
  selector: 'app-pay-ticket',
  templateUrl: './pay-ticket.html',
  styleUrl: './pay-ticket.scss',
})
export class PayTicket {
  readonly account = input.required<AccountDetail>();
  /** The cashier cannot start a payment while something else is in flight. */
  readonly busy = input(false);
  readonly back = output<void>();
  readonly charge = output<void>();

  protected readonly money = formatCop;
  protected readonly dateTime = dateTimeOf;

  /** Commands with only their charged (not cancelled) products; commands left empty are dropped. */
  protected readonly commands = computed(() =>
    this.account()
      .commands.map((c) => ({ id: c.id, sequence: c.sequence, items: c.items.filter((i) => i.status !== 'CANCELLED') }))
      .filter((c) => c.items.length > 0),
  );
  protected readonly grouped = computed(() => this.commands().length > 1);
  protected readonly cancelled = computed(() =>
    this.account().commands.reduce((n, c) => n + c.items.filter((i) => i.status === 'CANCELLED').length, 0),
  );
  protected readonly itemCount = computed(() => this.commands().reduce((n, c) => n + c.items.reduce((m, i) => m + i.quantity, 0), 0));
  protected readonly undelivered = computed(() =>
    this.account().commands.some((c) => c.items.some((i) => i.status !== 'DELIVERED' && i.status !== 'CANCELLED')),
  );
}
