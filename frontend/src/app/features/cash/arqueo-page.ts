import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { CashCount } from './cash-count';
import { CashSummary } from './cash-summary';
import { ElectronicRecap } from './electronic-recap';
import { CASH_ERROR_MESSAGES, CASH_RESULT_LABELS, CashSession, OpenBalance } from './cash.model';
import { CashService } from './cash.service';
import { ClosePendingNotice } from './close-pending-notice';

/** "Arqueo de caja" (admin): count the cash by denomination, compare it with the expected cash and close the register. */
@Component({
  selector: 'app-arqueo-page',
  imports: [ClosePendingNotice, CopCurrencyPipe, CashCount, CashSummary, Dialog, ElectronicRecap, RouterLink],
  templateUrl: './arqueo-page.html',
  styleUrl: './arqueo-page.scss',
})
export class ArqueoPage implements OnInit {
  readonly #service = inject(CashService);
  readonly #toast = inject(ToastService);

  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  /** The open session; `null` means the register is closed. */
  protected readonly session = signal<CashSession | null>(null);
  /** Summary of the session that was just closed (until the page is left). */
  protected readonly closed = signal<CashSession | null>(null);
  protected readonly resultLabels = CASH_RESULT_LABELS;

  protected readonly confirming = signal(false);
  /** Warned about in the close dialog; closing is still allowed. */
  protected readonly openBalances = signal<readonly OpenBalance[]>([]);
  protected readonly balancesState = signal<'loading' | 'ready' | 'error'>('ready');
  protected readonly closing = signal(false);
  protected readonly closeError = signal('');
  /** Closing needs a saved count that is still valid: the server enforces the same (COUNT_REQUIRED / COUNT_STALE). */
  protected readonly canClose = computed(() => {
    const s = this.session();
    return !!s && s.countedCash !== null && !s.countStale;
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.session.set(await this.#service.current());
    } catch (e) {
      this.loadError.set(problemMessage(e, 'No se pudo cargar la caja.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected onCountSaved(session: CashSession): void {
    this.session.set(session);
  }

  protected askClose(): void {
    if (!this.canClose()) return;
    this.closeError.set('');
    this.confirming.set(true);
    void this.#loadOpenBalances();
  }

  async #loadOpenBalances(): Promise<void> {
    this.balancesState.set('loading');
    this.openBalances.set([]);
    try {
      this.openBalances.set((await this.#service.openBalances()) ?? []);
      this.balancesState.set('ready');
    } catch {
      this.balancesState.set('error');
    }
  }

  protected async confirmClose(): Promise<void> {
    if (this.closing()) return;
    this.closing.set(true);
    try {
      const result = await this.#service.close();
      this.confirming.set(false);
      this.closed.set(result);
      this.session.set(null);
      this.#toast.success('Caja cerrada.');
    } catch (e) {
      const code = problemCode(e);
      this.confirming.set(false);
      this.closeError.set((code && CASH_ERROR_MESSAGES[code]) || problemMessage(e, 'No se pudo cerrar la caja.'));
      // The session changed (a payment or a movement after the count) or is gone: show its current state.
      await this.load();
    } finally {
      this.closing.set(false);
    }
  }
}
