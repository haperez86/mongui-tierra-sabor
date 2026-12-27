import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { watchRealtime } from '../../core/realtime/watch-realtime';
import { Account, AccountDetail, formatCop } from '../accounts/accounts.model';
import { PaymentMethod, PaymentReceipt, PaymentResult } from './payments.model';
import { RestaurantIdentity } from '../restaurant/restaurant-identity';
import { CASHIER_STATUS, clockOf, elapsedLabel, filterAccounts, sortPending, waitersOf } from './accounts-view';
import { MyActivity } from './my-activity';
import { PaySheet } from './pay-sheet';
import { PayTicket } from './pay-ticket';
import { PaymentReceiptTicket } from './payment-receipt';
import { PaymentsService } from './payments.service';

/** Refresh period of the list of accounts to collect (no live channel for the cashier in E7 minimum). */
export const REFRESH_MS = 20_000;

export type CobrosTab = 'pending' | 'history';

interface Paid {
  readonly result: PaymentResult;
  readonly tableNumber: number;
  readonly accountTotal: number;
  /** Partial payments registered before this one; 0 without them. */
  readonly paidBefore: number;
  /** What the receipt prints: first built from the saved payment the server returned, then re-read from `GET /payment`. */
  readonly receipt: PaymentReceipt;
  /** The cash line as the server saved it (applied, received, change); null when there is no cash line or no saved received. */
  readonly cash: CashHandover | null;
}

interface CashHandover {
  readonly received: number;
  readonly applied: number;
  readonly change: number;
}

/**
 * "Cobros" (E7) in two tabs: "Por cobrar" (accounts waiting for the cashier, the compact ticket and the payment step) and
 * "Historial" (the cashier's own payments). The payment itself lives in `PaySheet`; this page owns the list and the result.
 */
@Component({
  selector: 'app-payments-page',
  imports: [PaymentReceiptTicket, MyActivity, PayTicket, PaySheet],
  templateUrl: './payments-page.html',
  styleUrl: './payments-page.scss',
})
export class PaymentsPage implements OnInit {
  readonly #payments = inject(PaymentsService);
  readonly #router = inject(Router);
  readonly #route = inject(ActivatedRoute);
  protected readonly restaurant = inject(RestaurantIdentity);

  protected readonly tab = signal<CobrosTab>(this.#route.snapshot.queryParamMap.get('tab') === 'historial' ? 'history' : 'pending');
  protected readonly pending = signal<readonly Account[]>([]);
  protected readonly loading = signal(true);
  protected readonly listError = signal('');
  protected readonly notice = signal('');
  protected readonly account = signal<AccountDetail | null>(null);
  protected readonly opening = signal(false);
  protected readonly methods = signal<readonly PaymentMethod[]>([]);
  protected readonly paying = signal(false);
  protected readonly paid = signal<Paid | null>(null);
  /** Final receipt of an account closed with "Cerrar cuenta", offered next to the notice. */
  protected readonly finalReceipt = signal<PaymentReceipt | null>(null);
  protected readonly money = formatCop;
  protected readonly cashierStatus = CASHIER_STATUS;
  protected readonly clock = clockOf;
  /** Search box text and the waiter quick filter of the list of accounts. */
  protected readonly query = signal('');
  protected readonly waiterFilter = signal<string | null>(null);
  /** Ticks every 30 s so the elapsed time of each card stays current. */
  protected readonly now = signal(Date.now());
  /** Requested accounts first, then the oldest first. */
  protected readonly visible = computed(() => sortPending(filterAccounts(this.pending(), this.query(), this.waiterFilter())));
  protected readonly waiters = computed(() => waitersOf(this.pending()));

  constructor() {
    const timer = setInterval(() => {
      // Only the idle list is refreshed: never under a payment step or a result.
      if (!this.account() && !this.paid() && !this.loading()) {
        void this.load();
      }
    }, REFRESH_MS);
    const clockTimer = setInterval(() => this.now.set(Date.now()), 30_000);
    // A released table leaves the list at once; never under a payment step or a result (as the timer above).
    watchRealtime({
      // The account open in the payment step was cancelled by a release: it can no longer be charged.
      onReleased: (event) => {
        if (this.account()?.id === event.accountId) {
          this.account.set(null);
          this.notice.set(`La mesa ${event.table} fue liberada: la cuenta se canceló y ya no se puede cobrar.`);
        }
      },
      reload: () => {
        if (!this.account() && !this.paid()) {
          void this.load();
        }
      },
    });
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearInterval(clockTimer);
    });
  }

  ngOnInit(): void {
    this.restaurant.ensureLoaded();
    void this.load();
  }

  protected setTab(tab: CobrosTab): void {
    this.tab.set(tab);
    void this.#router
      .navigate([], { relativeTo: this.#route, queryParams: { tab: tab === 'history' ? 'historial' : null }, queryParamsHandling: 'merge', replaceUrl: true })
      .catch(() => undefined);
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.listError.set('');
    try {
      this.pending.set(await this.#payments.pending());
    } catch (e) {
      this.listError.set(problemMessage(e, 'No se pudieron cargar las cuentas por cobrar.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected async refresh(): Promise<void> {
    this.notice.set('');
    await this.load();
  }

  protected async open(id: number): Promise<void> {
    this.notice.set('');
    this.finalReceipt.set(null);
    this.listError.set('');
    this.opening.set(true);
    try {
      const [detail, methods] = await Promise.all([this.#payments.detail(id), this.#payments.methods()]);
      this.account.set(detail);
      this.methods.set(methods);
    } catch (e) {
      this.listError.set(problemMessage(e, 'No se pudo cargar la cuenta.'));
    } finally {
      this.opening.set(false);
    }
  }

  protected elapsed(openedAt: string): string {
    return elapsedLabel(openedAt, this.now());
  }

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected setWaiter(name: string | null): void {
    this.waiterFilter.set(name);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.waiterFilter.set(null);
  }

  protected inputOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected back(): void {
    this.paying.set(false);
    this.account.set(null);
    void this.load();
  }

  protected done(): void {
    this.paid.set(null);
    void this.load();
  }

  /** The payment step reported a registered payment: show the result and re-read the saved receipt. */
  protected onPaid(result: PaymentResult): void {
    const account = this.account();
    if (!account) return;
    this.paid.set({
      result,
      cash: handoverOf(result),
      tableNumber: account.table.number,
      accountTotal: account.total,
      paidBefore: account.paid ?? 0,
      receipt: {
        ...(account.paid ? { accountTotal: account.total, paidBefore: account.paid } : {}),
        paymentId: result.paymentId,
        ticketNumber: account.ticketNumber,
        tableNumber: account.table.number,
        total: result.total,
        paidAt: result.paidAt,
        lines: result.lines.map((l) => ({
          method: l.method,
          methodName: this.methodName(l.method),
          amount: l.amount,
          ...(l.reference ? { reference: l.reference } : {}),
          ...(l.cashReceivedAmount !== undefined ? { cashReceivedAmount: l.cashReceivedAmount, cashChange: l.cashChange ?? l.cashReceivedAmount - l.amount } : {}),
        })),
      },
    });
    this.paying.set(false);
    this.account.set(null);
    void this.#reloadReceipt(account.id);
  }

  /** The sheet read the account again (after a partial payment, for one): its row in the list follows. */
  protected onRefreshed(detail: AccountDetail): void {
    this.account.set(detail);
    const { total, paid, balance, version } = detail;
    this.pending.update((list) => list.map((a) => (a.id === detail.id ? { ...a, total, paid, balance, version } : a)));
  }

  /** The partial payments covered the total and the account was closed without a new payment. */
  protected async onSettled(): Promise<void> {
    const account = this.account();
    if (!account) return;
    this.onGone(`Cuenta cerrada: la mesa ${account.table.number} quedó libre.`);
    try {
      this.finalReceipt.set(await this.#payments.receipt(account.id));
    } catch {
      this.finalReceipt.set(null);
    }
  }

  /** The account is no longer payable (already closed or no longer requested): back to the refreshed list with a notice. */
  protected onGone(message: string): void {
    this.paying.set(false);
    this.account.set(null);
    this.notice.set(message);
    void this.load();
  }

  protected methodName(code: string): string {
    return this.methods().find((m) => m.code === code)?.name ?? code;
  }

  /** The receipt is re-read from what the server saved; if that fails, the one built from the payment answer stays. */
  async #reloadReceipt(accountId: number): Promise<void> {
    try {
      const receipt = await this.#payments.receipt(accountId);
      this.paid.update((p) => (p && p.receipt.paymentId === receipt.paymentId ? { ...p, receipt } : p));
    } catch {
      // Keep the receipt built from the payment answer.
    }
  }

  protected printReceipt(): void {
    window.print();
  }
}

/** What the server saved for the cash line: applied, received and the change it computed (never the typed values). */
function handoverOf(result: PaymentResult): CashHandover | null {
  const cash = result.lines.find((l) => l.method === 'CASH');
  if (!cash || cash.cashReceivedAmount === undefined) return null;
  return { received: cash.cashReceivedAmount, applied: cash.amount, change: cash.cashChange ?? cash.cashReceivedAmount - cash.amount };
}
