import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { RELEASE_REASON_MAX, Released } from './tables.model';
import { DiningTable } from './tables.model';
import { TablesService } from './tables.service';

/**
 * "Liberar mesa" (Administrator and Cashier). Shows who has the table, the ticket and whether it has orders. Without
 * orders it just frees the table. With orders, only the administrator can force it: that cancels the dishes not yet
 * delivered and leaves the delivered ones recorded as not charged, so a reason is mandatory. The server is the
 * authority (version, role, orders): its answer is shown here instead of closing the dialog.
 */
@Component({
  selector: 'app-release-table-dialog',
  imports: [Dialog],
  templateUrl: './release-table-dialog.html',
})
export class ReleaseTableDialog {
  readonly #service = inject(TablesService);

  /** The occupied table, as the list shows it now (its account carries the version to send back). */
  readonly table = input.required<DiningTable>();
  /** Only the administrator may force the release of a table with orders. */
  readonly canForce = input(false);
  readonly released = output<Released>();
  readonly closed = output<void>();
  /** The server found the account changed (409): the list should be reloaded. */
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly force = signal(false);
  protected readonly reason = signal('');
  protected readonly maxReason = RELEASE_REASON_MAX;

  protected readonly account = computed(() => this.table().account);
  protected readonly hasOrders = computed(() => this.account()?.hasOrders === true);
  /** With orders and no force the server answers 409, so the button waits for the administrator's explicit choice. */
  protected readonly needsForce = computed(() => this.hasOrders());
  protected readonly reasonMissing = computed(() => this.force() && this.reason().trim().length === 0);
  protected readonly canConfirm = computed(() => {
    if (this.busy() || this.account()?.version === undefined) return false;
    if (!this.hasOrders()) return true;
    return this.canForce() && this.force() && !this.reasonMissing();
  });

  protected setReason(event: Event): void {
    this.reason.set((event.target as HTMLTextAreaElement).value);
  }

  protected setForce(event: Event): void {
    this.force.set((event.target as HTMLInputElement).checked);
  }

  protected async confirm(): Promise<void> {
    const version = this.account()?.version;
    if (!this.canConfirm() || version === undefined) return;
    this.busy.set(true);
    this.error.set(null);
    const reason = this.reason().trim();
    try {
      this.released.emit(
        await this.#service.release(this.table().id, {
          expectedVersion: version,
          force: this.hasOrders() && this.force(),
          ...(reason ? { reason } : {}),
        }),
      );
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo liberar la mesa.'));
      if ((e as { status?: number }).status === 409) {
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
