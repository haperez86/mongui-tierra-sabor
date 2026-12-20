import { Component, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { formatCop } from '../accounts/accounts.model';
import { CORRECTION_REASON_MAX, CorrectionResult, PaidAccount } from './corrections.model';
import { CorrectionsService } from './corrections.service';

/** "Anular cobro": the account and its payment become VOIDED; optionally the stock of the sale is put back. */
@Component({
  selector: 'app-void-account-dialog',
  imports: [Dialog],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Anular el cobro del ticket #' + account().ticketNumber" [busy]="busy()" (closed)="closed.emit()">
      <p data-testid="void-account-summary">
        Mesa {{ account().tableNumber }} · {{ money(account().total) }}. La cuenta y su pago pasan a anulados y dejan de
        contar en ventas y en el efectivo esperado de su caja.
      </p>
      <label class="check-row">
        <input type="checkbox" data-testid="void-account-restock" [checked]="restock()" (change)="setRestock($event)" />
        <span>Reponer stock</span>
      </label>
      <div class="field">
        <label for="void-account-reason">Motivo (obligatorio)</label>
        <textarea id="void-account-reason" rows="2" data-testid="void-account-reason" [attr.maxlength]="maxReason" [value]="reason()" (input)="setReason($event)"></textarea>
      </div>
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="void-account-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" data-testid="cancel-void-account" [disabled]="busy()" (click)="closed.emit()">Volver</button>
        <button type="button" class="btn danger" data-testid="confirm-void-account" [disabled]="!canConfirm()" (click)="confirm()">
          {{ busy() ? 'Anulando…' : 'Anular cobro' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class VoidAccountDialog {
  readonly #service = inject(CorrectionsService);

  readonly account = input.required<PaidAccount>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly restock = signal(false);
  protected readonly maxReason = CORRECTION_REASON_MAX;
  protected readonly money = formatCop;

  protected canConfirm(): boolean {
    return !this.busy() && this.account().voidable && this.reason().trim().length > 0;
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
        await this.#service.voidAccount(this.account().accountId, {
          expectedVersion: this.account().version,
          restock: this.restock(),
          reason: this.reason().trim(),
        }),
      );
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo anular el cobro.'));
      if ((e as { status?: number }).status === 409) {
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
