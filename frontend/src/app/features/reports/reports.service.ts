import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ReportQuery, SalesReport } from './report.model';

export const SALES_REPORT_URL = '/api/v1/reports/sales';

/** Admin reports. The range limit (366 days) and every figure are decided by the backend. */
@Service()
export class ReportsService {
  readonly #http = inject(HttpClient);

  sales(query: ReportQuery): Promise<SalesReport> {
    let params = new HttpParams();
    if (query.from || query.to) {
      if (query.from) params = params.set('from', query.from);
      if (query.to) params = params.set('to', query.to);
    } else if (query.month) {
      params = params.set('month', query.month);
    }
    return firstValueFrom(this.#http.get<SalesReport>(SALES_REPORT_URL, { params }));
  }
}
