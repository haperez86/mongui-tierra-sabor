import { HttpClient } from '@angular/common/http';
import { DestroyRef, Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { businessToday } from '../../../shared/dates/business-date';
import { AccountsService } from '../../accounts/accounts.service';
import { CashService } from '../../cash/cash.service';
import { ALERTS_URL } from '../../inventory/inventory.service';
import { StockAlert } from '../../inventory/inventory.model';
import { KITCHEN_BOARD_URL, KitchenBoard } from '../../kitchen/kitchen.model';
import { ReportsService } from '../../reports/reports.service';
import { TABLES_URL } from '../../tables/tables.service';
import { DiningTable } from '../../tables/tables.model';
import { REFRESH } from './dashboard.model';
import { Poller, PollerEnv } from './poller';

export const POLLER_ENV: PollerEnv = {
  visible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  now: () => new Date(),
};

/**
 * The six sources of the administrator's dashboard, each with its own poller (see `REFRESH`). It is provided by the
 * dashboard component, so it exists, and polls, only while an administrator has the dashboard open: leaving the page
 * destroys it and with it every timer. Other roles never create it, so they never make these requests.
 */
@Service()
export class DashboardService {
  readonly #http = inject(HttpClient);
  readonly #reports = inject(ReportsService);
  readonly #cash = inject(CashService);
  readonly #accounts = inject(AccountsService);

  /** Collected today and average ticket. A single business day is `from == to` (inclusive range, business zone). */
  readonly sales = new Poller(() => {
    const today = businessToday();
    return this.#reports.sales({ month: '', from: today, to: today });
  }, REFRESH.sales, POLLER_ENV);
  /** `null` data = closed register (404 CASH_NOT_OPEN is a state, not an error). */
  readonly cash = new Poller(() => this.#cash.current(), REFRESH.cash, POLLER_ENV);
  readonly accounts = new Poller(() => this.#accounts.list(), REFRESH.accounts, POLLER_ENV);
  readonly tables = new Poller(() => firstValueFrom(this.#http.get<DiningTable[]>(TABLES_URL)), REFRESH.tables, POLLER_ENV);
  readonly kitchen = new Poller(() => firstValueFrom(this.#http.get<KitchenBoard>(KITCHEN_BOARD_URL)), REFRESH.kitchen, POLLER_ENV);
  readonly stock = new Poller(() => firstValueFrom(this.#http.get<StockAlert[]>(ALERTS_URL)), REFRESH.stock, POLLER_ENV);

  readonly #pollers = [this.sales, this.cash, this.accounts, this.tables, this.kitchen, this.stock];
  readonly #onVisibility = () => this.#pollers.forEach((p) => p.visibilityChanged());

  constructor() {
    document.addEventListener('visibilitychange', this.#onVisibility);
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  start(): void {
    this.#pollers.forEach((p) => p.start());
  }

  stop(): void {
    document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#pollers.forEach((p) => p.stop());
  }
}
