import { Component, computed, inject, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { InitialFocus } from './initial-focus';
import { Dialog } from '../../shared/dialog/dialog';
import { isReasonValid, RESET_CONFIRMATION, ResetResult } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { ReasonField } from './reason-field';

/**
 * "Reiniciar datos operativos": deletes accounts, orders, payments and cash sessions (a backup is taken first). The
 * administrator must type the confirmation word and a reason. After success the backup file is shown.
 */
@Component({
  selector: 'app-reset-data-dialog',
  imports: [Dialog, InitialFocus, ReasonField],
  styleUrl: './correction-dialog.scss',
  template: `
    <app-dialog title="Reiniciar datos operativos" [busy]="busy()" (closed)="closed.emit()">
      @if (result(); as r) {
        <p class="lead" data-testid="reset-done" role="status">Datos reiniciados. Respaldo guardado en:</p>
        <p><code data-testid="reset-backup">{{ r.backupFile }}</code></p>
      } @else {
        <p class="lead" data-testid="reset-description">Deja el sistema en cero para empezar a operar de nuevo. Antes se hace un respaldo automático.</p>
        <p class="impact" data-testid="reset-warning">
          <span class="icon" aria-hidden="true">⚠</span>
          <span>Se borran cuentas, comandas, pagos y cajas. No se puede deshacer. No se puede reiniciar con cuentas abiertas. Los tickets vuelven a 1.</span>
        </p>
        <div class="kept-deleted">
          <div data-testid="reset-deleted">
            <h3>Se borra</h3>
            <ul>
              <li>Cuentas, comandas e ítems con sus opciones</li>
              <li>Pagos y reportes por método</li>
              <li>Cajas, sus movimientos y arqueos</li>
              <li>Notificaciones</li>
            </ul>
          </div>
          <div data-testid="reset-kept">
            <h3>Se conserva</h3>
            <ul>
              <li>Usuarios y perfil del restaurante</li>
              <li>Menú: productos, categorías, opciones y recetas</li>
              <li>Inventario, proveedores y compras</li>
              <li>Mesas y métodos de pago</li>
            </ul>
          </div>
        </div>
        <div class="field">
          <label for="reset-confirmation">Escribe {{ word }} para confirmar</label>
          <input
            id="reset-confirmation"
            type="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            data-testid="reset-confirmation"
            aria-describedby="reset-confirmation-help"
            [attr.aria-invalid]="confirmation() && !wordMatches() ? 'true' : null"
            [disabled]="busy()"
            [value]="confirmation()"
            (input)="setConfirmation($event)"
          />
          <small id="reset-confirmation-help" class="muted" data-testid="reset-confirmation-help">
            @if (wordMatches()) {✔ La palabra coincide.} @else {Debe coincidir exactamente, en mayúsculas: {{ word }}.}
          </small>
        </div>
        <app-reason-field fieldId="reset-reason" testId="reset-reason" [disabled]="busy()" [(value)]="reason" />
        @if (error(); as message) {
          <p class="form-error" role="alert" data-testid="reset-error">{{ message }}</p>
        }
      }
      <div dialogActions>
        @if (result()) {
          <button type="button" class="btn primary" cdkFocusInitial appInitialFocus data-testid="close-reset" (click)="closed.emit()">Cerrar</button>
        } @else {
          <button type="button" class="btn" cdkFocusInitial appInitialFocus data-testid="cancel-reset" [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
          <button type="button" class="btn btn-confirm" data-testid="confirm-reset" [attr.aria-busy]="busy()" [disabled]="!canConfirm()" (click)="confirm()">
            @if (busy()) {<span class="spinner" aria-hidden="true"></span>Reiniciando…} @else {Reiniciar datos}
          </button>
        }
      </div>
    </app-dialog>
  `,
})
export class ResetDataDialog {
  readonly #service = inject(CorrectionsService);
  readonly #toast = inject(ToastService);

  /** The reset finished; the dialog stays open to show the backup file. */
  readonly done = output<ResetResult>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly confirmation = signal('');
  protected readonly result = signal<ResetResult | null>(null);
  protected readonly word = RESET_CONFIRMATION;
  protected readonly wordMatches = computed(() => this.confirmation() === RESET_CONFIRMATION);
  protected readonly canConfirm = computed(() => !this.busy() && this.wordMatches() && isReasonValid(this.reason()));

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
      const message = problemMessage(e, 'No se pudo reiniciar los datos.');
      this.error.set(message);
      this.#toast.error(message);
    } finally {
      this.busy.set(false);
    }
  }
}
