import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { DiningTable } from './tables.model';
import { TablesService } from './tables.service';

/**
 * Confirmation before activating or deactivating a table (Administrator). Both operations rotate the table QR once, so
 * the printed one stops working: the dialog says so up front. A table with an open account cannot be deactivated; the
 * server is the one that enforces it, and its reason is shown here instead of closing the dialog.
 */
@Component({
  selector: 'app-table-toggle-dialog',
  imports: [Dialog],
  templateUrl: './table-toggle-dialog.html',
})
export class TableToggleDialog {
  readonly #service = inject(TablesService);

  readonly table = input.required<DiningTable>();
  readonly changed = output<DiningTable>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly activating = computed(() => !this.table().active);
  /** What the list shows now; the server decides on confirm, so a stale list still gets the real answer. */
  protected readonly occupied = computed(() => this.table().active && this.table().status === 'OCCUPIED');

  protected async confirm(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.changed.emit(await this.#service.setActive(this.table().id, this.activating()));
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo cambiar el estado de la mesa.'));
    } finally {
      this.busy.set(false);
    }
  }
}
