import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { problemCode } from '../../shared/forms/problem-code';
import { CashCountLine, CashMovement, CashMovementRequest, CashSession } from './cash.model';

export const CASH_URL = '/api/v1/cash-sessions';
export const CASH_CURRENT_URL = `${CASH_URL}/current`;
export const CASH_MOVEMENTS_URL = `${CASH_CURRENT_URL}/movements`;
export const CASH_COUNT_URL = `${CASH_CURRENT_URL}/count`;
export const CASH_CLOSE_URL = `${CASH_CURRENT_URL}/close`;

/** The cashier's register: open session, opening, movements, count and closing. Rules are validated by the backend. */
@Service()
export class CashService {
  readonly #http = inject(HttpClient);

  /** `null` when no session is open (404 `CASH_NOT_OPEN` is the closed state, not an error). */
  async current(): Promise<CashSession | null> {
    try {
      return await firstValueFrom(this.#http.get<CashSession>(CASH_CURRENT_URL));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404 && problemCode(e) === 'CASH_NOT_OPEN') {
        return null;
      }
      throw e;
    }
  }

  open(openingAmount: number): Promise<CashSession> {
    return firstValueFrom(this.#http.post<CashSession>(CASH_URL, { openingAmount }));
  }

  addMovement(body: CashMovementRequest): Promise<CashMovement> {
    return firstValueFrom(this.#http.post<CashMovement>(CASH_MOVEMENTS_URL, body));
  }

  /** Replaces the saved count; empty observations are not sent. */
  saveCount(counts: readonly CashCountLine[], observations: string): Promise<CashSession> {
    const text = observations.trim();
    return firstValueFrom(this.#http.put<CashSession>(CASH_COUNT_URL, { counts, ...(text ? { observations: text } : {}) }));
  }

  /** Closes the open session (no body). */
  close(): Promise<CashSession> {
    return firstValueFrom(this.#http.post<CashSession>(CASH_CLOSE_URL, null));
  }
}
