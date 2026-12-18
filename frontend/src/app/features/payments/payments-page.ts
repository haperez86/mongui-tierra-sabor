import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { problemMessage } from '../../core/http/problem';
import { problemCode } from '../../shared/forms/problem-code';
import { ACCOUNT_STATUS_LABELS, Account, AccountDetail, ITEM_STATUS_LABELS, formatCop } from '../accounts/accounts.model';
import { newIdempotencyKey } from '../accounts/cart';
import {
  PAYMENT_ERROR_MESSAGES,
  PAYMENT_FAILED_MESSAGE,
  PAYMENT_FORBIDDEN_MESSAGE,
  PaymentLine,
  PaymentMethod,
  PaymentReceipt,
  PaymentResult,
  REFERENCE_MAX,
  ReferenceRule,
  referenceRule,
} from './payments.model';
import { RestaurantIdentity } from '../restaurant/restaurant-identity';
import { CASHIER_STATUS, clockOf, dateTimeOf, elapsedLabel, filterAccounts, waitersOf } from './accounts-view';
import { MyActivity } from './my-activity';
import { PaymentReceiptTicket } from './payment-receipt';
import { PaymentsService } from './payments.service';

/** Refresh period of the list of accounts to collect (no live channel for the cashier in E7 minimum). */
export const REFRESH_MS = 20_000;

interface FormLine {
  /** Local id of the line. */
  readonly lid: number;
  readonly method: string;
  /** What the cashier typed; parsed only to validate and to send. */
  readonly amount: string;
  /** Reference of THIS line's transaction; it belongs to the line and is cleared when the line changes method. */
  readonly reference: string;
}

interface Paid {
  readonly result: PaymentResult;
  readonly tableNumber: number;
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

/** "Cobros" (E7): accounts waiting to be paid, the detail of one, the payment with one or more methods, and the result. */
@Component({
  selector: 'app-payments-page',
  imports: [PaymentReceiptTicket, MyActivity],
  templateUrl: './payments-page.html',
  styleUrl: './payments-page.scss',
})
export class PaymentsPage implements OnInit {
  readonly #payments = inject(PaymentsService);
  protected readonly restaurant = inject(RestaurantIdentity);

  protected readonly pending = signal<readonly Account[]>([]);
  protected readonly loading = signal(true);
  protected readonly listError = signal('');
  protected readonly notice = signal('');
  protected readonly account = signal<AccountDetail | null>(null);
  protected readonly opening = signal(false);
  protected readonly methods = signal<readonly PaymentMethod[]>([]);
  protected readonly lines = signal<readonly FormLine[]>([]);
  protected readonly sending = signal(false);
  protected readonly serverError = signal('');
  protected readonly paid = signal<Paid | null>(null);
  protected readonly statusLabels = ACCOUNT_STATUS_LABELS;
  protected readonly itemLabels = ITEM_STATUS_LABELS;
  protected readonly money = formatCop;
  protected readonly cashierStatus = CASHIER_STATUS;
  protected readonly clock = clockOf;
  protected readonly dateTime = dateTimeOf;
  /** Search box text and the waiter quick filter of the list of accounts. */
  protected readonly query = signal('');
  protected readonly waiterFilter = signal<string | null>(null);
  /** Ticks every 30 s so the elapsed time of each card stays current. */
  protected readonly now = signal(Date.now());
  /** The cashier pressed "Registrar pago y cerrar cuenta" and has to confirm. */
  protected readonly confirming = signal(false);
  protected readonly visible = computed(() => filterAccounts(this.pending(), this.query(), this.waiterFilter()));
  protected readonly waiters = computed(() => waitersOf(this.pending()));
  protected readonly itemCount = computed(() =>
    (this.account()?.commands ?? []).reduce((n, c) => n + c.items.filter((i) => i.status !== 'CANCELLED').reduce((m, i) => m + i.quantity, 0), 0),
  );
  protected readonly referenceMax = REFERENCE_MAX;

  /** Identifies the CURRENT body: it changes whenever the lines or the loaded version change, never on a plain retry. */
  readonly #key = signal(newIdempotencyKey());
  #nextLid = 1;

  /** Total 0: nothing to split, the account is closed with no lines. */
  protected readonly free = computed(() => this.account()?.total === 0);
  protected readonly amounts = computed(() => this.lines().map((l) => parseAmount(l.amount)));
  protected readonly sum = computed(() => this.amounts().reduce<number>((acc, a) => acc + (a ?? 0), 0));
  protected readonly difference = computed(() => (this.account()?.total ?? 0) - this.sum());
  /** Cash the customer handed over (optional). Sent with the CASH line; the server validates it and computes the change. */
  protected readonly received = signal('');
  protected readonly cashLine = computed(() => {
    const i = this.lines().findIndex((l) => l.method === 'CASH');
    return i < 0 ? null : { applied: this.amounts()[i] };
  });
  protected readonly receivedAmount = computed(() => parseAmount(this.received()));
  /** `null` while there is nothing to compute; negative means the customer gave less than the cash line. */
  protected readonly changeDue = computed<number | null>(() => {
    const cash = this.cashLine();
    const got = this.receivedAmount();
    if (!cash || cash.applied === null || got === null) return null;
    return got - cash.applied;
  });
  /** Typed but unusable (not whole pesos) or below the cash line: the payment is not sent until it is fixed or cleared. */
  protected readonly receivedOk = computed(() => {
    if (!this.cashLine() || this.received().trim() === '') return true;
    const change = this.changeDue();
    return change !== null && change >= 0;
  });
  protected readonly repeated = computed(() => {
    const codes = this.lines().map((l) => l.method);
    return new Set(codes).size !== codes.length;
  });
  protected readonly undelivered = computed(() =>
    (this.account()?.commands ?? []).some((c) => c.items.some((i) => i.status !== 'DELIVERED' && i.status !== 'CANCELLED')),
  );
  protected readonly canAddLine = computed(() => !this.sending() && this.lines().length < this.methods().length);
  protected readonly validation = computed(() => (this.repeated() ? 'Un medio de pago no puede repetirse. Elige medios distintos.' : ''));
  /** A line is incomplete when its method requires a reference and it is empty, or when the reference is too long. */
  protected readonly referencesOk = computed(() =>
    this.lines().every((l) => {
      const text = l.reference.trim();
      return text.length <= REFERENCE_MAX && (this.ruleOf(l.method) !== 'required' || text.length > 0);
    }),
  );
  protected readonly canSubmit = computed(() => {
    if (!this.account() || this.sending()) return false;
    if (this.free()) return this.lines().length === 0;
    return this.lines().length > 0 && this.amounts().every((a) => a !== null) && !this.repeated() && this.referencesOk() && this.receivedOk() && this.difference() === 0;
  });
  protected readonly error = computed(() => this.serverError() || this.validation());

  constructor() {
    const timer = setInterval(() => {
      // Only the idle list is refreshed: never under a payment form or a result.
      if (!this.account() && !this.paid() && !this.loading()) {
        void this.load();
      }
    }, REFRESH_MS);
    const clockTimer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearInterval(clockTimer);
    });
  }

  ngOnInit(): void {
    this.restaurant.ensureLoaded();
    void this.load();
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
    this.listError.set('');
    this.opening.set(true);
    try {
      const [detail, methods] = await Promise.all([this.#payments.detail(id), this.#payments.methods()]);
      this.#show(detail);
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

  /** First step of the payment: ask for confirmation (nothing is sent yet). */
  protected askConfirm(): void {
    if (this.canSubmit()) this.confirming.set(true);
  }

  protected cancelConfirm(): void {
    if (!this.sending()) this.confirming.set(false);
  }

  protected back(): void {
    this.confirming.set(false);
    this.account.set(null);
    this.serverError.set('');
    void this.load();
  }

  protected done(): void {
    this.paid.set(null);
    void this.load();
  }

  protected addLine(): void {
    if (!this.canAddLine()) return;
    const used = new Set(this.lines().map((l) => l.method));
    const method = this.methods().find((m) => !used.has(m.code));
    if (!method) return;
    const remaining = this.difference();
    this.#edit((list) => [...list, { lid: this.#nextLid++, method: method.code, amount: remaining > 0 ? String(remaining) : '', reference: '' }]);
  }

  protected removeLine(lid: number): void {
    this.#edit((list) => list.filter((l) => l.lid !== lid));
  }

  protected setMethod(lid: number, method: string): void {
    // The reference belongs to the transaction of the previous method: it never travels to the new one.
    this.#edit((list) => list.map((l) => (l.lid === lid ? { ...l, method, reference: '' } : l)));
  }

  protected setReference(lid: number, reference: string): void {
    this.#edit((list) => list.map((l) => (l.lid === lid ? { ...l, reference } : l)));
  }

  protected ruleOf(method: string): ReferenceRule {
    return referenceRule(this.methods().find((m) => m.code === method));
  }

  protected setReceived(value: string): void {
    this.received.set(value);
  }

  /** What the server saved for the cash line: applied, received and the change it computed (never the typed values). */
  #handover(result: PaymentResult): CashHandover | null {
    const cash = result.lines.find((l) => l.method === 'CASH');
    if (!cash || cash.cashReceivedAmount === undefined) return null;
    return { received: cash.cashReceivedAmount, applied: cash.amount, change: cash.cashChange ?? cash.cashReceivedAmount - cash.amount };
  }

  protected setAmount(lid: number, amount: string): void {
    this.#edit((list) => list.map((l) => (l.lid === lid ? { ...l, amount } : l)));
  }

  protected inputOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected methodName(code: string): string {
    return this.methods().find((m) => m.code === code)?.name ?? code;
  }

  protected async submit(): Promise<void> {
    const account = this.account();
    if (!account || !this.canSubmit()) return;
    // Each line sends only its own reference, and only when its method takes one.
    const body: PaymentLine[] = this.lines().map((l, i) => {
      const reference = this.ruleOf(l.method) === 'none' ? '' : l.reference.trim();
      const cashReceivedAmount = l.method === 'CASH' ? this.receivedAmount() : null;
      return {
        method: l.method,
        amount: this.amounts()[i] as number,
        ...(reference ? { reference } : {}),
        ...(cashReceivedAmount !== null ? { cashReceivedAmount } : {}),
      };
    });
    this.sending.set(true);
    this.serverError.set('');
    try {
      const result = await this.#payments.pay(account.id, this.#key(), account.version, body);
      const handover = this.#handover(result);
      this.paid.set({
        result,
        cash: handover,
        tableNumber: account.table.number,
        receipt: {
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
      this.account.set(null);
      this.lines.set([]);
      this.received.set('');
      void this.#reloadReceipt(account.id);
    } catch (e) {
      await this.#fail(e, account.id);
    } finally {
      this.sending.set(false);
      this.confirming.set(false);
    }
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

  async #fail(e: unknown, accountId: number): Promise<void> {
    const code = problemCode(e);
    const known = code ? PAYMENT_ERROR_MESSAGES[code] : undefined;
    if (code === 'STALE_ACCOUNT') {
      // The account changed under the cashier: reload it and stay on it, with a new body (new version) and key.
      try {
        this.#show(await this.#payments.detail(accountId));
      } catch {
        // The warning below still tells the cashier to check the account.
      }
      this.serverError.set(known ?? PAYMENT_FAILED_MESSAGE);
      return;
    }
    if (code === 'ACCOUNT_NOT_OPEN' || code === 'CLOSE_NOT_REQUESTED') {
      this.account.set(null);
      this.lines.set([]);
      this.notice.set(known ?? PAYMENT_FAILED_MESSAGE);
      await this.load();
      return;
    }
    if (code === 'CASH_CLOSED') {
      // No open register: the account stays untouched; the administrator has to open it (the cashier cannot).
      this.serverError.set(known ?? PAYMENT_FAILED_MESSAGE);
      return;
    }
    if (known) {
      this.serverError.set(known);
    } else if (e instanceof HttpErrorResponse && e.status === 403) {
      this.serverError.set(PAYMENT_FORBIDDEN_MESSAGE);
    } else {
      // Network failure included: lines and key stay, so retrying the identical body cannot charge twice.
      this.serverError.set(problemMessage(e, PAYMENT_FAILED_MESSAGE));
    }
  }

  #show(detail: AccountDetail): void {
    this.account.set(detail);
    this.confirming.set(false);
    this.lines.set([]);
    this.received.set('');
    this.serverError.set('');
    this.#key.set(newIdempotencyKey());
  }

  /** Any edit of the lines is a different body: new key, and the previous server error no longer applies. */
  #edit(change: (list: readonly FormLine[]) => readonly FormLine[]): void {
    this.lines.update(change);
    this.serverError.set('');
    this.#key.set(newIdempotencyKey());
  }
}

/** Whole pesos, at least 1; anything else is invalid (`null`). */
function parseAmount(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
}
