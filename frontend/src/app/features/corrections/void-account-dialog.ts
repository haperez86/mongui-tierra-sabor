import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { InitialFocus } from './initial-focus';
import { Dialog } from '../../shared/dialog/dialog';
import { formatBusinessDateTime } from '../../shared/dates/business-date';
import { formatCop } from '../accounts/accounts.model';
import { CorrectionSummary, SummaryRow } from './correction-summary';
import { cashStatusLabel, CorrectionResult, isReasonValid, methodLabel, PaidAccount } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { ReasonField } from './reason-field';

/** "Anular cuenta cobrada": the account and its payment become VOIDED; optionally the stock of the sale is put back. */
@Component({
  selector: 'app-void-account-dialog',
  imports: [Dialog, InitialFocus, CorrectionSummary, ReasonField],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Anular la cuenta cobrada del ticket #' + account().ticketNumber" [busy]="busy()" (closed)="closed.emit()">
      <p class="lead" data-testid="void-account-description">Anula una cuenta que ya se cobró (por ejemplo, un cobro hecho por error).</p>
      <p class="impact" data-testid="void-account-impact">
        <span class="icon" aria-hidden="true">⚠</span>
        <span>El pago dejará de contar en caja e informes. La cuenta y su pago quedan anulados.</span>
      </p>
      <app-correction-summary data-testid="void-account-summary" [rows]="rows()" />
      <label class="check-row" for="void-account-restock">
        <input id="void-account-restock" type="checkbox" data-testid="void-account-restock" aria-describedby="void-account-restock-help" [disabled]="busy()" [checked]="restock()" (change)="setRestock($event)" />
        <span class="text">
          <b>Reponer stock</b>
          <small id="void-account-restock-help">Si lo marcas, los insumos de los platos vendidos vuelven al inventario.</small>
        </span>
      </label>
      <app-reason-field fieldId="void-account-reason" testId="void-account-reason" [disabled]="busy()" [(value)]="reason" />
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="void-account-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" cdkFocusInitial appInitialFocus data-testid="cancel-void-account" [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="btn btn-confirm" data-testid="confirm-void-account" [attr.aria-busy]="busy()" [disabled]="!canConfirm()" (click)="confirm()">
          @if (busy()) {<span class="spinner" aria-hidden="true"></span>Anulando…} @else {Anular cuenta cobrada}
        </button>
      </div>
    </app-dialog>
  `,
})
export class VoidAccountDialog {
  readonly #service = inject(CorrectionsService);
  readonly #toast = inject(ToastService);

  readonly account = input.required<PaidAccount>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly restock = signal(false);

  protected readonly rows = computed<SummaryRow[]>(() => {
    const a = this.account();
    const methods = a.methods.map(methodLabel).join(', ') || '—';
    return [
      { label: 'Mesa', before: `${a.tableNumber}`, after: `${a.tableNumber}` },
      { label: 'Ticket', before: `#${a.ticketNumber}`, after: `#${a.ticketNumber}` },
      { label: 'Cobrada el', before: formatBusinessDateTime(a.paidAt) || '—', after: formatBusinessDateTime(a.paidAt) || '—' },
      { label: 'Medios de pago', before: methods, after: methods },
      { label: 'Valor cobrado', before: formatCop(a.total), after: `${formatCop(0)} (no cuenta)` },
      { label: 'Estado de la cuenta', before: 'Cobrada', after: 'Anulada' },
      { label: 'Estado del pago', before: 'Activo', after: 'Anulado' },
      { label: 'Caja', before: `#${a.cashSessionId} (${cashStatusLabel(a.cashSessionStatus)})`, after: `#${a.cashSessionId} (${cashStatusLabel(a.cashSessionStatus)})` },
      { label: 'Stock', before: 'Descontado', after: this.restock() ? 'Se repone' : 'Sin cambios' },
    ];
  });

  protected canConfirm(): boolean {
    return !this.busy() && this.account().voidable && isReasonValid(this.reason());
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
      const message = problemMessage(e, 'No se pudo anular la cuenta cobrada.');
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
