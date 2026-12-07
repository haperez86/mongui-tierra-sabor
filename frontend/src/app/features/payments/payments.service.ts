import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Account, AccountDetail } from '../accounts/accounts.model';
import { ACCOUNTS_URL, IDEMPOTENCY_KEY_HEADER } from '../accounts/accounts.service';
import { PaymentLine, PaymentMethod, PaymentReceipt, PaymentResult } from './payments.model';

export const PAYMENT_METHODS_URL = '/api/v1/payment-methods';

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
  pay(accountId: number, key: string, expectedVersion: number, lines: readonly PaymentLine[]): Promise<PaymentResult> {
    return firstValueFrom(
      this.#http.post<PaymentResult>(`${ACCOUNTS_URL}/${accountId}/payment`, { expectedVersion, lines }, {
        headers: { [IDEMPOTENCY_KEY_HEADER]: key },
      }),
    );
  }

  /** Receipt of the registered payment of an account, as saved (references included). */
  receipt(accountId: number): Promise<PaymentReceipt> {
    return firstValueFrom(this.#http.get<PaymentReceipt>(`${ACCOUNTS_URL}/${accountId}/payment`));
  }
}
