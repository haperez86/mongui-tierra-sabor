import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { InitialFocus } from './initial-focus';
import { Dialog } from '../../shared/dialog/dialog';
import { formatBusinessDateTime } from '../../shared/dates/business-date';
import { formatCop } from '../accounts/accounts.model';
import { CorrectionSummary, SummaryRow } from './correction-summary';
import { CashSessionRow, cashStatusLabel, CorrectionResult, isReasonValid } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { ReasonField } from './reason-field';

/** "Anular caja": a cash session without active payments is voided with its movements; a new one can be opened. */
@Component({
  selector: 'app-void-cash-dialog',
  imports: [Dialog, InitialFocus, CorrectionSummary, ReasonField],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Anular la caja #' + session().id" [busy]="busy()" (closed)="closed.emit()">
      <p class="lead" data-testid="void-cash-description">Anula una caja que no tiene pagos activos.</p>
      <p class="impact" data-testid="void-cash-impact">
        <span class="icon" aria-hidden="true">⚠</span>
        <span>La caja y sus movimientos quedan anulados; podrás abrir una nueva.</span>
      </p>
      <app-correction-summary data-testid="void-cash-summary" [rows]="rows()" />
      <app-reason-field fieldId="void-cash-reason" testId="void-cash-reason" [disabled]="busy()" [(value)]="reason" />
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="void-cash-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" cdkFocusInitial appInitialFocus data-testid="cancel-void-cash" [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="btn btn-confirm" data-testid="confirm-void-cash" [attr.aria-busy]="busy()" [disabled]="!canConfirm()" (click)="confirm()">
          @if (busy()) {<span class="spinner" aria-hidden="true"></span>Anulando…} @else {Anular caja}
        </button>
      </div>
    </app-dialog>
  `,
})
export class VoidCashDialog {
  readonly #service = inject(CorrectionsService);
  readonly #toast = inject(ToastService);

  readonly session = input.required<CashSessionRow>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');

  protected readonly rows = computed<SummaryRow[]>(() => {
    const s = this.session();
    const opened = formatBusinessDateTime(s.openedAt) || '—';
    return [
      { label: 'Caja', before: `#${s.id}`, after: `#${s.id}` },
      { label: 'Estado', before: cashStatusLabel(s.status), after: 'Anulada' },
      { label: 'Abierta el', before: opened, after: opened },
      { label: 'Base de apertura', before: formatCop(s.openingAmount), after: formatCop(s.openingAmount) },
      { label: 'Pagos activos', before: `${s.activePayments}`, after: `${s.activePayments}` },
      { label: 'Ingresos en efectivo', before: formatCop(s.cashIn), after: 'Anulados' },
      { label: 'Egresos en efectivo', before: formatCop(s.cashOut), after: 'Anulados' },
    ];
  });

  protected canConfirm(): boolean {
    return !this.busy() && this.session().voidable && isReasonValid(this.reason());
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
      const message = problemMessage(e, 'No se pudo anular la caja.');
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
