import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { IDEMPOTENCY_KEY_HEADER } from '../accounts/accounts.service';
import { problemCode } from '../../shared/forms/problem-code';
import { CashCountLine, CashHistoryPage, CashHistoryQuery, CashMovement, CashMovementHistoryPage, CashMovementHistoryQuery, CashMovementRequest, CashSession, MethodReportLine, OpenBalance } from './cash.model';

export const CASH_URL = '/api/v1/cash-sessions';
export const CASH_CURRENT_URL = `${CASH_URL}/current`;
export const CASH_MOVEMENT_HISTORY_URL = `${CASH_URL}/movements`;
export const CASH_MOVEMENTS_URL = `${CASH_CURRENT_URL}/movements`;
export const CASH_COUNT_URL = `${CASH_CURRENT_URL}/count`;
export const CASH_CLOSE_URL = `${CASH_CURRENT_URL}/close`;
export const CASH_OPEN_BALANCES_URL = `${CASH_CURRENT_URL}/open-balances`;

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

  /**
   * Records an income or expense. The key identifies this exact body: retrying after a network failure reuses it
   * (the server answers 200 with the original movement and registers nothing), and a different body needs a new key.
   * 201 and 200 are both a success.
   */
  addMovement(body: CashMovementRequest, key: string): Promise<CashMovement> {
    return firstValueFrom(this.#http.post<CashMovement>(CASH_MOVEMENTS_URL, body, { headers: { [IDEMPOTENCY_KEY_HEADER]: key } }));
  }

  /**
   * Replaces the saved count; empty observations are not sent. `methodReports` is the amount verified per electronic
   * method (a method left out is "not verified"); omit it to leave the saved ones untouched.
   */
  saveCount(counts: readonly CashCountLine[], observations: string, methodReports?: readonly MethodReportLine[]): Promise<CashSession> {
    const text = observations.trim();
    return firstValueFrom(
      this.#http.put<CashSession>(CASH_COUNT_URL, {
        counts,
        ...(text ? { observations: text } : {}),
        ...(methodReports ? { methodReports } : {}),
      }),
    );
  }

  /** Closes the open session (no body). */
  /** Accounts with partial payments and a balance still to collect. */
  openBalances(): Promise<OpenBalance[]> {
    // A request that never answers counts as a failure: the close stays blocked only while it can still arrive.
    return firstValueFrom(this.#http.get<OpenBalance[]>(CASH_OPEN_BALANCES_URL).pipe(timeout(15_000)));
  }

  close(): Promise<CashSession> {
    return firstValueFrom(this.#http.post<CashSession>(CASH_CLOSE_URL, null));
  }

  /** Shift history (admin): filtered by day range and status, paginated by the backend. No status = closed only. */
  history(query: CashHistoryQuery): Promise<CashHistoryPage> {
    let params = new HttpParams();
    if (query.status) params = params.set('status', query.status);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.page) params = params.set('page', query.page);
    if (query.size) params = params.set('size', query.size);
    return firstValueFrom(this.#http.get<CashHistoryPage>(CASH_URL, { params }));
  }

  /** Cash movements of every shift (admin), newest first. */
  movementHistory(query: CashMovementHistoryQuery): Promise<CashMovementHistoryPage> {
    let params = new HttpParams();
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.type) params = params.set('type', query.type);
    if (query.sessionId) params = params.set('sessionId', query.sessionId);
    if (query.page) params = params.set('page', query.page);
    if (query.size) params = params.set('size', query.size);
    return firstValueFrom(this.#http.get<CashMovementHistoryPage>(CASH_MOVEMENT_HISTORY_URL, { params }));
  }

  /** One session with its movements and denomination count. */
  session(id: number): Promise<CashSession> {
    return firstValueFrom(this.#http.get<CashSession>(`${CASH_URL}/${id}`));
  }
}
