import { HttpErrorResponse } from '@angular/common/http';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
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
  AbonoResult,
  DuplicateSuspect,
  PaymentReceipt,
  REFERENCE_MAX,
  Statement,
  ReferenceRule,
  referenceRule,
} from './payments.model';
import { PaymentReceiptTicket } from './payment-receipt';
import { PaymentsService } from './payments.service';
import { formatWhen } from '../orders/orders.model';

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

/** Most lines of one charge or partial payment; the server applies the same limit. */
export const MAX_PAY_LINES = 10;

/**
 * Whole pesos, written plain or with "." every three digits, with an optional "$": 80500, 80.500, $ 80.500.
 * Anything else (decimals, commas, letters, negatives, misplaced separators) is `null`: it is never converted silently.
 */
function parseAmount(raw: string): number | null {
  const match = /^(?:\$\s*)?(\d+|[1-9]\d{0,2}(?:\.\d{3})+)$/.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1].replaceAll('.', ''));
  return Number.isSafeInteger(value) ? value : null;
}

const AMOUNT_HINT = 'Escribe pesos enteros, por ejemplo 80500 o 80.500.';

export const RECORDED_MAYBE_MESSAGE = 'La cuenta cambió: revisa los abonos antes de intentar otra vez.';
export const NOT_RECORDED_MESSAGE = 'No se registró nada. Puedes reintentar.';
export const RELOAD_FAILED_MESSAGE = 'No pudimos confirmar si quedó registrado. Recarga la cuenta antes de intentar otra vez.';

/**
 * The payment step of "Cobrar": big method buttons, the cash handed over with quick amounts and the change in large type,
 * optional split in several lines (electronic methods may repeat, cash may not), and the confirmation. A bottom sheet on phones and a modal on desktop.
 * The request (lines, `expectedVersion`, idempotency key) is built exactly as before: a different body is a new key.
 *
 * With partial payments (switch on, or an account that already has them) it also shows total, paid and balance, the
 * registered payments and "Abonar una parte". Without them the step is the same as ever.
 */
@Component({
  selector: 'app-pay-sheet',
  imports: [CdkTrapFocus, PaymentReceiptTicket],
  host: { '(document:keydown.escape)': 'close()' },
  templateUrl: './pay-sheet.html',
  styleUrl: './pay-sheet.scss',
})
export class PaySheet {
  readonly #payments = inject(PaymentsService);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);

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
  /** The partial payments already covered the total and the cashier closed the account. */
  readonly settled = output<void>();

  protected readonly money = formatCop;
  protected readonly referenceMax = REFERENCE_MAX;
  protected readonly quick = QUICK_CASH;
  protected readonly lines = signal<readonly FormLine[]>([]);
  /** The cashier asked for another line and is choosing its method. */
  protected readonly picking = signal(false);
  protected readonly sending = signal(false);
  protected readonly serverError = signal('');
  /** The cashier pressed "Cobrar" and has to confirm. */
  protected readonly confirming = signal(false);
  /** Cash the customer handed over (optional). Sent with the CASH line; the server validates it and computes the change. */
  protected readonly received = signal('');

  /** Identifies the CURRENT body: it changes whenever the lines or the loaded version change, never on a plain retry. */
  readonly #key = signal(newIdempotencyKey());
  #nextLid = 1;
  /** Line that takes "total minus the others" while a payment is split; `null` once the cashier edits it. */
  readonly #autoLid = signal<number | null>(null);

  protected readonly when = formatWhen;
  protected readonly mode = signal<'full' | 'partial'>('full');
  /** Value of the partial payment as typed; starts empty on purpose. */
  protected readonly abono = signal('');
  protected readonly statement = signal<Statement | null>(null);
  protected readonly statementError = signal(false);
  protected readonly lastAbono = signal<AbonoResult | null>(null);
  protected readonly duplicate = signal<DuplicateSuspect | null>(null);
  /** Every payment or group of lines the confirmation would accept. */
  protected readonly suspects = computed<readonly DuplicateSuspect[]>(() => {
    const first = this.duplicate();
    return first ? (first.duplicates ?? [first]) : [];
  });
  /** Lines the server rejected, marked until they are edited. */
  readonly #rejected = signal<readonly number[]>([]);
  /** After a network failure, no other attempt until the account was read again. */
  protected readonly mustReload = signal(false);
  protected readonly receipt = signal<PaymentReceipt | null>(null);

  protected readonly paidSoFar = computed(() => this.account().paid ?? 0);
  protected readonly balance = computed(() => this.account().balance ?? this.account().total);
  protected readonly enabled = computed(() => this.account().partialPaymentsEnabled === true);
  /** Total, paid and balance are shown, and the partial payment rules apply. */
  protected readonly withAbonos = computed(() => this.enabled() || this.paidSoFar() > 0);
  protected readonly isSettled = computed(() => this.paidSoFar() > 0 && this.balance() === 0);
  protected readonly partial = computed(() => this.mode() === 'partial');
  protected readonly abonoAmount = computed(() => parseAmount(this.abono()));
  /** What the lines have to add up to; `null` while the value of the partial payment is not usable. */
  protected readonly target = computed<number | null>(() => {
    if (!this.partial()) return this.balance();
    const value = this.abonoAmount();
    return value !== null && value > 0 && value <= this.balance() ? value : null;
  });
  protected readonly abonoError = computed(() => {
    if (!this.partial() || this.target() !== null) return '';
    if (this.abono().trim() === '') return 'Escribe el valor del abono.';
    const value = this.abonoAmount();
    if (value === null) return `Valor del abono no válido. ${AMOUNT_HINT}`;
    if (value === 0) return 'El abono debe ser mayor que $0.';
    return `El abono no puede superar el saldo: ${formatCop(this.balance())}.`;
  });
  protected readonly lastChange = computed(() => {
    const cash = this.lastAbono()?.lines.find((l) => l.method === 'CASH');
    return cash?.cashChange ?? null;
  });

  /** Total 0: nothing to split, the account is closed with no lines. */
  protected readonly free = computed(() => this.account().total === 0);
  protected readonly split = computed(() => this.lines().length > 1);
  constructor() {
    effect(() => {
      const account = this.account();
      const wanted = (account.paid ?? 0) > 0;
      untracked(() => {
        if (wanted) void this.#loadStatement(account.id);
        else this.statement.set(null);
      });
    });
  }

  /** A single line takes the whole amount to pay; the automatic line of a split takes what the others leave, never below 0. */
  protected readonly amounts = computed<readonly (number | null)[]>(() => {
    const lines = this.lines();
    const total = this.target();
    if (lines.length === 1) return [total];
    const auto = this.#autoLid();
    const typed = lines.map((l) => parseAmount(l.amount));
    const others = typed.reduce<number>((acc, a, i) => acc + (lines[i].lid === auto ? 0 : (a ?? 0)), 0);
    return lines.map((l, i) => (l.lid === auto ? (total === null ? null : Math.max(0, total - others)) : typed[i]));
  });
  protected readonly sum = computed(() => this.amounts().reduce<number>((acc, a) => acc + (a ?? 0), 0));
  protected readonly difference = computed(() => (this.target() ?? 0) - this.sum());
  protected readonly cashLine = computed(() => {
    const i = this.lines().findIndex((l) => l.method === 'CASH');
    return i < 0 ? null : { applied: this.amounts()[i] };
  });
  protected readonly receivedAmount = computed(() => parseAmount(this.received()));
  /** `null` while there is nothing to compute (also with no cash part); negative means the customer gave less than the cash line. */
  protected readonly changeDue = computed<number | null>(() => {
    const cash = this.cashLine();
    const got = this.receivedAmount();
    if (!cash || !cash.applied || got === null) return null;
    return got - cash.applied;
  });
  /** Quick cash amounts: the exact value of the cash line, then the notes that cover it. */
  protected readonly quickAmounts = computed<readonly number[]>(() => {
    const applied = this.cashLine()?.applied;
    if (!applied) return [];
    return [applied, ...QUICK_CASH.filter((n) => n > applied)];
  });
  /** Typed but unusable (not whole pesos) or below the cash line: the payment is not sent until it is fixed or cleared. */
  protected readonly receivedOk = computed(() => {
    if (!this.cashLine() || this.received().trim() === '') return true;
    const change = this.changeDue();
    return change !== null && change >= 0;
  });
  /** Cash goes in one line: it is one drawer and one "received" amount. */
  protected readonly repeatedCash = computed(() => this.lines().filter((l) => this.isCash(l.method)).length > 1);
  protected readonly canAddLine = computed(() => !this.sending() && this.lines().length < MAX_PAY_LINES);
  protected readonly validation = computed(() => (this.repeatedCash() ? 'El efectivo va en una sola línea.' : ''));
  /** A line is incomplete when its method requires a reference and it is empty, or when the reference is too long. */
  protected readonly referencesOk = computed(() =>
    this.lines().every((l) => {
      const text = l.reference.trim();
      return text.length <= REFERENCE_MAX && (this.ruleOf(l.method) !== 'required' || text.length > 0);
    }),
  );
  protected readonly canSubmit = computed(() => {
    if (this.sending() || this.mustReload()) return false;
    if (this.free() || this.isSettled()) return this.lines().length === 0;
    if (this.target() === null) return false;
    return this.lines().length > 0 && this.amounts().every((a) => a !== null && a > 0) && !this.repeatedCash() && this.referencesOk() && this.receivedOk() && this.difference() === 0;
  });
  protected readonly receivedInvalid = computed(() => !!this.cashLine() && this.received().trim() !== '' && this.receivedAmount() === null);
  /** Cash still missing from what was received; 0 when it covers the cash part or there is nothing to compare. */
  protected readonly shortBy = computed(() => Math.max(0, -(this.changeDue() ?? 0)));
  /**
   * Why "Cobrar" is disabled, shown next to it. Empty when another visible element already says it: the confirmation,
   * a second cash line (`error`) or the "Faltan / Sobran" summary of a split.
   */
  readonly #block = computed<{ readonly text: string; readonly lid?: number }>(() => {
    const none = { text: '' };
    if (this.canSubmit() || this.sending() || this.confirming() || this.free() || this.isSettled() || this.mustReload()) return none;
    if (this.abonoError()) return { text: this.abonoError() };
    // The shortage goes first: it is shown only here, so no other reason may hide it.
    if (this.shortBy() > 0) return { text: `El efectivo recibido no alcanza: faltan ${formatCop(this.shortBy())}.` };
    if (this.repeatedCash()) return none;
    const lines = this.lines();
    if (lines.length === 0) return { text: 'Elige un medio de pago.' };
    const amounts = this.amounts();
    const name = (i: number) => this.methodName(lines[i].method);
    const of = (i: number, text: string) => ({ text, lid: lines[i].lid });
    const invalid = amounts.findIndex((a, i) => a === null && lines[i].amount.trim() !== '');
    if (invalid >= 0) return of(invalid, `Monto de ${name(invalid)} no válido. ${AMOUNT_HINT}`);
    const empty = amounts.findIndex((a) => a === null);
    if (empty >= 0) return of(empty, `Escribe el monto de ${name(empty)}.`);
    if (this.receivedInvalid()) return { text: `Efectivo recibido no válido. ${AMOUNT_HINT}` };
    const zero = amounts.indexOf(0);
    if (zero >= 0 && this.difference() === 0) return of(zero, `${name(zero)} queda en ${formatCop(0)}: quítalo o ajusta los otros montos.`);
    const unreferenced = lines.findIndex((l) => this.ruleOf(l.method) === 'required' && l.reference.trim() === '');
    if (unreferenced >= 0) return of(unreferenced, `Falta la referencia de ${name(unreferenced)}.`);
    return none;
  });
  protected readonly blockReason = computed(() => this.#block().text);
  /** Line the block reason is about; `null` when it is about the payment as a whole. */
  protected readonly blockedLine = computed(() => this.#block().lid ?? null);
  protected readonly badLines = computed<ReadonlySet<number>>(() => {
    const blocked = this.blockedLine();
    return new Set(blocked === null ? this.#rejected() : [...this.#rejected(), blocked]);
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

  protected addLine(method: string): void {
    if (!this.canAddLine() || (this.isCash(method) && this.cashTaken())) return;
    const current = this.lines();
    // Splitting: the first line becomes automatic.
    if (current.length === 1) this.#autoLid.set(current[0].lid);
    const automatic = current.some((l) => l.lid === this.#autoLid());
    const remaining = automatic ? 0 : this.difference();
    const lid = this.#nextLid++;
    this.#edit((list) => [...list, { lid, method, amount: remaining > 0 ? String(remaining) : '', reference: '' }]);
    // In a split the cashier goes on with the amount of the new line.
    if (current.length > 0) this.goToLine(lid, '[data-testid="line-amount"]');
  }

  /** Brings a line into view and focuses the field that needs attention. */
  protected goToLine(lid: number, field = '[aria-invalid="true"]'): void {
    afterNextRender(
      () => {
        const line = this.#host.nativeElement.querySelector<HTMLElement>(`[data-lid="${lid}"]`);
        const target = line?.querySelector<HTMLElement>(field) ?? line?.querySelector<HTMLElement>('input');
        line?.scrollIntoView?.({ block: 'nearest' });
        target?.focus({ preventScroll: true });
      },
      { injector: this.#injector },
    );
  }

  protected togglePicker(): void {
    this.picking.update((open) => !open);
    // The choices open under the button, often below the fold of a phone: bring them into view.
    if (this.picking()) setTimeout(() => this.#host.nativeElement.querySelector('.add-line-methods')?.scrollIntoView?.({ block: 'nearest' }));
  }

  protected isCash(method: string): boolean {
    return this.methods().some((m) => m.code === method && m.isCash);
  }

  /** Whether another line, other than `lid`, already takes the cash. */
  protected cashTaken(lid?: number): boolean {
    return this.lines().some((l) => l.lid !== lid && this.isCash(l.method));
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
    // A hand edit of the automatic line is respected from then on.
    if (this.#autoLid() === lid) this.#autoLid.set(null);
    this.#edit((list) => list.map((l) => (l.lid === lid ? { ...l, amount } : l)));
  }

  /** The received cash is part of the body, so it renews the key like any other edit. */
  protected setReceived(value: string): void {
    this.received.set(value);
    this.duplicate.set(null);
    this.serverError.set('');
    this.#rejected.set([]);
    this.#key.set(newIdempotencyKey());
  }

  protected setMode(mode: 'full' | 'partial'): void {
    this.#reset();
    this.lastAbono.set(null);
    this.mode.set(mode);
  }

  protected setAbono(value: string): void {
    this.abono.set(value);
    this.#edit((list) => list);
  }

  protected ruleOf(method: string): ReferenceRule {
    return referenceRule(this.methods().find((m) => m.code === method));
  }

  protected methodName(code: string): string {
    return this.methods().find((m) => m.code === code)?.name ?? code;
  }

  /** Text of the amount input: the computed value for the automatic line, what was typed for the others. */
  protected shownAmount(index: number): string {
    const line = this.lines()[index];
    return line.lid === this.#autoLid() ? String(this.amounts()[index] ?? '') : line.amount;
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

  protected async submit(confirmDuplicate = false): Promise<void> {
    const account = this.account();
    if (!this.canSubmit()) return;
    this.sending.set(true);
    this.serverError.set('');
    this.#rejected.set([]);
    this.duplicate.set(null);
    try {
      if (this.isSettled()) {
        await this.#payments.closeSettled(account.id, account.version);
        this.settled.emit();
      } else if (this.partial()) {
        const result = await this.#payments.payPart(account.id, this.#key(), account.version, this.#body(), confirmDuplicate);
        if (result.accountStatus === 'CLOSED') {
          this.paid.emit({
            paymentId: result.paymentId,
            account: { id: account.id, status: 'CLOSED' },
            table: { id: account.table.id, status: 'FREE' },
            total: result.amount,
            lines: result.lines,
            paidAt: result.paidAt,
          });
        } else {
          await this.#afterAbono(result);
        }
      } else {
        this.paid.emit(await this.#payments.pay(account.id, this.#key(), account.version, this.#body(), confirmDuplicate));
      }
    } catch (e) {
      await this.#fail(e, account.id, account.version);
    } finally {
      this.sending.set(false);
      this.confirming.set(false);
    }
  }

  /** The same payment, confirmed by the cashier as a different one from the look-alike. */
  protected async confirmDuplicate(): Promise<void> {
    this.#key.set(newIdempotencyKey());
    await this.submit(true);
  }

  protected dismissDuplicate(): void {
    this.duplicate.set(null);
  }

  protected async printAbono(paymentId: number): Promise<void> {
    try {
      this.receipt.set(await this.#payments.abonoReceipt(this.account().id, paymentId));
      // Printed once the receipt is on the page.
      setTimeout(() => window.print());
    } catch (e) {
      this.serverError.set(problemMessage(e, 'No se pudo cargar el comprobante.'));
    }
  }

  /** Reads the account again after an attempt with an unknown outcome. */
  protected async reload(sentVersion = this.account().version): Promise<void> {
    let detail: AccountDetail;
    try {
      detail = await this.#payments.detail(this.account().id);
    } catch {
      this.mustReload.set(true);
      this.serverError.set(RELOAD_FAILED_MESSAGE);
      return;
    }
    this.mustReload.set(false);
    if (detail.status !== 'PAYMENT_REQUESTED') {
      this.gone.emit('La cuenta ya no está por cobrar. Revisa el historial: el cobro puede haber quedado registrado.');
      return;
    }
    if (detail.version !== sentVersion) {
      this.#reset();
      this.serverError.set(RECORDED_MAYBE_MESSAGE);
    } else {
      // Same version: nothing was saved. Lines and key stay, so the retry cannot charge twice.
      this.serverError.set(NOT_RECORDED_MESSAGE);
    }
    this.refreshed.emit(detail);
  }

  /** The balance is left to pay: the cashier stays on the account, ready for the next one. */
  async #afterAbono(result: AbonoResult): Promise<void> {
    this.#reset();
    this.mode.set('full');
    this.lastAbono.set(result);
    try {
      this.refreshed.emit(await this.#payments.detail(result.accountId));
    } catch {
      this.mustReload.set(true);
      this.serverError.set('El abono quedó registrado, pero no pudimos actualizar la cuenta. Recárgala antes de seguir.');
    }
  }

  protected retryStatement(): void {
    void this.#loadStatement(this.account().id);
  }

  async #loadStatement(accountId: number): Promise<void> {
    this.statementError.set(false);
    try {
      this.statement.set(await this.#payments.statement(accountId));
    } catch {
      this.statement.set(null);
      this.statementError.set(true);
    }
  }

  /** Each line sends only its own reference, and only when its method takes one. */
  #body(): PaymentLine[] {
    return this.lines().map((l, i) => {
      const reference = this.ruleOf(l.method) === 'none' ? '' : l.reference.trim();
      const cashReceivedAmount = l.method === 'CASH' ? this.receivedAmount() : null;
      return {
        method: l.method,
        amount: this.amounts()[i] as number,
        ...(reference ? { reference } : {}),
        ...(cashReceivedAmount !== null ? { cashReceivedAmount } : {}),
      };
    });
  }

  async #fail(e: unknown, accountId: number, sentVersion: number): Promise<void> {
    const code = problemCode(e);
    const known = code ? PAYMENT_ERROR_MESSAGES[code] : undefined;
    if (code === 'DUPLICATE_PAYMENT_SUSPECTED') {
      this.duplicate.set((e as HttpErrorResponse).error as DuplicateSuspect);
      return;
    }
    if (code === 'STALE_ACCOUNT' || code === 'PAYMENT_EXCEEDS_BALANCE' || code === 'BALANCE_SETTLED' || code === 'BALANCE_PENDING') {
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
      if (code === 'PAYMENT_REFERENCE_REPEATED') this.#markReference((e as HttpErrorResponse).error as { method?: string; reference?: string });
    } else if (e instanceof HttpErrorResponse && e.status === 403) {
      this.serverError.set(PAYMENT_FORBIDDEN_MESSAGE);
    } else {
      // Network failure included: lines and key stay, so retrying the identical body cannot charge twice.
      this.serverError.set(problemMessage(e, PAYMENT_FAILED_MESSAGE));
      const unknownOutcome = e instanceof HttpErrorResponse && (e.status === 0 || e.status >= 500);
      if (unknownOutcome && this.withAbonos()) await this.reload(sentVersion);
    }
  }

  /** Marks every line with the rejected reference and goes to the last one, the one added later. */
  #markReference({ method, reference }: { method?: string; reference?: string }): void {
    const wanted = reference?.trim().toLowerCase();
    const found = this.lines().filter((l) => l.method === method && l.reference.trim().toLowerCase() === wanted);
    this.#rejected.set(found.map((l) => l.lid));
    const last = found.at(-1);
    // Rendered once the request is over and the inputs are enabled again.
    if (last) setTimeout(() => this.goToLine(last.lid, '[data-testid="line-reference"]'));
  }

  #reset(): void {
    this.#rejected.set([]);
    this.picking.set(false);
    this.confirming.set(false);
    this.lines.set([]);
    this.#autoLid.set(null);
    this.received.set('');
    this.abono.set('');
    this.duplicate.set(null);
    this.serverError.set('');
    this.#key.set(newIdempotencyKey());
  }

  /** Any edit of the lines is a different body: new key, and the previous server error no longer applies. */
  #edit(change: (list: readonly FormLine[]) => readonly FormLine[]): void {
    this.lines.update(change);
    this.picking.set(false);
    // The question was about the previous body.
    this.duplicate.set(null);
    this.serverError.set('');
    this.#rejected.set([]);
    this.#key.set(newIdempotencyKey());
  }
}
