import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AuditKind,
  AuditPage,
  CashSessionRow,
  CorrectionResult,
  OpenAccount,
  PaidAccount,
  RemoveItemBody,
  ResetBody,
  ResetResult,
  VoidAccountBody,
  VoidCashBody,
} from './corrections.model';

export const CORRECTIONS_URL = '/api/v1/corrections';
export const OPEN_ACCOUNTS_URL = `${CORRECTIONS_URL}/open-accounts`;
export const PAID_ACCOUNTS_URL = `${CORRECTIONS_URL}/paid-accounts`;
export const CASH_SESSIONS_URL = `${CORRECTIONS_URL}/cash-sessions`;
export const AUDIT_URL = `${CORRECTIONS_URL}/audit`;

/** Administrator corrections: item removal, voiding a paid account or a cash session, data reset, and the audit trail. */
@Injectable({ providedIn: 'root' })
export class CorrectionsService {
  readonly #http = inject(HttpClient);

  openAccounts(): Promise<OpenAccount[]> {
    return firstValueFrom(this.#http.get<OpenAccount[]>(OPEN_ACCOUNTS_URL));
  }

  paidAccounts(limit = 30): Promise<PaidAccount[]> {
    return firstValueFrom(this.#http.get<PaidAccount[]>(PAID_ACCOUNTS_URL, { params: { limit } }));
  }

  cashSessions(limit = 30): Promise<CashSessionRow[]> {
    return firstValueFrom(this.#http.get<CashSessionRow[]>(CASH_SESSIONS_URL, { params: { limit } }));
  }

  audit(page: number, size: number, kind: AuditKind | ''): Promise<AuditPage> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (kind) {
      params = params.set('kind', kind);
    }
    return firstValueFrom(this.#http.get<AuditPage>(AUDIT_URL, { params }));
  }

  removeItem(itemId: number, body: RemoveItemBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CORRECTIONS_URL}/items/${itemId}/remove`, body));
  }

  voidAccount(accountId: number, body: VoidAccountBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CORRECTIONS_URL}/accounts/${accountId}/void`, body));
  }

  voidCashSession(id: number, body: VoidCashBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CASH_SESSIONS_URL}/${id}/void`, body));
  }

  reset(body: ResetBody): Promise<ResetResult> {
    return firstValueFrom(this.#http.post<ResetResult>(`${CORRECTIONS_URL}/reset`, body));
  }
}
