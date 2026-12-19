import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Pager } from '../../shared/pager/pager';
import { createPaging } from '../../shared/pager/paging';
import { AuthService } from '../../core/auth/auth.service';
import { problemMessage } from '../../core/http/problem';
import { watchRealtime } from '../../core/realtime/watch-realtime';
import { ACCOUNT_STATUS_LABELS, Account, formatCop } from './accounts.model';
import { AccountsService } from './accounts.service';

/** "Cuentas" (E5): the accounts of the signed-in waiter that are not closed; for the administrator, all of them (Phase 7). */
@Component({
  selector: 'app-accounts-page',
  imports: [RouterLink, Pager],
  templateUrl: './accounts-page.html',
  styleUrl: './accounts-page.scss',
})
export class AccountsPage implements OnInit {
  readonly #accounts = inject(AccountsService);
  readonly #auth = inject(AuthService);

  protected readonly items = signal<readonly Account[]>([]);
  protected readonly paging = createPaging(() => this.items());
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  /** The administrator supervises every account (read-only); the waiter sees the own ones. */
  protected readonly supervising = computed(() => this.#auth.role() === 'ADMIN');
  protected readonly labels = ACCOUNT_STATUS_LABELS;
  protected readonly money = formatCop;

  constructor() {
    // The waiter's list drops a table released from the cashier or the administrator screen, and reloads on reconnection.
    watchRealtime({ reload: () => void this.load() });
  }

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.items.set(await this.#accounts.list());
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudieron cargar las cuentas.'));
    } finally {
      this.loading.set(false);
    }
  }
}
