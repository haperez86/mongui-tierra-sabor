import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { problemCode } from '../../shared/forms/problem-code';
import { AccountsService } from '../accounts/accounts.service';
import { MAX_TABLE_NUMBER } from './tables.model';
import { TablesService } from './tables.service';

type Mode = 'qr' | 'pin';

/**
 * Waiter: identify a table by the QR content (scanner or paste) or by number + PIN. The server answers every wrong
 * PIN and every unknown number the same way, so the screen never says which one failed.
 */
@Component({
  selector: 'app-identify-panel',
  imports: [DatePipe],
  templateUrl: './identify-panel.html',
  styleUrl: './identify-panel.scss',
})
export class IdentifyPanel {
  readonly #service = inject(TablesService);
  readonly #accounts = inject(AccountsService);
  readonly #router = inject(Router);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly mode = signal<Mode>('pin');
  protected readonly qr = signal('');
  protected readonly number = signal('');
  protected readonly pin = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly current = this.#service.current;

  protected readonly valid = computed(() => {
    if (this.mode() === 'qr') {
      return this.qr().trim().length > 0;
    }
    const n = this.number().trim();
    return /^\d{1,4}$/.test(n) && Number(n) >= 1 && Number(n) <= MAX_TABLE_NUMBER && /^\d{4}$/.test(this.pin().trim());
  });

  /** The waiter tapped a table of the salon: start the number + PIN identification for it, ready to type the PIN. */
  prefill(tableNumber: number): void {
    this.mode.set('pin');
    this.number.set(String(tableNumber));
    this.pin.set('');
    this.error.set('');
    setTimeout(() => this.#host.nativeElement.querySelector<HTMLInputElement>('#id-pin')?.focus());
  }

  protected async submit(): Promise<void> {
    if (!this.valid() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.#service.resolve(
        this.mode() === 'qr'
          ? { qr: this.qr().trim() }
          : { number: Number(this.number().trim()), pin: this.pin().trim() },
      );
      this.qr.set('');
      this.pin.set('');
      this.number.set('');
    } catch (e) {
      this.pin.set('');
      this.error.set(problemMessage(e, 'No se pudo identificar la mesa.'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Opens the account of the identified table; if it is already mine, goes to it (E5-1). */
  protected async openAccount(): Promise<void> {
    const table = this.current()?.table;
    if (!table || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const account = await this.#accounts.open(table.id);
      await this.#router.navigate(['/cuentas', account.id]);
    } catch (e) {
      if (problemCode(e) === 'TABLE_OCCUPIED') {
        await this.#goToOwnAccount(table.id, problemMessage(e, 'La mesa ya tiene una cuenta abierta.'));
      } else {
        this.error.set(problemMessage(e, 'No se pudo abrir la cuenta.'));
      }
    } finally {
      this.busy.set(false);
    }
  }

  async #goToOwnAccount(tableId: number, serverMessage: string): Promise<void> {
    try {
      const mine = (await this.#accounts.list()).find((a) => a.tableId === tableId);
      if (mine) {
        await this.#router.navigate(['/cuentas', mine.id]);
        return;
      }
    } catch {
      // Fall through to the server message.
    }
    this.error.set(serverMessage);
  }

  protected forget(): void {
    this.#service.clearCurrent();
  }
}
