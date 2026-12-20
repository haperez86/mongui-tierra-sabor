import { Component, inject, input, linkedSignal, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { formatCop } from '../accounts/accounts.model';
import { CORRECTION_REASON_MAX, CorrectionResult, OpenAccount, OpenAccountItem } from './corrections.model';
import { CorrectionsService } from './corrections.service';

/** "Quitar producto": removes one active item of an open account (the total is recalculated by the server). */
@Component({
  selector: 'app-remove-item-dialog',
  imports: [Dialog],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Quitar ' + item().productName" [busy]="busy()" (closed)="closed.emit()">
      <p data-testid="remove-summary">
        Mesa {{ account().tableNumber }} · ticket #{{ account().ticketNumber }}: {{ item().quantity }} ×
        {{ item().productName }} ({{ money(item().subtotal) }}). El total de la cuenta se recalcula.
      </p>
      <label class="check-row">
        <input type="checkbox" data-testid="remove-restock" [checked]="restock()" (change)="setRestock($event)" />
        <span>Devolver al inventario</span>
      </label>
      <div class="field">
        <label for="remove-reason">Motivo (obligatorio)</label>
        <textarea id="remove-reason" rows="2" data-testid="remove-reason" [attr.maxlength]="maxReason" [value]="reason()" (input)="setReason($event)"></textarea>
      </div>
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="remove-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" data-testid="cancel-remove" [disabled]="busy()" (click)="closed.emit()">Volver</button>
        <button type="button" class="btn danger" data-testid="confirm-remove" [disabled]="!canConfirm()" (click)="confirm()">
          {{ busy() ? 'Quitando…' : 'Quitar producto' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class RemoveItemDialog {
  readonly #service = inject(CorrectionsService);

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
  protected readonly maxReason = CORRECTION_REASON_MAX;
  protected readonly money = formatCop;

  protected canConfirm(): boolean {
    return !this.busy() && this.reason().trim().length > 0;
  }

  protected setReason(event: Event): void {
    this.reason.set((event.target as HTMLTextAreaElement).value);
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
      this.error.set(problemMessage(e, 'No se pudo quitar el producto.'));
      if ((e as { status?: number }).status === 409) {
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
