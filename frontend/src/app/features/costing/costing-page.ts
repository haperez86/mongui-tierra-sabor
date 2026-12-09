import { Component, OnInit, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Page } from '../../shared/http/page';
import { Pager } from '../../shared/pager/pager';
import { CostDetailDialog } from './cost-detail-dialog';
import {
  COST_FILTER_LABELS,
  COST_SORT_LABELS,
  COST_STATUS_LABELS,
  CostSort,
  CostStatusFilter,
  ProductCost,
  costText,
  formatPercent,
  formatPesos,
} from './costing.model';
import { CostingService } from './costing.service';

/** Costs (administrator, read-only): theoretical cost and estimated gross margin of every menu product. */
@Component({
  selector: 'app-costing-page',
  imports: [Pager, CostDetailDialog],
  templateUrl: './costing-page.html',
  styleUrl: './costing-page.scss',
})
export class CostingPage implements OnInit {
  readonly #service = inject(CostingService);
  readonly #toast = inject(ToastService);
  #request = 0;

  protected readonly search = signal('');
  protected readonly status = signal<CostStatusFilter>('ALL');
  protected readonly sort = signal<CostSort>('name');
  protected readonly direction = signal<'asc' | 'desc'>('asc');
  protected readonly page = signal(0);
  protected readonly size = signal(10);
  protected readonly data = signal<Page<ProductCost> | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly viewing = signal<number | null>(null);

  protected readonly statusLabels = COST_STATUS_LABELS;
  protected readonly filterLabels = COST_FILTER_LABELS;
  protected readonly filters = Object.keys(COST_FILTER_LABELS) as CostStatusFilter[];
  protected readonly sortLabels = COST_SORT_LABELS;
  protected readonly sorts = Object.keys(COST_SORT_LABELS) as CostSort[];
  protected readonly pesos = formatPesos;
  protected readonly percent = formatPercent;
  protected readonly costText = costText;

  ngOnInit(): void {
    void this.load();
  }

  /** Loads the current page. A slower, older answer never replaces a newer one. */
  protected async load(): Promise<void> {
    const mine = ++this.#request;
    this.loading.set(true);
    this.failed.set(false);
    try {
      const result = await this.#service.list({
        q: this.search(),
        status: this.status(),
        sort: this.sort(),
        direction: this.direction(),
        page: this.page(),
        size: this.size(),
      });
      if (mine === this.#request) this.data.set(result);
    } catch (e) {
      if (mine === this.#request) {
        this.failed.set(true);
        this.#toast.error(problemMessage(e, 'No se pudo cargar el listado de costos.'));
      }
    } finally {
      if (mine === this.#request) this.loading.set(false);
    }
  }

  protected restart(): void {
    this.page.set(0);
    void this.load();
  }

  protected onSearch(event: Event): void {
    event.preventDefault();
    this.restart();
  }

  protected clearSearch(): void {
    this.search.set('');
    this.restart();
  }

  protected onStatus(value: string): void {
    this.status.set(value as CostStatusFilter);
    this.restart();
  }

  protected onSort(value: string): void {
    this.sort.set(value as CostSort);
    this.restart();
  }

  protected onDirection(value: string): void {
    this.direction.set(value === 'desc' ? 'desc' : 'asc');
    this.restart();
  }

  protected goTo(page: number): void {
    this.page.set(page);
    void this.load();
  }

  protected setSize(size: number): void {
    this.size.set(size);
    this.restart();
  }
}
