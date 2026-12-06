import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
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
  PaymentResult,
} from './payments.model';
import { PaymentsService } from './payments.service';

/** Refresh period of the list of accounts to collect (no live channel for the cashier in E7 minimum). */
export const REFRESH_MS = 20_000;

interface FormLine {
  /** Local id of the line. */
  readonly lid: number;
  readonly method: string;
  /** What the cashier typed; parsed only to validate and to send. */
  readonly amount: string;
}

interface Paid {
  readonly result: PaymentResult;
  readonly tableNumber: number;
}

/** "Cobros" (E7): accounts waiting to be paid, the detail of one, the payment with one or more methods, and the result. */
@Component({
  selector: 'app-payments-page',
  imports: [RouterLink],
  templateUrl: './payments-page.html',
  styleUrl: './payments-page.scss',
})
export class PaymentsPage implements OnInit {
  readonly #payments = inject(PaymentsService);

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
  /** The last payment failed because no cash register is open (CASH_CLOSED). */
  protected readonly cashClosed = signal(false);
  protected readonly paid = signal<Paid | null>(null);
  protected readonly statusLabels = ACCOUNT_STATUS_LABELS;
  protected readonly itemLabels = ITEM_STATUS_LABELS;
  protected readonly money = formatCop;

  /** Identifies the CURRENT body: it changes whenever the lines or the loaded version change, never on a plain retry. */
  readonly #key = signal(newIdempotencyKey());
  #nextLid = 1;

  /** Total 0: nothing to split, the account is closed with no lines. */
  protected readonly free = computed(() => this.account()?.total === 0);
  protected readonly amounts = computed(() => this.lines().map((l) => parseAmount(l.amount)));
  protected readonly sum = computed(() => this.amounts().reduce<number>((acc, a) => acc + (a ?? 0), 0));
  protected readonly difference = computed(() => (this.account()?.total ?? 0) - this.sum());
  protected readonly repeated = computed(() => {
    const codes = this.lines().map((l) => l.method);
    return new Set(codes).size !== codes.length;
  });
  protected readonly undelivered = computed(() =>
    (this.account()?.commands ?? []).some((c) => c.items.some((i) => i.status !== 'DELIVERED' && i.status !== 'CANCELLED')),
  );
  protected readonly canAddLine = computed(() => !this.sending() && this.lines().length < this.methods().length);
  protected readonly validation = computed(() => (this.repeated() ? 'Un medio de pago no puede repetirse. Elige medios distintos.' : ''));
  protected readonly canSubmit = computed(() => {
    if (!this.account() || this.sending()) return false;
    if (this.free()) return this.lines().length === 0;
    return this.lines().length > 0 && this.amounts().every((a) => a !== null) && !this.repeated() && this.difference() === 0;
  });
  protected readonly error = computed(() => this.serverError() || this.validation());

  constructor() {
    const timer = setInterval(() => {
      // Only the idle list is refreshed: never under a payment form or a result.
      if (!this.account() && !this.paid() && !this.loading()) {
        void this.load();
      }
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  ngOnInit(): void {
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

  protected back(): void {
    this.account.set(null);
    this.serverError.set('');
    this.cashClosed.set(false);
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
    this.#edit((list) => [...list, { lid: this.#nextLid++, method: method.code, amount: remaining > 0 ? String(remaining) : '' }]);
  }

  protected removeLine(lid: number): void {
    this.#edit((list) => list.filter((l) => l.lid !== lid));
  }

  protected setMethod(lid: number, method: string): void {
    this.#edit((list) => list.map((l) => (l.lid === lid ? { ...l, method } : l)));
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
    const body: PaymentLine[] = this.lines().map((l, i) => ({ method: l.method, amount: this.amounts()[i] as number }));
    this.sending.set(true);
    this.serverError.set('');
    this.cashClosed.set(false);
    try {
      const result = await this.#payments.pay(account.id, this.#key(), account.version, body);
      this.paid.set({ result, tableNumber: account.table.number });
      this.account.set(null);
      this.lines.set([]);
    } catch (e) {
      await this.#fail(e, account.id);
    } finally {
      this.sending.set(false);
    }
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
      // No open register: the account stays untouched and the cashier is sent to open it.
      this.cashClosed.set(true);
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
    this.lines.set([]);
    this.serverError.set('');
    this.cashClosed.set(false);
    this.#key.set(newIdempotencyKey());
  }

  /** Any edit of the lines is a different body: new key, and the previous server error no longer applies. */
  #edit(change: (list: readonly FormLine[]) => readonly FormLine[]): void {
    this.lines.update(change);
    this.serverError.set('');
    this.cashClosed.set(false);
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
