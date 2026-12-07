import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Page } from '../../shared/http/page';
import { Article } from '../inventory/inventory.model';
import { ITEMS_URL } from '../inventory/inventory.service';
import { Purchase, PurchaseBody, PurchaseStatus, PurchaseSummary } from './purchase.model';

export const PURCHASES_URL = '/api/v1/purchases';

export interface PurchaseQuery {
  readonly q: string;
  readonly status: PurchaseStatus | '';
  readonly supplierId: number | null;
  readonly from: string;
  readonly to: string;
  readonly page: number;
  readonly size: number;
}

@Service()
export class PurchaseService {
  readonly #http = inject(HttpClient);

  list(query: PurchaseQuery): Promise<Page<PurchaseSummary>> {
    let params = new HttpParams().set('page', query.page).set('size', query.size);
    if (query.q.trim()) params = params.set('q', query.q.trim());
    if (query.status) params = params.set('status', query.status);
    if (query.supplierId) params = params.set('supplierId', query.supplierId);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    return firstValueFrom(this.#http.get<Page<PurchaseSummary>>(PURCHASES_URL, { params }));
  }

  get(id: number): Promise<Purchase> {
    return firstValueFrom(this.#http.get<Purchase>(`${PURCHASES_URL}/${id}`));
  }

  create(body: PurchaseBody): Promise<Purchase> {
    return firstValueFrom(this.#http.post<Purchase>(PURCHASES_URL, body));
  }

  update(id: number, body: PurchaseBody): Promise<Purchase> {
    return firstValueFrom(this.#http.put<Purchase>(`${PURCHASES_URL}/${id}`, body));
  }

  /** Receives the whole purchase. A second call answers 409 ALREADY_RECEIVED and registers nothing. */
  receive(id: number): Promise<Purchase> {
    return firstValueFrom(this.#http.post<Purchase>(`${PURCHASES_URL}/${id}/receive`, {}));
  }

  cancel(id: number): Promise<Purchase> {
    return firstValueFrom(this.#http.post<Purchase>(`${PURCHASES_URL}/${id}/cancel`, {}));
  }

  /** Articles of the master catalog (the form offers the active ones). */
  articles(): Promise<Article[]> {
    return firstValueFrom(this.#http.get<Article[]>(ITEMS_URL));
  }
}
