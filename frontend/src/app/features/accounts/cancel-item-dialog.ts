import { Component, inject, input, output, signal } from '@angular/core';
import { problemMessage, problemOf } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { CancelTarget } from './accounts.model';
import { AccountsService } from './accounts.service';

export const REQUIRES_APPROVAL_MESSAGE = 'Este plato ya salió de pendiente: solo un administrador puede cancelarlo.';
export const CANCEL_FAILED_MESSAGE = 'No se pudo cancelar el plato.';

/**
 * Confirmation to cancel one dish. The server decides whether it is allowed; this dialog only relays its answer and
 * stays open on error. One request at a time (a double click sends a single one).
 */
@Component({
  selector: 'app-cancel-item-dialog',
  imports: [Dialog],
  templateUrl: './cancel-item-dialog.html',
})
export class CancelItemDialog {
  readonly target = input.required<CancelTarget>();
  /** The dish was cancelled: the parent reloads its data. */
  readonly cancelled = output<void>();
  readonly closed = output<void>();

  readonly #accounts = inject(AccountsService);

  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.#accounts.cancelItem(this.target().id);
      this.cancelled.emit();
    } catch (e) {
      const code = (problemOf(e) as { code?: string } | null)?.code;
      this.error.set(code === 'REQUIRES_APPROVAL' ? REQUIRES_APPROVAL_MESSAGE : problemMessage(e, CANCEL_FAILED_MESSAGE));
    } finally {
      this.busy.set(false);
    }
  }
}
