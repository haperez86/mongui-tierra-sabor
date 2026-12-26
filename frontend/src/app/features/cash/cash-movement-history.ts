import { Component, OnInit, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Pager } from '../../shared/pager/pager';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { today } from '../orders/orders-page';
import { formatWhen } from '../orders/orders.model';
import { CashHistoryMovement, CashMovementType } from './cash.model';
import { CashService } from './cash.service';

/** Movements tab of the cash history: every shift, newest first, by day range, type and shift number. Read only. */
@Component({
  selector: 'app-cash-movement-history',
  imports: [CopCurrencyPipe, Pager],
  templateUrl: './cash-movement-history.html',
  styleUrl: './cash-history-page.scss',
})
export class CashMovementHistory implements OnInit {
  readonly #service = inject(CashService);

  protected readonly from = signal(daysAgo(29));
  protected readonly to = signal(today());
  protected readonly type = signal<CashMovementType | ''>('');
  protected readonly session = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly rows = signal<readonly CashHistoryMovement[]>([]);
  protected readonly page = signal(0);
  protected readonly size = signal(20);
  protected readonly total = signal(0);
  protected readonly when = formatWhen;
  #applied: { from: string; to: string; type: CashMovementType | ''; sessionId: number | null } = { from: '', to: '', type: '', sessionId: null };
  #requestId = 0;

  ngOnInit(): void {
    this.load();
  }

  protected onInput(target: 'from' | 'to' | 'session', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  protected onType(event: Event): void {
    this.type.set((event.target as HTMLSelectElement).value as CashMovementType | '');
  }

  protected load(): void {
    this.formError.set('');
    const shift = this.session().trim();
    if (this.from() && this.to() && this.from() > this.to()) {
      this.formError.set('La fecha inicial no puede ser posterior a la final.');
      return;
    }
    if (shift && !/^[1-9]\d*$/.test(shift)) {
      this.formError.set('El turno es un número, por ejemplo 12.');
      return;
    }
    this.#applied = { from: this.from(), to: this.to(), type: this.type(), sessionId: shift ? Number(shift) : null };
    void this.#fetch(0);
  }

  protected goTo(page: number): void {
    if (!this.loading()) void this.#fetch(page);
  }

  protected setSize(size: number): void {
    if (this.loading()) return;
    this.size.set(size);
    void this.#fetch(0);
  }

  async #fetch(page: number): Promise<void> {
    const id = ++this.#requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.#service.movementHistory({ ...this.#applied, page, size: this.size() });
      if (id !== this.#requestId) return;
      this.rows.set(result.movements);
      this.page.set(result.page);
      this.total.set(result.totalElements);
    } catch (e) {
      if (id === this.#requestId) this.error.set(problemMessage(e, 'No se pudo cargar el historial de movimientos.'));
    } finally {
      if (id === this.#requestId) this.loading.set(false);
    }
  }
}

/** Day `n` days before today ('YYYY-MM-DD'), local calendar. */
function daysAgo(n: number): string {
  const date = new Date();
  date.setDate(date.getDate() - n);
  return today(date);
}
