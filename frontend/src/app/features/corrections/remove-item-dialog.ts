import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { InitialFocus } from './initial-focus';
import { Dialog } from '../../shared/dialog/dialog';
import { formatCop, ITEM_STATUS_LABELS, ItemStatus } from '../accounts/accounts.model';
import { CorrectionSummary, SummaryRow } from './correction-summary';
import { CorrectionResult, isReasonValid, OpenAccount, OpenAccountItem } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { ReasonField } from './reason-field';

/** "Quitar producto": removes one active item of an open account (the total is recalculated by the server). */
@Component({
  selector: 'app-remove-item-dialog',
  imports: [Dialog, InitialFocus, CorrectionSummary, ReasonField],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Quitar ' + item().productName" [busy]="busy()" (closed)="closed.emit()">
      <p class="lead" data-testid="remove-description">Quita este producto de la cuenta abierta.</p>
      <p class="impact" data-testid="remove-impact">
        <span class="icon" aria-hidden="true">⚠</span>
        <span>El plato queda cancelado y el total de la cuenta baja {{ money(item().subtotal) }}.</span>
      </p>
      <app-correction-summary data-testid="remove-summary" [rows]="rows()" />
      <label class="check-row" for="remove-restock">
        <input id="remove-restock" type="checkbox" data-testid="remove-restock" aria-describedby="remove-restock-help" [disabled]="busy()" [checked]="restock()" (change)="setRestock($event)" />
        <span class="text">
          <b>Devolver al inventario</b>
          <small id="remove-restock-help">Si lo marcas, los insumos del plato vuelven al stock. Déjalo sin marcar si el plato ya se preparó.</small>
        </span>
      </label>
      <app-reason-field fieldId="remove-reason" testId="remove-reason" [disabled]="busy()" [(value)]="reason" />
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="remove-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" cdkFocusInitial appInitialFocus data-testid="cancel-remove" [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="btn btn-confirm" data-testid="confirm-remove" [attr.aria-busy]="busy()" [disabled]="!canConfirm()" (click)="confirm()">
          @if (busy()) {<span class="spinner" aria-hidden="true"></span>Quitando…} @else {Quitar producto}
        </button>
      </div>
    </app-dialog>
  `,
})
export class RemoveItemDialog {
  readonly #service = inject(CorrectionsService);
  readonly #toast = inject(ToastService);

  readonly account = input.required<OpenAccount>();
  readonly item = input.required<OpenAccountItem>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  /** The server found the account changed (409): the list should be reloaded. */
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  /** Starts from the server's suggestion (checked when the dish was not ready yet); the administrator may change it. */
  protected readonly restock = linkedSignal(() => this.item().restockDefault);
  protected readonly money = formatCop;

  protected readonly rows = computed<SummaryRow[]>(() => {
    const a = this.account();
    const i = this.item();
    const status = ITEM_STATUS_LABELS[i.status as ItemStatus] ?? i.status;
    const rows: SummaryRow[] = [
      { label: 'Mesa', before: `${a.tableNumber}`, after: `${a.tableNumber}` },
      { label: 'Ticket', before: `#${a.ticketNumber}`, after: `#${a.ticketNumber}` },
      { label: 'Producto', before: i.productName, after: i.productName },
      { label: 'Cantidad', before: `${i.quantity}`, after: `${i.quantity}` },
      { label: 'Valor del ítem', before: formatCop(i.subtotal), after: `${formatCop(0)} (no cuenta)` },
      { label: 'Estado del ítem', before: status, after: 'Cancelado' },
      { label: 'Total de la cuenta', before: formatCop(a.total), after: formatCop(a.total - i.subtotal) },
    ];
    if (i.stockDeducted) {
      rows.push({ label: 'Inventario', before: 'Descontado', after: this.restock() ? 'Se devuelve al stock' : 'Sigue descontado' });
    }
    return rows;
  });

  protected canConfirm(): boolean {
    return !this.busy() && isReasonValid(this.reason());
  }

  protected setRestock(event: Event): void {
    this.restock.set((event.target as HTMLInputElement).checked);
  }

  protected async confirm(): Promise<void> {
    if (!this.canConfirm()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.done.emit(
        await this.#service.removeItem(this.item().itemId, {
          expectedVersion: this.account().version,
          restock: this.restock(),
          reason: this.reason().trim(),
        }),
      );
    } catch (e) {
      const message = problemMessage(e, 'No se pudo quitar el producto.');
      this.error.set(message);
      this.#toast.error(message);
      if ((e as { status?: number }).status === 409) {
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
