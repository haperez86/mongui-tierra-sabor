import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Page } from '../../shared/http/page';
import { CostQuery, ProductCost } from './costing.model';

export const COSTING_URL = '/api/v1/costing/products';

/** Read-only: the cost and estimated margin of the menu products (administrator). */
@Service()
export class CostingService {
  readonly #http = inject(HttpClient);

  list(query: CostQuery): Promise<Page<ProductCost>> {
    let params = new HttpParams().set('sort', query.sort).set('direction', query.direction).set('page', query.page).set('size', query.size);
    if (query.q.trim()) params = params.set('q', query.q.trim());
    if (query.status !== 'ALL') params = params.set('status', query.status);
    return firstValueFrom(this.#http.get<Page<ProductCost>>(COSTING_URL, { params }));
  }

  get(productId: number): Promise<ProductCost> {
    return firstValueFrom(this.#http.get<ProductCost>(`${COSTING_URL}/${productId}`));
  }
}
