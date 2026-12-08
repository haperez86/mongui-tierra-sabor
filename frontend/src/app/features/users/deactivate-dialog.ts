import { Component, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { User } from './user.model';
import { UserService } from './user.service';

/**
 * Confirmation before deactivating a user (Administrator). Nothing is sent until the administrator confirms. While the
 * request is in flight the dialog cannot be dismissed and the confirm button is disabled (no double submit). A backend
 * refusal (for example the last active administrator, 409) is shown inside the dialog instead of closing it.
 */
@Component({
  selector: 'app-deactivate-dialog',
  imports: [Dialog],
  templateUrl: './deactivate-dialog.html',
  styles: `
    .lead {
      margin: 0 0 12px;
    }
  `,
})
export class DeactivateDialog {
  readonly #service = inject(UserService);

  readonly user = input.required<User>();
  readonly changed = output<User>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async confirm(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      this.changed.emit(await this.#service.setActive(this.user().id, false));
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo desactivar el usuario.'));
    } finally {
      this.busy.set(false);
    }
  }
}
