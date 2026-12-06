import { Component, OnInit, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { SalesReport } from './report.model';
import { ReportsService } from './reports.service';

export const RANGE_INCOMPLETE = 'Indica la fecha inicial y la final del rango.';
export const RANGE_ORDER = 'La fecha inicial no puede ser posterior a la final.';

/** Current month as 'YYYY-MM' in local time. */
export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** "Informes" (admin): sales, payment methods, top products and kitchen times for a month or a free range. */
@Component({
  selector: 'app-reports-page',
  imports: [CopCurrencyPipe],
  templateUrl: './reports-page.html',
  styleUrl: './reports-page.scss',
})
export class ReportsPage implements OnInit {
  readonly #service = inject(ReportsService);

  protected readonly month = signal(currentMonth());
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly report = signal<SalesReport | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  protected onInput(target: 'month' | 'from' | 'to', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  protected clearRange(): void {
    this.from.set('');
    this.to.set('');
    void this.load();
  }

  protected async load(): Promise<void> {
    this.formError.set('');
    const from = this.from();
    const to = this.to();
    if (!!from !== !!to) {
      this.formError.set(RANGE_INCOMPLETE);
      return;
    }
    if (from && to && from > to) {
      this.formError.set(RANGE_ORDER);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      this.report.set(await this.#service.sales({ month: this.month(), from, to }));
    } catch (e) {
      this.report.set(null);
      this.error.set(problemMessage(e, 'No se pudo cargar el informe.'));
    } finally {
      this.loading.set(false);
    }
  }
}
