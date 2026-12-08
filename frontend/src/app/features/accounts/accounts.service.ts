import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Account, AccountDetail, CancelledItem, CommandLine, SendResult, SentCommand } from './accounts.model';

export const ACCOUNTS_URL = '/api/v1/accounts';
export const ITEMS_URL = '/api/v1/items';
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const REPLAYED_HEADER = 'Idempotency-Replayed';

/** Accounts of the waiter: open, read, send commands, request the close and mark dishes delivered. */
@Service()
export class AccountsService {
  readonly #http = inject(HttpClient);

  list(): Promise<Account[]> {
    return firstValueFrom(this.#http.get<Account[]>(ACCOUNTS_URL));
  }

  detail(id: number): Promise<AccountDetail> {
    return firstValueFrom(this.#http.get<AccountDetail>(`${ACCOUNTS_URL}/${id}`));
  }

  open(tableId: number): Promise<Account> {
    return firstValueFrom(this.#http.post<Account>(ACCOUNTS_URL, { tableId }));
  }

  requestClose(id: number): Promise<Account> {
    return firstValueFrom(this.#http.post<Account>(`${ACCOUNTS_URL}/${id}/request-close`, {}));
  }

  reopen(id: number): Promise<Account> {
    return firstValueFrom(this.#http.post<Account>(`${ACCOUNTS_URL}/${id}/reopen`, {}));
  }

  /**
   * Sends a command. The key identifies this cart: retrying with the same key and the same lines never creates a
   * second command (the server answers 200 with the original). Both 201 and 200 are a success.
   */
  async send(accountId: number, key: string, lines: readonly CommandLine[]): Promise<SendResult> {
    const response = await firstValueFrom(
      this.#http.post<SentCommand>(`${ACCOUNTS_URL}/${accountId}/commands`, { items: lines }, {
        headers: { [IDEMPOTENCY_KEY_HEADER]: key },
        observe: 'response',
      }),
    );
    return { command: response.body as SentCommand, replayed: response.headers.get(REPLAYED_HEADER) === 'true' };
  }

  /** `READY → DELIVERED`, only by the waiter responsible for the account. */
  deliver(itemId: number): Promise<{ id: number; status: string }> {
    return firstValueFrom(this.#http.patch<{ id: number; status: string }>(`${ITEMS_URL}/${itemId}/status`, { from: 'READY', to: 'DELIVERED' }));
  }

  /**
   * Cancels a dish (`POST /items/{id}/cancel`, no body, no `Idempotency-Key`). The server decides who may cancel what;
   * the answer carries the new account version.
   */
  cancelItem(itemId: number): Promise<CancelledItem> {
    return firstValueFrom(this.#http.post<CancelledItem>(`${ITEMS_URL}/${itemId}/cancel`, {}));
  }
}
