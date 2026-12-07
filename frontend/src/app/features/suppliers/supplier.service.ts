import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Page } from '../../shared/http/page';
import { ActiveFilter, Supplier, SupplierBody } from './supplier.model';

export const SUPPLIERS_URL = '/api/v1/suppliers';

@Service()
export class SupplierService {
  readonly #http = inject(HttpClient);

  list(query: { q: string; active: ActiveFilter; page: number; size: number }): Promise<Page<Supplier>> {
    let params = new HttpParams().set('page', query.page).set('size', query.size);
    if (query.q.trim()) params = params.set('q', query.q.trim());
    if (query.active !== 'ALL') params = params.set('active', query.active === 'ACTIVE');
    return firstValueFrom(this.#http.get<Page<Supplier>>(SUPPLIERS_URL, { params }));
  }

  /** Active suppliers for a selector (a purchase can only be made to an active supplier). */
  options(): Promise<Page<Supplier>> {
    const params = new HttpParams().set('active', true).set('page', 0).set('size', 100);
    return firstValueFrom(this.#http.get<Page<Supplier>>(SUPPLIERS_URL, { params }));
  }

  get(id: number): Promise<Supplier> {
    return firstValueFrom(this.#http.get<Supplier>(`${SUPPLIERS_URL}/${id}`));
  }

  create(body: SupplierBody): Promise<Supplier> {
    return firstValueFrom(this.#http.post<Supplier>(SUPPLIERS_URL, body));
  }

  update(id: number, body: SupplierBody): Promise<Supplier> {
    return firstValueFrom(this.#http.put<Supplier>(`${SUPPLIERS_URL}/${id}`, body));
  }

  setActive(id: number, active: boolean): Promise<Supplier> {
    return firstValueFrom(this.#http.patch<Supplier>(`${SUPPLIERS_URL}/${id}/active`, { active }));
  }
}
