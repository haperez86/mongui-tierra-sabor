import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Pager } from '../../shared/pager/pager';
import { DEFAULT_PAGE_SIZE } from '../../shared/pager/paging';
import { problemMessage } from '../../core/http/problem';
import { AuthService } from '../../core/auth/auth.service';
import { ACCOUNT_STATUS_LABELS, ADMIN_CANCELLABLE, AccountStatus, CancelTarget, ITEM_STATUS_LABELS, ItemStatus, formatCop } from '../accounts/accounts.model';
import { CancelItemDialog } from '../accounts/cancel-item-dialog';
import { Order, OrderItem, OrderQuery, formatWhen } from './orders.model';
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
  protected readonly page = signal(0);
  protected readonly size = signal<number>(DEFAULT_PAGE_SIZE);
  protected readonly total = signal(0);
  /** The filters of the last query: changing page or size keeps them even if the form was edited afterwards. */
  readonly #applied = signal<Omit<OrderQuery, 'page' | 'size'>>({});
  /** Discards the answer of a request that a newer one has replaced. */
  #requestId = 0;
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

  /** Reloads the current page with the applied filters, keeping the open details; steps back if the page ran out. */
  protected async onCancelled(): Promise<void> {
    this.cancelTarget.set(null);
    const expanded = this.expanded();
    await this.#fetch(this.page(), this.size());
    if (!this.error()) this.expanded.set(expanded);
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

  /** Applies the form filters and shows page 1. */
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
    this.#applied.set({ from, to, table, status: this.status() || undefined });
    this.expanded.set(new Set());
    await this.#fetch(0, this.size());
  }

  /** Page change from the pager: same filters, no duplicate request while one is in flight. */
  protected async goTo(page: number): Promise<void> {
    if (this.loading()) return;
    this.expanded.set(new Set());
    await this.#fetch(page, this.size());
  }

  protected async setSize(size: number): Promise<void> {
    if (this.loading()) return;
    this.size.set(size);
    this.expanded.set(new Set());
    await this.#fetch(0, size);
  }

  async #fetch(page: number, size: number): Promise<void> {
    const id = ++this.#requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.#service.search({ ...this.#applied(), page, size });
      if (id !== this.#requestId) return;
      // The last orders of the final page were cancelled away or filtered out: show the new last page.
      if (result.orders.length === 0 && result.totalElements > 0 && page > 0) {
        await this.#fetch(Math.max(0, result.totalPages - 1), size);
        return;
      }
      this.orders.set(result.orders);
      this.page.set(result.page);
      this.total.set(result.totalElements);
    } catch (e) {
      if (id === this.#requestId) this.error.set(problemMessage(e, 'No se pudieron cargar los pedidos.'));
    } finally {
      if (id === this.#requestId) this.loading.set(false);
    }
  }
}
