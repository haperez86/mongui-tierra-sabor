import { Component, computed, input, output } from '@angular/core';
import { PAGE_SIZES } from './paging';

/**
 * Pager of a table or list: "Mostrando X–Y de N", page size (10, 20 or 50) and Anterior / Siguiente. It only shows
 * when the list is longer than the smallest page size. `page` is 0-based.
 */
@Component({
  selector: 'app-pager',
  template: `
    @if (total() > sizes[0]) {
      <nav class="pager" aria-label="Paginación" data-testid="pager">
        <span class="range muted" data-testid="pager-range" aria-live="polite">Mostrando {{ from() }}–{{ to() }} de {{ total() }}</span>
        <label class="per-page">
          <span>Por página</span>
          <select data-testid="pager-size" [value]="size()" [disabled]="busy()" (change)="sizeChange.emit(+$any($event.target).value)">
            @for (s of sizes; track s) {
              <option [value]="s" [selected]="s === size()">{{ s }}</option>
            }
          </select>
        </label>
        <div class="buttons">
          <button type="button" class="btn small" data-testid="pager-prev" [disabled]="busy() || page() === 0" (click)="pageChange.emit(page() - 1)">Anterior</button>
          <span class="muted" data-testid="pager-page">{{ page() + 1 }} / {{ pages() }}</span>
          <button type="button" class="btn small" data-testid="pager-next" [disabled]="busy() || page() + 1 >= pages()" (click)="pageChange.emit(page() + 1)">Siguiente</button>
        </div>
      </nav>
    }
  `,
  styles: `
    .pager {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 16px;
      margin-top: 12px;
    }
    .per-page {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    .per-page select {
      min-height: var(--tap-min);
      padding: 6px 10px;
      border: 1px solid var(--line);
      border-radius: var(--radius-btn);
      background: var(--white);
      font-size: 16px;
    }
    .buttons {
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }
    .buttons .btn {
      min-height: var(--tap-min);
    }
  `,
})
export class Pager {
  readonly total = input.required<number>();
  readonly page = input.required<number>();
  readonly size = input.required<number>();
  /** A server-paged list is loading: the controls wait. */
  readonly busy = input(false);
  readonly pageChange = output<number>();
  readonly sizeChange = output<number>();

  protected readonly sizes = PAGE_SIZES;
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.size())));
  protected readonly from = computed(() => (this.total() === 0 ? 0 : this.page() * this.size() + 1));
  protected readonly to = computed(() => Math.min(this.total(), (this.page() + 1) * this.size()));
}
