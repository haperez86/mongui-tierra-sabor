import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Account, AccountDetail } from '../accounts/accounts.model';
import { ACCOUNTS_URL, IDEMPOTENCY_KEY_HEADER } from '../accounts/accounts.service';
import { AbonoResult, ActivityPage, ActivitySummary, PaymentLine, PaymentMethod, PaymentReceipt, PaymentResult, Statement } from './payments.model';

export const PAYMENT_METHODS_URL = '/api/v1/payment-methods';
export const CASHIER_ME_URL = '/api/v1/cashier/me';

function body(expectedVersion: number, lines: readonly PaymentLine[], confirmDuplicate: boolean) {
  return { expectedVersion, lines, ...(confirmDuplicate ? { confirmDuplicate } : {}) };
}

/** The cashier's side of the accounts: what is waiting to be paid, the methods and the payment itself (E7). */
@Service()
export class PaymentsService {
  readonly #http = inject(HttpClient);

  pending(): Promise<Account[]> {
    return firstValueFrom(this.#http.get<Account[]>(ACCOUNTS_URL, { params: { status: 'PAYMENT_REQUESTED' } }));
  }

  detail(id: number): Promise<AccountDetail> {
    return firstValueFrom(this.#http.get<AccountDetail>(`${ACCOUNTS_URL}/${id}`));
  }

  methods(): Promise<PaymentMethod[]> {
    return firstValueFrom(this.#http.get<PaymentMethod[]>(PAYMENT_METHODS_URL));
  }

  /**
   * Pays and closes the account. The key identifies this exact body: retrying after a network failure reuses it
   * (the server answers 200 with the original payment), and a different body needs a new key. 201 and 200 are both a success.
   */
  pay(accountId: number, key: string, expectedVersion: number, lines: readonly PaymentLine[], confirmDuplicate = false): Promise<PaymentResult> {
    return firstValueFrom(
      this.#http.post<PaymentResult>(`${ACCOUNTS_URL}/${accountId}/payment`, body(expectedVersion, lines, confirmDuplicate), {
        headers: { [IDEMPOTENCY_KEY_HEADER]: key },
      }),
    );
  }

  /** Registers part of the balance. Same idempotency contract as `pay`. */
  payPart(accountId: number, key: string, expectedVersion: number, lines: readonly PaymentLine[], confirmDuplicate = false): Promise<AbonoResult> {
    return firstValueFrom(
      this.#http.post<AbonoResult>(`${ACCOUNTS_URL}/${accountId}/payments`, body(expectedVersion, lines, confirmDuplicate), {
        headers: { [IDEMPOTENCY_KEY_HEADER]: key },
      }),
    );
  }

  statement(accountId: number): Promise<Statement> {
    return firstValueFrom(this.#http.get<Statement>(`${ACCOUNTS_URL}/${accountId}/payments`));
  }

  /** Closes an account whose partial payments already cover its total. */
  closeSettled(accountId: number, expectedVersion: number): Promise<unknown> {
    return firstValueFrom(this.#http.post(`${ACCOUNTS_URL}/${accountId}/close-settled`, { expectedVersion }));
  }

  /** Receipt of one payment of an account. */
  abonoReceipt(accountId: number, paymentId: number): Promise<PaymentReceipt> {
    return firstValueFrom(this.#http.get<PaymentReceipt>(`${ACCOUNTS_URL}/${accountId}/payments/${paymentId}`));
  }

  /** Receipt of the registered payment of an account, as saved (references included). */
  receipt(accountId: number): Promise<PaymentReceipt> {
    return firstValueFrom(this.#http.get<PaymentReceipt>(`${ACCOUNTS_URL}/${accountId}/payment`));
  }

  /** The cashier's own totals for the day range. The server takes the identity from the session: no cashier id is sent. */
  activitySummary(from: string, to: string): Promise<ActivitySummary> {
    return firstValueFrom(this.#http.get<ActivitySummary>(`${CASHIER_ME_URL}/summary`, { params: { from, to } }));
  }

  /** The cashier's own payments, newest first, paged by the server. */
  activityPayments(from: string, to: string, page: number, size: number): Promise<ActivityPage> {
    return firstValueFrom(
      this.#http.get<ActivityPage>(`${CASHIER_ME_URL}/payments`, { params: { from, to, page, size } }),
    );
  }
}
