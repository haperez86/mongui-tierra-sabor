import { ApplicationRef, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ToastService } from '../../core/notifications/toast.service';
import { AuthService } from '../../core/auth/auth.service';
import { problemMessage } from '../../core/http/problem';
import { AlertsService } from '../../core/alerts/alerts.service';
import { watchRealtime } from '../../core/realtime/watch-realtime';
import {
  ACCOUNT_STATUS_LABELS, ADMIN_CANCELLABLE, AccountDetail, AccountItem, CancelTarget, ITEM_STATUS_LABELS, ItemStatus, SendResult, formatCop,
} from './accounts.model';
import { AccountsService } from './accounts.service';
import { CancelItemDialog } from './cancel-item-dialog';
import { CommandTicket } from './command-ticket';
import { OrderDialog } from './order-dialog';

/** Account detail: commands and dishes with their state, deliver, request close / reopen, add dishes. */
@Component({
  selector: 'app-account-page',
  imports: [RouterLink, OrderDialog, CommandTicket, CancelItemDialog],
  host: { '(window:afterprint)': 'printingId.set(null)' },
  templateUrl: './account-page.html',
  styleUrl: './account-page.scss',
})
export class AccountPage implements OnInit {
  /** Bound from the route `cuentas/:id`. */
  readonly id = input.required<string>();

  readonly #accounts = inject(AccountsService);
  readonly #alerts = inject(AlertsService);
  readonly #auth = inject(AuthService);
  readonly #app = inject(ApplicationRef);
  readonly #router = inject(Router);
  readonly #toast = inject(ToastService);

  protected readonly account = signal<AccountDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly busy = signal(false);
  protected readonly confirmingClose = signal(false);
  protected readonly ordering = signal(false);
  /** Command whose kitchen ticket is being printed; only that ticket is visible in the print layout. */
  protected readonly printingId = signal<number | null>(null);
  protected readonly accountLabels = ACCOUNT_STATUS_LABELS;
  protected readonly itemLabels = ITEM_STATUS_LABELS;
  protected readonly money = formatCop;
  /** The administrator only supervises: ordering, delivering, closing and reopening stay with the waiter. */
  protected readonly supervising = computed(() => this.#auth.role() === 'ADMIN');
  protected readonly canOrder = computed(() => !this.supervising() && this.account()?.status === 'OPEN');
  /** Dish awaiting the cancel confirmation. */
  protected readonly cancelTarget = signal<CancelTarget | null>(null);

  /**
   * Only decides whether to show the action; the server is the authority. The waiter cancels `PENDING` dishes of
   * their own account, the administrator `PENDING`, `IN_PREPARATION` and `READY`; always with the account `OPEN`.
   */
  protected canCancel(status: ItemStatus): boolean {
    const account = this.account();
    if (account?.status !== 'OPEN') return false;
    const role = this.#auth.role();
    if (role === 'ADMIN') return ADMIN_CANCELLABLE.includes(status);
    return role === 'WAITER' && status === 'PENDING' && account.waiterId === this.#auth.user()?.id;
  }

  protected askCancel(item: AccountItem): void {
    const table = this.account()?.table.number ?? 0;
    this.cancelTarget.set({ id: item.id, product: item.product, quantity: item.quantity, tableNumber: table });
  }

  protected async onCancelled(): Promise<void> {
    this.cancelTarget.set(null);
    await this.#alerts.refresh();
    await this.load();
  }

  constructor() {
    watchRealtime({
      // The account of the screen was cancelled by a release: there is nothing left to operate, back to the list.
      onReleased: (event) => {
        if (event.accountId === Number(this.id())) {
          this.#toast.info(`La mesa ${event.table} fue liberada: la cuenta se canceló.`);
          void this.#router.navigate(['/cuentas']);
        }
      },
      reload: () => void this.load(),
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.account.set(await this.#accounts.detail(Number(this.id())));
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo cargar la cuenta.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** Marks the command's ticket, renders it and opens the print dialog (80 mm thermal layout). */
  protected printCommand(commandId: number): void {
    this.printingId.set(commandId);
    this.#app.tick();
    window.print();
  }

  protected async deliver(itemId: number): Promise<void> {
    await this.#act(async () => {
      await this.#accounts.deliver(itemId);
      await this.#alerts.refresh();
      await this.load();
    }, 'No se pudo marcar como entregado.');
  }

  protected async requestClose(): Promise<void> {
    await this.#act(async () => {
      await this.#accounts.requestClose(Number(this.id()));
      this.confirmingClose.set(false);
      await this.load();
    }, 'No se pudo solicitar el cierre.');
  }

  protected async reopen(): Promise<void> {
    await this.#act(async () => {
      await this.#accounts.reopen(Number(this.id()));
      await this.load();
    }, 'No se pudo reabrir la cuenta.');
  }

  protected onSent(_: SendResult): void {
    this.ordering.set(false);
    void this.load();
  }

  async #act(action: () => Promise<void>, fallback: string): Promise<void> {
    this.busy.set(true);
    this.actionError.set('');
    try {
      await action();
    } catch (e) {
      this.actionError.set(problemMessage(e, fallback));
    } finally {
      this.busy.set(false);
    }
  }
}
