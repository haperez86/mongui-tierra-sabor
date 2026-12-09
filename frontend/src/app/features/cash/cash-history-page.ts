import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Pager } from '../../shared/pager/pager';
import { ElectronicRecap } from './electronic-recap';
import { problemMessage } from '../../core/http/problem';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { today } from '../orders/orders-page';
import { formatWhen } from '../orders/orders.model';
import { CASH_RESULT_LABELS, CashHistoryRow, CashSession } from './cash.model';
import { CashService } from './cash.service';

export const HISTORY_RANGE_ORDER = 'La fecha inicial no puede ser posterior a la final.';
export const HISTORY_PAGE_SIZE = 20;

/** Day `n` days before `iso` ('YYYY-MM-DD'), local calendar. */
export function daysBefore(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return today(new Date(y, m - 1, d - n));
}

/** "Historial de caja" (admin): closed sessions by day range, with who opened/closed, figures and the movements of each one. */
@Component({
  selector: 'app-cash-history-page',
  imports: [RouterLink, CopCurrencyPipe, Pager, ElectronicRecap],
  templateUrl: './cash-history-page.html',
  styleUrl: './cash-history-page.scss',
})
export class CashHistoryPage implements OnInit {
  readonly #service = inject(CashService);

  protected readonly from = signal(daysBefore(today(), 29));
  protected readonly to = signal(today());
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly rows = signal<readonly CashHistoryRow[]>([]);
  protected readonly page = signal(0);
  protected readonly size = signal(HISTORY_PAGE_SIZE);
  protected readonly totalPages = signal(0);
  protected readonly total = signal(0);
  protected readonly openId = signal<number | null>(null);
  protected readonly detail = signal<CashSession | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly detailError = signal('');
  /** The range of the last query: changing page or size keeps it even if the date fields were edited afterwards. */
  readonly #applied = signal({ from: '', to: '' });
  /** Discards the answer of a request that a newer one has replaced. */
  #requestId = 0;

  protected readonly resultLabels = CASH_RESULT_LABELS;
  protected readonly when = formatWhen;

  ngOnInit(): void {
    void this.load(0);
  }

  protected onInput(target: 'from' | 'to', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  protected setSize(size: number): void {
    if (this.loading()) return;
    this.size.set(size);
    void this.#fetch(0);
  }

  /** "Consultar": validates the range, applies it and shows page 1. */
  protected async load(page = 0): Promise<void> {
    this.formError.set('');
    if (this.from() && this.to() && this.from() > this.to()) {
      this.formError.set(HISTORY_RANGE_ORDER);
      return;
    }
    this.#applied.set({ from: this.from(), to: this.to() });
    await this.#fetch(page);
  }

  /** Pager: another page of the applied range; ignored while a request is in flight (no duplicate loads). */
  protected goTo(page: number): void {
    if (this.loading()) return;
    void this.#fetch(page);
  }

  async #fetch(page: number): Promise<void> {
    const id = ++this.#requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.#service.history({ ...this.#applied(), page, size: this.size() });
      if (id !== this.#requestId) return;
      this.rows.set(result.sessions);
      this.page.set(result.page);
      this.totalPages.set(result.totalPages);
      this.total.set(result.totalElements);
      this.openId.set(null);
      this.detail.set(null);
    } catch (e) {
      if (id === this.#requestId) this.error.set(problemMessage(e, 'No se pudo cargar el historial de caja.'));
    } finally {
      if (id === this.#requestId) this.loading.set(false);
    }
  }

  /** Opens (or closes) the movements and count of one session; the detail is fetched on demand. */
  protected async toggle(id: number): Promise<void> {
    if (this.openId() === id) {
      this.openId.set(null);
      this.detail.set(null);
      return;
    }
    this.openId.set(id);
    this.detail.set(null);
    this.detailError.set('');
    this.detailLoading.set(true);
    try {
      const session = await this.#service.session(id);
      if (this.openId() === id) this.detail.set(session);
    } catch (e) {
      if (this.openId() === id) this.detailError.set(problemMessage(e, 'No se pudo cargar el detalle del turno.'));
    } finally {
      this.detailLoading.set(false);
    }
  }
}
