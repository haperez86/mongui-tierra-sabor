import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { ROLE_LABELS } from '../../core/auth/role';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { DeactivateDialog } from './deactivate-dialog';
import { PasswordDialog } from './password-dialog';
import { Pager } from '../../shared/pager/pager';
import { createPaging } from '../../shared/pager/paging';
import { UserForm } from './user-form';
import { User } from './user.model';
import { USERS_URL, UserService } from './user.service';

export const SELF_DEACTIVATE_HINT = 'No puedes desactivar tu propio usuario.';

/** Users (Administrator only): list, new user, activate or deactivate, reset password. Table on desktop, cards on small screens. */
@Component({
  selector: 'app-users-page',
  imports: [UserForm, PasswordDialog, DeactivateDialog, Pager],
  templateUrl: './users-page.html',
  styleUrl: './users-page.scss',
})
export class UsersPage {
  readonly #service = inject(UserService);
  readonly #toast = inject(ToastService);
  readonly #auth = inject(AuthService);

  protected readonly users = httpResource<User[]>(() => USERS_URL);
  protected readonly rows = computed(() => (this.users.hasValue() ? this.users.value() : []));
  protected readonly paging = createPaging(() => this.rows());
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly selfHint = SELF_DEACTIVATE_HINT;
  /** Id of the signed-in user, to mark "(tú)" and block self-deactivation. */
  protected readonly myId = computed(() => this.#auth.user()?.id ?? null);
  protected readonly creating = signal(false);
  protected readonly resetting = signal<User | null>(null);
  protected readonly deactivating = signal<User | null>(null);
  protected readonly busyId = signal<number | null>(null);

  protected onCreated(user: User): void {
    this.creating.set(false);
    this.#toast.success(`Usuario ${user.username} creado.`);
    this.users.reload();
  }

  protected onPasswordReset(): void {
    const user = this.resetting();
    this.resetting.set(null);
    this.#toast.success(`Contraseña de ${user?.username ?? 'el usuario'} restablecida.`);
  }

  /** Deactivating asks for confirmation first; activating is harmless and goes straight through. */
  protected requestToggle(user: User): void {
    if (!user.active) {
      void this.activate(user);
      return;
    }
    if (user.id === this.myId()) {
      this.#toast.error(SELF_DEACTIVATE_HINT);
      return;
    }
    this.deactivating.set(user);
  }

  protected onDeactivated(user: User): void {
    this.deactivating.set(null);
    this.#toast.success(`Usuario ${user.username} desactivado.`);
    this.users.reload();
  }

  /** Other backend rules (e.g. 409) arrive as a toast. */
  protected async activate(user: User): Promise<void> {
    this.busyId.set(user.id);
    try {
      const updated = await this.#service.setActive(user.id, true);
      this.#toast.success(`Usuario ${updated.username} activado.`);
      this.users.reload();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado del usuario.'));
    } finally {
      this.busyId.set(null);
    }
  }
}
