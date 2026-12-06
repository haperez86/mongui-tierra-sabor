import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OrderQuery, OrdersPage } from './orders.model';

export const ORDERS_URL = '/api/v1/orders';

/** Admin supervision of commands (read-only). Filtering by range, table and dish status is decided by the backend. */
@Service()
export class OrdersService {
  readonly #http = inject(HttpClient);

  search(query: OrderQuery): Promise<OrdersPage> {
    let params = new HttpParams();
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.table) params = params.set('table', query.table);
    if (query.status) params = params.set('status', query.status);
    return firstValueFrom(this.#http.get<OrdersPage>(ORDERS_URL, { params }));
  }
}
