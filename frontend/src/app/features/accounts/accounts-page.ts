import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { ACCOUNT_STATUS_LABELS, Account, formatCop } from './accounts.model';
import { AccountsService } from './accounts.service';

/** "Cuentas" (E5): the accounts of the signed-in waiter that are not closed. */
@Component({
  selector: 'app-accounts-page',
  imports: [RouterLink],
  templateUrl: './accounts-page.html',
  styleUrl: './accounts-page.scss',
})
export class AccountsPage implements OnInit {
  readonly #accounts = inject(AccountsService);

  protected readonly items = signal<readonly Account[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly labels = ACCOUNT_STATUS_LABELS;
  protected readonly money = formatCop;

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
