import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/notifications/toast.service';
import { IdentifyPanel } from './identify-panel';
import { ScanTable } from './scan-table';
import { TableAccessDialog } from './table-access-dialog';
import { TableForm } from './table-form';
import { TableToggleDialog } from './table-toggle-dialog';
import { DiningTable } from './tables.model';
import { TABLES_URL, TablesService } from './tables.service';

/**
 * Tables. The administrator manages them (create, capacity, activate, QR and PIN, printable QR sheet); the waiter
 * identifies a table by QR or number + PIN; the cashier only reads the active tables.
 */
@Component({
  selector: 'app-tables-page',
  imports: [TableForm, TableAccessDialog, TableToggleDialog, IdentifyPanel, ScanTable, RouterLink],
  templateUrl: './tables-page.html',
  styleUrl: './tables-page.scss',
})
export class TablesPage {
  readonly #auth = inject(AuthService);
  readonly #service = inject(TablesService);
  readonly #toast = inject(ToastService);
  protected readonly identify = viewChild(IdentifyPanel);

  protected readonly tables = httpResource<DiningTable[]>(() => TABLES_URL);
  protected readonly rows = computed(() =>
    this.tables.hasValue() ? [...this.tables.value()].sort((a, b) => a.number - b.number) : [],
  );
  protected readonly isAdmin = computed(() => this.#auth.role() === 'ADMIN');
  protected readonly isWaiter = computed(() => this.#auth.role() === 'WAITER');

  /** Waiter: the identification form is a secondary action; it opens on demand, or by itself while a table is identified. */
  protected readonly identifyOpen = signal(false);
  protected readonly showIdentify = computed(() => this.identifyOpen() || this.#service.current() !== null);

  /** Waiter: the full-screen QR scanner. */
  protected readonly scanning = signal(false);

  protected readonly creating = signal(false);
  protected readonly editing = signal<DiningTable | null>(null);
  protected readonly showing = signal<DiningTable | null>(null);
  protected readonly toggling = signal<DiningTable | null>(null);
  /** After activating a table: its current QR opens with a notice so it can be printed right away. */
  protected readonly reprint = signal(false);

  protected onScanPicked(table: DiningTable): void {
    this.scanning.set(false);
    this.pick(table);
  }

  protected toggleIdentify(): void {
    this.identifyOpen.update((open) => !open);
  }

  /** Tapping a table starts its identification: the panel opens with the number filled in and the PIN focused. */
  protected pick(table: DiningTable): void {
    this.identifyOpen.set(true);
    setTimeout(() => {
      this.identify()?.prefill(table.number);
      document.getElementById('identify-title')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  protected onSaved(table: DiningTable): void {
    const edited = this.editing() !== null;
    this.creating.set(false);
    this.editing.set(null);
    this.#toast.success(`Mesa ${table.number} ${edited ? 'actualizada' : 'creada'}.`);
    this.tables.reload();
  }

  protected onToggled(updated: DiningTable): void {
    this.toggling.set(null);
    this.tables.reload();
    if (updated.active) {
      this.#toast.success(`Mesa ${updated.number} activada con un QR nuevo.`);
      this.reprint.set(true);
      this.showing.set(updated);
    } else {
      this.#toast.success(`Mesa ${updated.number} desactivada: su QR impreso ya no funciona.`);
    }
  }

  protected closeAccess(): void {
    this.showing.set(null);
    this.reprint.set(false);
  }
}
