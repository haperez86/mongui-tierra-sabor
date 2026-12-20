import { Component, computed, inject, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { CORRECTION_REASON_MAX, RESET_CONFIRMATION, ResetResult } from './corrections.model';
import { CorrectionsService } from './corrections.service';

/**
 * "Reiniciar datos operativos": deletes accounts, orders, payments and cash sessions (a backup is taken first). The
 * administrator must type the confirmation word and a reason. After success the backup file is shown.
 */
@Component({
  selector: 'app-reset-data-dialog',
  imports: [Dialog],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog title="Reiniciar datos operativos" [busy]="busy()" (closed)="closed.emit()">
      @if (result(); as r) {
        <p data-testid="reset-done">Datos reiniciados. Respaldo guardado en:</p>
        <p><code data-testid="reset-backup">{{ r.backupFile }}</code></p>
      } @else {
        <p class="form-error" data-testid="reset-warning">
          Se borran cuentas, comandas, ítems y sus opciones, pagos, cajas y sus movimientos, arqueos, reportes por método,
          notificaciones y llaves de idempotencia; los tickets vuelven a 1. Se conservan usuarios, productos, categorías,
          opciones, recetas, inventario, mesas, métodos de pago, perfil, proveedores y compras. Antes se hace un respaldo
          automático. No se puede reiniciar con cuentas abiertas.
        </p>
        <div class="field">
          <label for="reset-confirmation">Escribe {{ word }} para confirmar</label>
          <input id="reset-confirmation" type="text" autocomplete="off" data-testid="reset-confirmation" [value]="confirmation()" (input)="setConfirmation($event)" />
        </div>
        <div class="field">
          <label for="reset-reason">Motivo (obligatorio)</label>
          <textarea id="reset-reason" rows="2" data-testid="reset-reason" [attr.maxlength]="maxReason" [value]="reason()" (input)="setReason($event)"></textarea>
        </div>
        @if (error(); as message) {
          <p class="form-error" role="alert" data-testid="reset-error">{{ message }}</p>
        }
      }
      <div dialogActions>
        @if (result()) {
          <button type="button" class="btn primary" data-testid="close-reset" (click)="closed.emit()">Cerrar</button>
        } @else {
          <button type="button" class="btn" data-testid="cancel-reset" [disabled]="busy()" (click)="closed.emit()">Volver</button>
          <button type="button" class="btn danger" data-testid="confirm-reset" [disabled]="!canConfirm()" (click)="confirm()">
            {{ busy() ? 'Reiniciando…' : 'Reiniciar datos' }}
          </button>
        }
      </div>
    </app-dialog>
  `,
})
export class ResetDataDialog {
  readonly #service = inject(CorrectionsService);

  /** The reset finished; the dialog stays open to show the backup file. */
  readonly done = output<ResetResult>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly confirmation = signal('');
  protected readonly result = signal<ResetResult | null>(null);
  protected readonly maxReason = CORRECTION_REASON_MAX;
  protected readonly word = RESET_CONFIRMATION;
  protected readonly canConfirm = computed(
    () => !this.busy() && this.confirmation() === RESET_CONFIRMATION && this.reason().trim().length > 0,
  );

  protected setReason(event: Event): void {
    this.reason.set((event.target as HTMLTextAreaElement).value);
  }

  protected setConfirmation(event: Event): void {
    this.confirmation.set((event.target as HTMLInputElement).value);
  }

  protected async confirm(): Promise<void> {
    if (!this.canConfirm()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const result = await this.#service.reset({ confirmation: this.confirmation(), reason: this.reason().trim() });
      this.result.set(result);
      this.done.emit(result);
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo reiniciar los datos.'));
    } finally {
      this.busy.set(false);
    }
  }
}
