import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Pager } from '../../shared/pager/pager';
import { createPaging } from '../../shared/pager/paging';
import { problemMessage } from '../../core/http/problem';
import { AuthService } from '../../core/auth/auth.service';
import { ACCOUNT_STATUS_LABELS, ADMIN_CANCELLABLE, AccountStatus, CancelTarget, ITEM_STATUS_LABELS, ItemStatus, formatCop } from '../accounts/accounts.model';
import { CancelItemDialog } from '../accounts/cancel-item-dialog';
import { Order, OrderItem, formatWhen } from './orders.model';
import { OrdersService } from './orders.service';

export const RANGE_ORDER = 'La fecha inicial no puede ser posterior a la final.';
export const TABLE_INVALID = 'La mesa debe ser un número entero positivo.';

/** Today as 'YYYY-MM-DD' in local time. */
export function today(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** "Pedidos" (admin): supervise commands and dishes by day, table and dish status. Read-only. */
@Component({
  selector: 'app-orders-page',
  imports: [RouterLink, Pager, CancelItemDialog],
  templateUrl: './orders-page.html',
  styleUrl: './orders-page.scss',
})
export class OrdersPage implements OnInit {
  readonly #service = inject(OrdersService);
  readonly #auth = inject(AuthService);

  protected readonly from = signal(today());
  protected readonly to = signal(today());
  protected readonly table = signal('');
  protected readonly status = signal<ItemStatus | ''>('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly orders = signal<readonly Order[]>([]);
  /** Counts each query, so a new search starts on page 1 while a reload keeps it. */
  protected readonly queried = signal(0);
  protected readonly paging = createPaging(() => this.orders(), () => this.queried());
  protected readonly truncated = signal(false);
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());
  protected readonly cancelTarget = signal<CancelTarget | null>(null);

  protected readonly itemLabels = ITEM_STATUS_LABELS;
  protected readonly statuses = Object.keys(ITEM_STATUS_LABELS) as ItemStatus[];
  protected readonly money = formatCop;
  protected readonly when = formatWhen;

  ngOnInit(): void {
    void this.load();
  }

  /** Only decides whether to show the action (admin, account `OPEN`, dish not yet delivered); the server decides. */
  protected canCancel(order: Order, item: OrderItem): boolean {
    return this.#auth.role() === 'ADMIN' && order.accountStatus === 'OPEN' && ADMIN_CANCELLABLE.includes(item.status);
  }

  protected askCancel(order: Order, item: OrderItem): void {
    this.cancelTarget.set({ id: item.id, product: item.product, quantity: item.quantity, tableNumber: order.tableNumber });
  }

  /** Reloads with the same filters, keeping the open details and the page. */
  protected async onCancelled(): Promise<void> {
    this.cancelTarget.set(null);
    try {
      const page = await this.#service.search({
        from: this.from(), to: this.to(), table: this.table().trim() ? Number(this.table().trim()) : undefined, status: this.status() || undefined,
      });
      this.orders.set(page.orders);
      this.truncated.set(page.truncated);
      this.error.set('');
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudieron cargar los pedidos.'));
    }
  }

  protected accountLabel(status: string): string {
    return ACCOUNT_STATUS_LABELS[status as AccountStatus] ?? status;
  }

  protected onInput(target: 'from' | 'to' | 'table', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  protected onStatus(event: Event): void {
    this.status.set((event.target as HTMLSelectElement).value as ItemStatus | '');
  }

  protected toggle(commandId: number): void {
    const next = new Set(this.expanded());
    if (!next.delete(commandId)) next.add(commandId);
    this.expanded.set(next);
  }

  protected orderTotal(order: Order): number {
    return order.items.filter((i) => i.status !== 'CANCELLED').reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  }

  protected async load(): Promise<void> {
    this.formError.set('');
    const from = this.from();
    const to = this.to();
    if (from && to && from > to) {
      this.formError.set(RANGE_ORDER);
      return;
    }
    const tableText = this.table().trim();
    const table = tableText ? Number(tableText) : undefined;
    if (table !== undefined && (!Number.isInteger(table) || table < 1)) {
      this.formError.set(TABLE_INVALID);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.#service.search({ from, to, table, status: this.status() || undefined });
      this.orders.set(page.orders);
      this.queried.update((n) => n + 1);
      this.truncated.set(page.truncated);
      this.expanded.set(new Set());
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudieron cargar los pedidos.'));
    } finally {
      this.loading.set(false);
    }
  }
}
