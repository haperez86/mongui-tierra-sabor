import { HttpErrorResponse } from '@angular/common/http';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { problemCode } from '../../shared/forms/problem-code';
import { AccountDetail, formatCop } from '../accounts/accounts.model';
import { newIdempotencyKey } from '../accounts/cart';
import {
  PAYMENT_ERROR_MESSAGES,
  PAYMENT_FAILED_MESSAGE,
  PAYMENT_FORBIDDEN_MESSAGE,
  PaymentLine,
  PaymentMethod,
  PaymentResult,
  REFERENCE_MAX,
  ReferenceRule,
  referenceRule,
} from './payments.model';
import { PaymentsService } from './payments.service';

interface FormLine {
  /** Local id of the line. */
  readonly lid: number;
  readonly method: string;
  /** What the cashier typed; parsed only to validate and to send. */
  readonly amount: string;
  /** Reference of THIS line's transaction; it belongs to the line and is cleared when the line changes method. */
  readonly reference: string;
}

/** Quick cash buttons besides "Exacto": common notes, shown only when they cover the cash line. */
export const QUICK_CASH = [50_000, 100_000, 200_000] as const;

/** Whole pesos, at least 1; anything else is invalid (`null`). */
function parseAmount(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
}

/**
 * The payment step of "Cobrar": big method buttons, the cash handed over with quick amounts and the change in large type,
 * optional split between several methods, and the confirmation. A bottom sheet on phones and a modal on desktop.
 * The request (lines, `expectedVersion`, idempotency key) is built exactly as before: a different body is a new key.
 */
@Component({
  selector: 'app-pay-sheet',
  imports: [CdkTrapFocus],
  host: { '(document:keydown.escape)': 'close()' },
  templateUrl: './pay-sheet.html',
  styleUrl: './pay-sheet.scss',
})
export class PaySheet {
  readonly #payments = inject(PaymentsService);

  readonly account = input.required<AccountDetail>();
  readonly methods = input.required<readonly PaymentMethod[]>();
  /** The payment was registered. */
  readonly paid = output<PaymentResult>();
  /** The cashier left the step without paying. */
  readonly closed = output<void>();
  /** The account changed under the cashier (STALE_ACCOUNT): the page shows this fresh detail. */
  readonly refreshed = output<AccountDetail>();
  /** The account is no longer payable: the page goes back to the list with this message. */
  readonly gone = output<string>();

  protected readonly money = formatCop;
  protected readonly referenceMax = REFERENCE_MAX;
  protected readonly quick = QUICK_CASH;
  protected readonly lines = signal<readonly FormLine[]>([]);
  protected readonly sending = signal(false);
  protected readonly serverError = signal('');
  /** The cashier pressed "Cobrar" and has to confirm. */
  protected readonly confirming = signal(false);
  /** Cash the customer handed over (optional). Sent with the CASH line; the server validates it and computes the change. */
  protected readonly received = signal('');

  /** Identifies the CURRENT body: it changes whenever the lines or the loaded version change, never on a plain retry. */
  readonly #key = signal(newIdempotencyKey());
  #nextLid = 1;

  /** Total 0: nothing to split, the account is closed with no lines. */
  protected readonly free = computed(() => this.account().total === 0);
  protected readonly split = computed(() => this.lines().length > 1);
  protected readonly amounts = computed(() => this.lines().map((l) => parseAmount(l.amount)));
  protected readonly sum = computed(() => this.amounts().reduce<number>((acc, a) => acc + (a ?? 0), 0));
  protected readonly difference = computed(() => this.account().total - this.sum());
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
  /** Quick cash amounts: the exact value of the cash line, then the notes that cover it. */
  protected readonly quickAmounts = computed<readonly number[]>(() => {
    const applied = this.cashLine()?.applied;
    if (applied === null || applied === undefined) return [];
    return [applied, ...QUICK_CASH.filter((n) => n > applied)];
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
    if (this.sending()) return false;
    if (this.free()) return this.lines().length === 0;
    return this.lines().length > 0 && this.amounts().every((a) => a !== null) && !this.repeated() && this.referencesOk() && this.receivedOk() && this.difference() === 0;
  });
  protected readonly error = computed(() => this.serverError() || this.validation());

  protected close(): void {
    if (!this.sending()) this.closed.emit();
  }

  /** A big method button: the first tap creates the single line for the whole total; later taps switch its method. */
  protected pick(code: string): void {
    const current = this.lines();
    if (current.length === 0) this.addLine(code);
    else if (current.length === 1) this.setMethod(current[0].lid, code);
  }

  protected addLine(code?: string): void {
    if (!this.canAddLine()) return;
    const used = new Set(this.lines().map((l) => l.method));
    const method = code ?? this.methods().find((m) => !used.has(m.code))?.code;
    if (!method) return;
    const remaining = this.difference();
    this.#edit((list) => [...list, { lid: this.#nextLid++, method, amount: remaining > 0 ? String(remaining) : '', reference: '' }]);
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

  protected setAmount(lid: number, amount: string): void {
    this.#edit((list) => list.map((l) => (l.lid === lid ? { ...l, amount } : l)));
  }

  protected setReceived(value: string): void {
    this.received.set(value);
  }

  protected ruleOf(method: string): ReferenceRule {
    return referenceRule(this.methods().find((m) => m.code === method));
  }

  protected methodName(code: string): string {
    return this.methods().find((m) => m.code === code)?.name ?? code;
  }

  protected inputOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  /** First step: ask for confirmation (nothing is sent yet). */
  protected askConfirm(): void {
    if (this.canSubmit()) this.confirming.set(true);
  }

  protected cancelConfirm(): void {
    if (!this.sending()) this.confirming.set(false);
  }

  protected async submit(): Promise<void> {
    const account = this.account();
    if (!this.canSubmit()) return;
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
      this.paid.emit(await this.#payments.pay(account.id, this.#key(), account.version, body));
    } catch (e) {
      await this.#fail(e, account.id);
    } finally {
      this.sending.set(false);
      this.confirming.set(false);
    }
  }

  async #fail(e: unknown, accountId: number): Promise<void> {
    const code = problemCode(e);
    const known = code ? PAYMENT_ERROR_MESSAGES[code] : undefined;
    if (code === 'STALE_ACCOUNT') {
      // The account changed under the cashier: reload it and stay on it, with a new body (new version) and key.
      try {
        this.refreshed.emit(await this.#payments.detail(accountId));
        this.#reset();
      } catch {
        // The warning below still tells the cashier to check the account.
      }
      this.serverError.set(known ?? PAYMENT_FAILED_MESSAGE);
      return;
    }
    if (code === 'ACCOUNT_NOT_OPEN' || code === 'CLOSE_NOT_REQUESTED') {
      this.gone.emit(known ?? PAYMENT_FAILED_MESSAGE);
      return;
    }
    if (code === 'CASH_CLOSED' || code === 'CASH_CLOSE_REQUIRED') {
      // No open register, or one left open from a previous business day: the account, the lines and the key stay as they
      // are so the cashier can retry; only the administrator can close and open it.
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

  #reset(): void {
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
