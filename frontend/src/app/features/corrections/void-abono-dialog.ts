import { Component, inject, input, output, resource, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { formatBusinessDateTime } from '../../shared/dates/business-date';
import { formatCop } from '../accounts/accounts.model';
import { PaymentsService } from '../payments/payments.service';
import { CorrectionResult, isReasonValid, OpenAccount } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { InitialFocus } from './initial-focus';
import { ReasonField } from './reason-field';

/** "Nequi · NQ-1 + Efectivo": the reference is what tells two equal payments apart. With several lines, each shows its value. */
export function methodsWithReference(lines: readonly { readonly methodName: string; readonly amount: number; readonly reference?: string }[]): string {
  return lines
    .map((l) => [lines.length > 1 ? `${l.methodName} ${formatCop(l.amount)}` : l.methodName, l.reference].filter(Boolean).join(' · '))
    .join(' + ');
}

/** "Anular abono": one partial payment of a live account stops counting and the balance goes back up. */
@Component({
  selector: 'app-void-abono-dialog',
  imports: [Dialog, InitialFocus, ReasonField],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Anular un abono del ticket #' + account().ticketNumber" [busy]="busy()" (closed)="closed.emit()">
      <p class="impact">
        <span class="icon" aria-hidden="true">⚠</span>
        <span>El abono dejará de contar en caja e informes y el saldo de la cuenta vuelve a subir. Su caja debe seguir abierta.</span>
      </p>
      @if (statement.status() === 'error') {
        <p class="form-error" role="alert">No se pudieron cargar los abonos.</p>
      } @else if (statement.hasValue()) {
        <fieldset data-testid="void-abono-list">
          <legend>Abono a anular</legend>
          @for (p of statement.value().payments; track p.id) {
            @if (p.status === 'ACTIVE') {
              <label class="check-row">
                <input type="radio" name="abono" data-testid="void-abono-option" [disabled]="busy()" [checked]="selected() === p.id" (change)="selected.set(p.id)" />
                <span class="text"><b>{{ money(p.amount) }}</b><small>{{ when(p.at) }} · {{ methods(p.lines) }} · {{ p.cashier }}</small></span>
              </label>
            }
          }
        </fieldset>
      } @else {
        <p class="muted" role="status">Cargando abonos…</p>
      }
      <app-reason-field fieldId="void-abono-reason" testId="void-abono-reason" [disabled]="busy()" [(value)]="reason" />
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="void-abono-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" cdkFocusInitial appInitialFocus [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="btn btn-confirm" data-testid="confirm-void-abono" [attr.aria-busy]="busy()" [disabled]="!canConfirm()" (click)="confirm()">
          {{ busy() ? 'Anulando…' : 'Anular abono' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class VoidAbonoDialog {
  readonly #service = inject(CorrectionsService);
  readonly #payments = inject(PaymentsService);
  readonly #toast = inject(ToastService);

  readonly account = input.required<OpenAccount>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  readonly stale = output<void>();

  protected readonly statement = resource({ params: () => this.account().accountId, loader: ({ params }) => this.#payments.statement(params) });
  protected readonly selected = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly money = formatCop;
  protected readonly when = (iso: string) => formatBusinessDateTime(iso) || '—';
  protected readonly methods = methodsWithReference;

  protected canConfirm(): boolean {
    return !this.busy() && this.selected() !== null && isReasonValid(this.reason());
  }

  protected async confirm(): Promise<void> {
    const paymentId = this.selected();
    if (paymentId === null || !this.canConfirm()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.done.emit(await this.#service.voidAbono(paymentId, { expectedVersion: this.account().version, reason: this.reason().trim() }));
    } catch (e) {
      const message = problemMessage(e, 'No se pudo anular el abono.');
      this.error.set(message);
      this.#toast.error(message);
      if ((e as { status?: number }).status === 409) {
        this.selected.set(null);
        this.statement.reload();
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
