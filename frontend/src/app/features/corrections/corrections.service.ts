import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { User } from '../users/user.model';
import { USERS_URL } from '../users/user.service';
import {
  AbonoCorrectionBody,
  AuditKind,
  AuditPage,
  CashSessionRow,
  CorrectionResult,
  OpenAccount,
  PaidAccount,
  RemoveItemBody,
  VoidAccountBody,
  VoidCashBody,
} from './corrections.model';

export const CORRECTIONS_URL = '/api/v1/corrections';
export const OPEN_ACCOUNTS_URL = `${CORRECTIONS_URL}/open-accounts`;
export const PAID_ACCOUNTS_URL = `${CORRECTIONS_URL}/paid-accounts`;
export const CASH_SESSIONS_URL = `${CORRECTIONS_URL}/cash-sessions`;
export const AUDIT_URL = `${CORRECTIONS_URL}/audit`;
/** The most the server returns for a list; the screen pages through them. */
const MAX_ROWS = 200;

/** Server-side audit filters; `from` / `to` are `YYYY-MM-DD` business days (Colombia), both inclusive. */
export interface AuditFilters {
  readonly kind?: AuditKind | '';
  readonly from?: string;
  readonly to?: string;
  readonly actorId?: number | null;
}

/** Administrator corrections: item removal, voiding a paid account or a cash session, and the audit trail. */
@Injectable({ providedIn: 'root' })
export class CorrectionsService {
  readonly #http = inject(HttpClient);

  openAccounts(): Promise<OpenAccount[]> {
    return firstValueFrom(this.#http.get<OpenAccount[]>(OPEN_ACCOUNTS_URL));
  }

  paidAccounts(limit = MAX_ROWS): Promise<PaidAccount[]> {
    return firstValueFrom(this.#http.get<PaidAccount[]>(PAID_ACCOUNTS_URL, { params: { limit } }));
  }

  cashSessions(limit = MAX_ROWS): Promise<CashSessionRow[]> {
    return firstValueFrom(this.#http.get<CashSessionRow[]>(CASH_SESSIONS_URL, { params: { limit } }));
  }

  audit(page: number, size: number, filters: AuditFilters = {}): Promise<AuditPage> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (filters.kind) params = params.set('kind', filters.kind);
    if (filters.from) params = params.set('from', filters.from);
    if (filters.to) params = params.set('to', filters.to);
    if (filters.actorId != null) params = params.set('actorId', filters.actorId);
    return firstValueFrom(this.#http.get<AuditPage>(AUDIT_URL, { params }));
  }

  /** Users for the audit "Usuario" filter (`GET /api/v1/users`, admin only). */
  users(): Promise<User[]> {
    return firstValueFrom(this.#http.get<User[]>(USERS_URL));
  }

  removeItem(itemId: number, body: RemoveItemBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CORRECTIONS_URL}/items/${itemId}/remove`, body));
  }

  voidAccount(accountId: number, body: VoidAccountBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CORRECTIONS_URL}/accounts/${accountId}/void`, body));
  }

  voidAbono(paymentId: number, body: AbonoCorrectionBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CORRECTIONS_URL}/payments/${paymentId}/void`, body));
  }

  writeOff(accountId: number, body: AbonoCorrectionBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CORRECTIONS_URL}/accounts/${accountId}/write-off`, body));
  }

  voidCashSession(id: number, body: VoidCashBody): Promise<CorrectionResult> {
    return firstValueFrom(this.#http.post<CorrectionResult>(`${CASH_SESSIONS_URL}/${id}/void`, body));
  }
}
