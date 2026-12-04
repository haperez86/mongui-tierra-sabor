import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { Article, MOVEMENT_LABELS, MovementPage, REASON_LABELS, formatQuantity } from './inventory.model';
import { InventoryService } from './inventory.service';

/** Movement history of one article, newest first, 10 per page. */
@Component({
  selector: 'app-history-dialog',
  imports: [Dialog, DatePipe],
  templateUrl: './history-dialog.html',
  styleUrl: './history-dialog.scss',
})
export class HistoryDialog implements OnInit {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);

  readonly article = input.required<Article>();
  readonly closed = output<void>();

  protected readonly data = signal<MovementPage | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly format = (base: number) => formatQuantity(base, this.article());
  protected readonly reasonLabels = REASON_LABELS;
  protected readonly labels = MOVEMENT_LABELS;

  ngOnInit(): void {
    void this.load(0);
  }

  protected async load(page: number): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      this.data.set(await this.#service.history(this.article().id, page));
    } catch (e) {
      this.failed.set(true);
      this.#toast.error(problemMessage(e, 'No se pudo cargar el historial.'));
    } finally {
      this.loading.set(false);
    }
  }
}
