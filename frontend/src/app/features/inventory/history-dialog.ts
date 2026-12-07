import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { RouterLink } from '@angular/router';
import { Dialog } from '../../shared/dialog/dialog';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { SupplierService } from '../suppliers/supplier.service';
import { Article, MOVEMENT_LABELS, MovementPage, REASON_LABELS, formatQuantity } from './inventory.model';
import { InventoryService } from './inventory.service';

/** Movement history of one article, newest first, 10 per page. */
@Component({
  selector: 'app-history-dialog',
  imports: [Dialog, DatePipe, RouterLink, CopCurrencyPipe],
  templateUrl: './history-dialog.html',
  styleUrl: './history-dialog.scss',
})
export class HistoryDialog implements OnInit {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);
  readonly #suppliers = inject(SupplierService);

  readonly article = input.required<Article>();
  readonly closed = output<void>();

  protected readonly data = signal<MovementPage | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly format = (base: number) => formatQuantity(base, this.article());
  protected readonly reasonLabels = REASON_LABELS;
  protected readonly labels = MOVEMENT_LABELS;
  /** Real supplier names of the purchases on this page, by id. A name that cannot be read stays absent: the id is shown instead. */
  protected readonly supplierNames = signal<ReadonlyMap<number, string>>(new Map());

  ngOnInit(): void {
    void this.load(0);
  }

  protected async load(page: number): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const loaded = await this.#service.history(this.article().id, page);
      this.data.set(loaded);
      void this.#loadSuppliers(loaded);
    } catch (e) {
      this.failed.set(true);
      this.#toast.error(problemMessage(e, 'No se pudo cargar el historial.'));
    } finally {
      this.loading.set(false);
    }
  }

  async #loadSuppliers(page: MovementPage): Promise<void> {
    const known = this.supplierNames();
    const ids = [...new Set(page.content.map((m) => m.supplierId).filter((id): id is number => id != null && !known.has(id)))];
    if (ids.length === 0) return;
    const found = await Promise.all(ids.map((id) => this.#suppliers.get(id).then((s) => [id, s.name] as const).catch(() => null)));
    this.supplierNames.set(new Map([...known, ...found.filter((f): f is readonly [number, string] => f !== null)]));
  }
}
