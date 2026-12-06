import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { problemCode } from '../../shared/forms/problem-code';
import { CopCurrencyPipe, formatCop } from '../../shared/pipes/cop-currency.pipe';
import { CASH_ERROR_MESSAGES, CASH_RESULT_LABELS, CashSession, DENOMINATIONS, OBSERVATIONS_MAX, resultOf } from './cash.model';
import { CashService } from './cash.service';

export const COUNT_QUANTITY_INVALID = 'Ingresa una cantidad entera mayor o igual que cero.';
export const OBSERVATIONS_TOO_LONG = `Máximo ${OBSERVATIONS_MAX} caracteres.`;

/** Typed quantity: empty is 0; anything that is not whole digits is invalid (`null`). */
export function parseQuantity(raw: string): number | null {
  const text = raw.trim();
  if (text === '') return 0;
  if (!/^\d{1,9}$/.test(text)) return null;
  return Number(text);
}

/** Cash count by denomination (arqueo): counted total, difference against the expected cash and its result. */
@Component({
  selector: 'app-cash-count',
  imports: [CopCurrencyPipe],
  templateUrl: './cash-count.html',
  styleUrl: './cash-count.scss',
})
export class CashCount {
  readonly #service = inject(CashService);
  readonly #toast = inject(ToastService);

  readonly session = input.required<CashSession>();
  /** The count was saved: the parent replaces its session. */
  readonly saved = output<CashSession>();
  /** The server says the register is not open (or the session changed): the parent reloads. */
  readonly stale = output<void>();

  protected readonly denominations = DENOMINATIONS;
  protected readonly observationsMax = OBSERVATIONS_MAX;
  protected readonly busy = signal(false);

  /** What the cashier typed per denomination; restarts only when the saved count changes. */
  protected readonly quantities = linkedSignal<string, Record<number, string>>({
    source: () => JSON.stringify([this.session().counts, this.session().countSavedAt]),
    computation: () => {
      const out: Record<number, string> = {};
      for (const d of DENOMINATIONS) {
        const saved = this.session().counts.find((c) => c.denomination === d)?.quantity ?? 0;
        out[d] = saved > 0 ? String(saved) : '';
      }
      return out;
    },
  });
  protected readonly observations = linkedSignal<string, string>({
    source: () => JSON.stringify([this.session().observations, this.session().countSavedAt]),
    computation: () => this.session().observations ?? '',
  });

  protected readonly parsed = computed(() => DENOMINATIONS.map((d) => parseQuantity(this.quantities()[d] ?? '')));
  protected readonly counted = computed(() =>
    DENOMINATIONS.reduce((sum, d, i) => sum + d * (this.parsed()[i] ?? 0), 0),
  );
  protected readonly difference = computed(() => this.counted() - this.session().expectedCash);
  protected readonly resultLabel = computed(() => CASH_RESULT_LABELS[resultOf(this.difference())]);
  protected readonly result = computed(() => resultOf(this.difference()));
  protected readonly tooLong = computed(() => this.observations().trim().length > OBSERVATIONS_MAX);
  protected readonly invalid = computed(() => this.parsed().some((q) => q === null) || this.tooLong());

  protected subtotal(index: number): number {
    return DENOMINATIONS[index] * (this.parsed()[index] ?? 0);
  }

  protected setQuantity(denomination: number, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.quantities.update((q) => ({ ...q, [denomination]: value }));
  }

  protected setObservations(event: Event): void {
    this.observations.set((event.target as HTMLTextAreaElement).value);
  }

  protected signed(value: number): string {
    return value > 0 ? `+${formatCop(value)}` : formatCop(value);
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.invalid()) return;
    this.busy.set(true);
    try {
      const counts = DENOMINATIONS.map((denomination, i) => ({ denomination, quantity: this.parsed()[i] ?? 0 })).filter((l) => l.quantity > 0);
      const session = await this.#service.saveCount(counts, this.observations());
      this.saved.emit(session);
      this.#toast.success('Conteo guardado.');
    } catch (e) {
      const code = problemCode(e);
      if (code === 'CASH_NOT_OPEN') this.stale.emit();
      this.#toast.error((code && CASH_ERROR_MESSAGES[code]) || problemMessage(e, 'No se pudo guardar el conteo.'));
    } finally {
      this.busy.set(false);
    }
  }
}
