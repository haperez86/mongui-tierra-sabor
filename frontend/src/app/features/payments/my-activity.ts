import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Pager } from '../../shared/pager/pager';
import { formatCop } from '../accounts/accounts.model';
import { formatWhen } from '../orders/orders.model';
import { today } from '../orders/orders-page';
import { PaymentReceiptTicket } from './payment-receipt';
import { ActivityPayment, ActivitySummary, PaymentReceipt } from './payments.model';
import { PaymentsService } from './payments.service';

export const ACTIVITY_RANGE_ORDER = 'La fecha inicial no puede ser posterior a la final.';

/**
 * "Mi actividad" inside Cobros: the cashier's own indicators and payments for a day range (default: today). It reads only
 * `/cashier/me/*`, where the server scopes everything to the signed-in cashier; it never mixes with the pending queue.
 */
@Component({
  selector: 'app-my-activity',
  imports: [Pager, PaymentReceiptTicket],
  templateUrl: './my-activity.html',
  styleUrl: './my-activity.scss',
})
export class MyActivity implements OnInit {
  readonly #payments = inject(PaymentsService);

  protected readonly from = signal(today());
  protected readonly to = signal(today());
  protected readonly summary = signal<ActivitySummary | null>(null);
  protected readonly rows = signal<readonly ActivityPayment[]>([]);
  protected readonly page = signal(0);
  protected readonly size = signal(20);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly receipt = signal<PaymentReceipt | null>(null);
  protected readonly receiptLoading = signal<number | null>(null);
  protected readonly receiptError = signal('');
  protected readonly money = formatCop;
  protected readonly when = formatWhen;
  protected readonly isToday = computed(() => this.from() === today() && this.to() === today());

  /** Ignores answers of a request that a newer one replaced (quick filter changes). */
  #request = 0;

  ngOnInit(): void {
    void this.load(0);
  }

  protected onInput(target: 'from' | 'to', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  protected setSize(size: number): void {
    this.size.set(size);
    void this.load(0);
  }

  protected apply(): void {
    void this.load(0);
  }

  protected async load(page: number): Promise<void> {
    this.formError.set('');
    if (!this.from() || !this.to()) {
      this.formError.set('Indica la fecha inicial y la final.');
      return;
    }
    if (this.from() > this.to()) {
      this.formError.set(ACTIVITY_RANGE_ORDER);
      return;
    }
    const mine = ++this.#request;
    this.loading.set(true);
    this.error.set('');
    this.receipt.set(null);
    try {
      const [summary, list] = await Promise.all([
        this.#payments.activitySummary(this.from(), this.to()),
        this.#payments.activityPayments(this.from(), this.to(), page, this.size()),
      ]);
      if (mine !== this.#request) return;
      this.summary.set(summary);
      this.rows.set(list.content);
      this.page.set(list.page);
      this.total.set(list.totalElements);
    } catch (e) {
      if (mine !== this.#request) return;
      this.error.set(problemMessage(e, 'No se pudo cargar tu actividad.'));
    } finally {
      if (mine === this.#request) this.loading.set(false);
    }
  }

  /** The receipt goes through the existing receipt endpoint (CASHIER only); nothing is rebuilt locally. */
  protected async openReceipt(row: ActivityPayment): Promise<void> {
    this.receiptError.set('');
    this.receiptLoading.set(row.paymentId);
    try {
      this.receipt.set(await this.#payments.receipt(row.accountId));
    } catch (e) {
      this.receipt.set(null);
      this.receiptError.set(problemMessage(e, 'No se pudo cargar el comprobante.'));
    } finally {
      this.receiptLoading.set(null);
    }
  }

  protected closeReceipt(): void {
    this.receipt.set(null);
  }

  protected print(): void {
    window.print();
  }

  protected methodLabels(row: ActivityPayment): string {
    return row.lines.map((l) => l.methodName).join(' + ');
  }
}
