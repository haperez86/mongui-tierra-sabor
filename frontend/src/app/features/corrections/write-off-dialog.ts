import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, resource, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import { formatBusinessDateTime } from '../../shared/dates/business-date';
import { PaymentsService } from '../payments/payments.service';
import { methodsWithReference } from './void-abono-dialog';
import { formatCop } from '../accounts/accounts.model';
import { CorrectionResult, isReasonValid, OpenAccount } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { CorrectionSummary, SummaryRow } from './correction-summary';
import { InitialFocus } from './initial-focus';
import { ReasonField } from './reason-field';

/** "Cerrar sin cobrar el saldo": only what was delivered and not paid is lost; the rest is cancelled. */
@Component({
  selector: 'app-write-off-dialog',
  imports: [Dialog, InitialFocus, CorrectionSummary, ReasonField],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog [title]="'Cerrar sin cobrar el saldo del ticket #' + account().ticketNumber" [busy]="busy()" (closed)="closed.emit()">
      <p class="impact" data-testid="write-off-impact">
        <span class="icon" aria-hidden="true">⚠</span>
        <span>Los platos sin entregar se cancelan y la mesa queda libre. Queda como saldo no cobrado lo entregado menos los abonos. Los abonos siguen en caja.</span>
      </p>
      <app-correction-summary [rows]="rows()" />
      <p class="impact" data-testid="write-off-final">
        <span class="icon" aria-hidden="true">⚠</span>
        <span><b>Es definitivo:</b> después de cerrar, estos abonos no se podrán anular. Si alguno está mal, anúlalo antes.</span>
      </p>
      @if (statement.status() === 'error') {
        <p class="form-error" role="alert" data-testid="write-off-abonos-error">No se pudieron cargar los abonos.
          <button type="button" class="btn small" (click)="statement.reload()">Reintentar</button>
        </p>
      } @else if (statement.hasValue()) {
        <ul data-testid="write-off-abonos">
          @for (p of statement.value().payments; track p.id) {
            @if (p.status === 'ACTIVE') {
              <li data-testid="write-off-abono"><b>{{ money(p.amount) }}</b> · {{ when(p.at) }} · {{ methods(p.lines) }}</li>
            }
          }
        </ul>
      } @else {
        <p class="muted" role="status">Cargando abonos…</p>
      }
      <app-reason-field fieldId="write-off-reason" testId="write-off-reason" [disabled]="busy()" [(value)]="reason" />
      @if (error(); as message) {
        <p class="form-error" role="alert" data-testid="write-off-error">{{ message }}</p>
      }
      <div dialogActions>
        <button type="button" class="btn" cdkFocusInitial appInitialFocus [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
        <button type="button" class="btn btn-confirm" data-testid="confirm-write-off" [attr.aria-busy]="busy()" [disabled]="!canConfirm()" (click)="confirm()">
          {{ busy() ? 'Cerrando…' : 'Cerrar sin cobrar el saldo' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class WriteOffDialog {
  readonly #service = inject(CorrectionsService);
  readonly #toast = inject(ToastService);
  readonly #payments = inject(PaymentsService);

  readonly account = input.required<OpenAccount>();
  readonly done = output<CorrectionResult>();
  readonly closed = output<void>();
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly statement = resource({ params: () => this.account().accountId, loader: ({ params }) => this.#payments.statement(params) });
  protected readonly money = formatCop;
  protected readonly methods = methodsWithReference;
  protected readonly when = (iso: string) => formatBusinessDateTime(iso) || '—';

  protected readonly rows = computed<SummaryRow[]>(() => {
    const a = this.account();
    const same = (label: string, value: string): SummaryRow => ({ label, before: value, after: value });
    const delivered = a.items.filter((i) => i.status === 'DELIVERED').reduce((sum, i) => sum + i.subtotal, 0);
    return [
      same('Mesa', `${a.tableNumber}`),
      same('Total de la cuenta', formatCop(a.total)),
      same('Entregado', formatCop(delivered)),
      same('Abonado', formatCop(a.paid ?? 0)),
      { label: 'Saldo no cobrado', before: formatCop(0), after: formatCop(Math.max(0, delivered - (a.paid ?? 0))) },
    ];
  });

  protected canConfirm(): boolean {
    // The administrator sees what becomes final before confirming.
    return !this.busy() && this.statement.hasValue() && isReasonValid(this.reason());
  }

  protected async confirm(): Promise<void> {
    if (!this.canConfirm()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.done.emit(
        await this.#service.writeOff(this.account().accountId, { expectedVersion: this.account().version, reason: this.reason().trim() }),
      );
    } catch (e) {
      const message = this.#message(e);
      this.error.set(message);
      this.#toast.error(message);
      // Paid more than delivered keeps the dialog open: the administrator has to read the difference.
      if ((e as { status?: number }).status === 409 && problemCode(e) !== 'PAID_EXCEEDS_DELIVERED') this.stale.emit();
    } finally {
      this.busy.set(false);
    }
  }

  #message(e: unknown): string {
    if (problemCode(e) === 'PAID_EXCEEDS_DELIVERED') {
      const body = (e as HttpErrorResponse).error as { delivered: number; paid: number; difference: number };
      return `Se abonó más de lo entregado: entregado ${formatCop(body.delivered)}, abonado ${formatCop(body.paid)}, diferencia ${formatCop(body.difference)}. No se cambió nada: anula el abono o marca el plato como entregado.`;
    }
    return problemMessage(e, 'No se pudo cerrar la cuenta.');
  }
}
