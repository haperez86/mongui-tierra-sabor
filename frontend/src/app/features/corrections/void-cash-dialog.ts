import { Component, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { CORRECTION_REASON_MAX, CashSessionRow, CorrectionResult } from './corrections.model';
import { CorrectionsService } from './corrections.service';

/** "Anular caja": a cash session without active payments is voided with its movements; a new one can be opened. */
@Component({
  selector: 'app-void-cash-dialog',
  imports: [Dialog],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Anular la caja #' + session().id" [busy]="busy()" (closed)="closed.emit()">
      <p data-testid="void-cash-summary">
        La caja y sus movimientos pasan a anulados. Después podrás abrir una caja nueva.
      </p>
      <div class="field">
        <label for="void-cash-reason">Motivo (obligatorio)</label>
        <textarea id="void-cash-reason" rows="2" data-testid="void-cash-reason" [attr.maxlength]="maxReason" [value]="reason()" (input)="setReason($event)"></textarea>
      </div>
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="void-cash-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" data-testid="cancel-void-cash" [disabled]="busy()" (click)="closed.emit()">Volver</button>
        <button type="button" class="btn danger" data-testid="confirm-void-cash" [disabled]="!canConfirm()" (click)="confirm()">
          {{ busy() ? 'Anulando…' : 'Anular caja' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class VoidCashDialog {
  readonly #service = inject(CorrectionsService);

  readonly session = input.required<CashSessionRow>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly maxReason = CORRECTION_REASON_MAX;

  protected canConfirm(): boolean {
    return !this.busy() && this.session().voidable && this.reason().trim().length > 0;
  }

  protected setReason(event: Event): void {
    this.reason.set((event.target as HTMLTextAreaElement).value);
  }

  protected async confirm(): Promise<void> {
    if (!this.canConfirm()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.done.emit(
        await this.#service.voidCashSession(this.session().id, {
          expectedVersion: this.session().version,
          reason: this.reason().trim(),
        }),
      );
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo anular la caja.'));
      if ((e as { status?: number }).status === 409) {
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
